import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { ManagedTransaction } from 'neo4j-driver';
import { Neo4jService } from '../neo4j/neo4j.service.js';
import {
  decide,
  PUBLIC_NETWORK_MIN_ACCOUNTS,
  type Decision,
  type RiskFacts,
  type RiskLevel,
} from './risk-rules.js';

const WINDOW_MS = 30 * 24 * 60 * 60 * 1000; // các phép đếm chỉ xét 30 ngày, trừ luật 1
const BURST_WINDOW_MS = 10 * 60 * 1000; // luật 6: 10 phút

export interface StoredAssessment {
  assessmentId: string;
  claimId: string;
  userId: string;
  campaignId: string;
  level: RiskLevel;
  decision: Decision;
  reasons: string[];
  evaluatedAt: string;
}

export interface AssessmentInput {
  claimId: string;
  userId: string;
  campaignId: string;
  deviceKey: string | null; // HMAC(visitorId), null nếu không có
  ipKey: string | null; // HMAC(ip), null nếu không có
}

// "Người `other` đã nhận trial campaign này trong 30 ngày":
// có event trial.activated (Trial) HOẶC đã được S2 chấm ALLOW.
const GOT_TRIAL = `(
  EXISTS { MATCH (other)-[:GOT_TRIAL]->(t:Trial {campaignId: $campaignId})
           WHERE t.at >= datetime($since) }
  OR EXISTS { MATCH (other)-[:HAS_ASSESSMENT]->(a:Assessment {campaignId: $campaignId, decision: 'ALLOW'})
              WHERE a.evaluatedAt >= datetime($since) }
)`;

// Như GOT_TRIAL nhưng không giới hạn thời gian: luật 1 (BR-07) giữ suốt vòng đời
// campaign, nếu không thì sau 30 ngày cùng thiết bị lại xin được trial lần nữa.
const GOT_TRIAL_IN_CAMPAIGN = `(
  EXISTS { MATCH (other)-[:GOT_TRIAL]->(:Trial {campaignId: $campaignId}) }
  OR EXISTS { MATCH (other)-[:HAS_ASSESSMENT]->(:Assessment {campaignId: $campaignId, decision: 'ALLOW'}) }
)`;

const RETURN_ASSESSMENT = `
  RETURN a.assessmentId AS assessmentId, a.claimId AS claimId,
         u.userId AS userId, a.campaignId AS campaignId,
         a.riskLevel AS level, a.decision AS decision,
         a.reasons AS reasons, toString(a.evaluatedAt) AS evaluatedAt`;

// Neo4j in thời gian dạng "...:37.91Z"; đổi về ISO đầy đủ như JS ("...:37.910Z").
function toAssessment(row: Record<string, unknown>): StoredAssessment {
  const assessment = row as unknown as StoredAssessment;
  return {
    ...assessment,
    evaluatedAt: new Date(assessment.evaluatedAt).toISOString(),
  };
}

@Injectable()
export class RiskRepository implements OnApplicationBootstrap {
  private readonly logger = new Logger(RiskRepository.name);

  constructor(private readonly neo4j: Neo4jService) {}

  // Lần chạy đầu Neo4j phải biên dịch câu truy vấn (~8 giây), vượt timeout 2 giây của S1.
  // Chạy thử các câu đếm một lần lúc khởi động để claim đầu tiên không bị PENDING oan.
  async onApplicationBootstrap(): Promise<void> {
    const now = Date.now();
    try {
      await this.neo4j.read((tx) =>
        this.loadFacts(tx, {
          claimId: 'warm-up',
          userId: 'warm-up',
          campaignId: 'warm-up',
          deviceKey: 'warm-up',
          ipKey: 'warm-up',
          since: new Date(now - WINDOW_MS).toISOString(),
          burstSince: new Date(now - BURST_WINDOW_MS).toISOString(),
        }),
      );
      this.logger.log('Đã khởi động trước câu truy vấn chấm điểm');
    } catch (error) {
      this.logger.warn(`Warm-up lỗi: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  async findAssessment(claimId: string): Promise<StoredAssessment | null> {
    return this.neo4j.read(async (tx) => {
      const result = await tx.run(
        `MATCH (u:User)-[:HAS_ASSESSMENT]->(a:Assessment {claimId: $claimId})
         ${RETURN_ASSESSMENT}`,
        { claimId },
      );
      const record = result.records[0];
      return record ? toAssessment(record.toObject()) : null;
    });
  }

  // Đếm số liệu, chấm theo luật rồi ghi kết quả — tất cả trong MỘT transaction ghi.
  async evaluateAndSave(input: AssessmentInput): Promise<StoredAssessment> {
    return this.neo4j.write(async (tx) => {
      const now = new Date();
      const params = {
        ...input,
        now: now.toISOString(),
        since: new Date(now.getTime() - WINDOW_MS).toISOString(),
        burstSince: new Date(now.getTime() - BURST_WINDOW_MS).toISOString(),
      };

      // Bước 1: MERGE và SET node User/Device/Ip trước khi đếm.
      // SET làm Neo4j khóa các node này cho tới khi commit, nên hai claim
      // cùng thiết bị đến cùng lúc phải xếp hàng: claim sau đếm thấy claim trước.
      await this.lockNodes(tx, params);

      // Bước 2: đếm số liệu, rồi chấm bằng hàm thuần decide().
      const facts = await this.loadFacts(tx, params);
      const verdict = decide(facts);

      // Bước 3: ghi quan hệ và Assessment.
      await this.linkUser(tx, params);
      const result = await tx.run(
        `MATCH (u:User {userId: $userId})
         CREATE (u)-[:HAS_ASSESSMENT]->(a:Assessment {
           assessmentId: $assessmentId, claimId: $claimId, campaignId: $campaignId,
           decision: $decision, riskLevel: $level, reasons: $reasons,
           evaluatedAt: datetime($now)
         })
         ${RETURN_ASSESSMENT}`,
        { ...params, ...verdict, assessmentId: randomUUID() },
      );
      return toAssessment(result.records[0].toObject());
    });
  }

  private async lockNodes(
    tx: ManagedTransaction,
    params: AssessmentInput & { now: string },
  ): Promise<void> {
    await tx.run(
      `MERGE (u:User {userId: $userId})
       ON CREATE SET u.createdAt = datetime($now)
       SET u.lastSeen = datetime($now)`,
      params,
    );
    if (params.deviceKey) {
      await tx.run(
        `MERGE (d:Device {key: $deviceKey})
         ON CREATE SET d.createdAt = datetime($now)
         SET d.lastSeen = datetime($now)`,
        params,
      );
    }
    if (params.ipKey) {
      await tx.run(
        `MERGE (i:Ip {key: $ipKey})
         ON CREATE SET i.createdAt = datetime($now)
         SET i.lastSeen = datetime($now)`,
        params,
      );
    }
  }

  private async loadFacts(
    tx: ManagedTransaction,
    params: AssessmentInput & { since: string; burstSince: string },
  ): Promise<RiskFacts> {
    const facts: RiskFacts = {
      hasDevice: params.deviceKey !== null,
      deviceOtherAccounts: 0,
      deviceOtherTrialAccounts: 0,
      hasIp: params.ipKey !== null,
      ipIsPublic: false,
      ipOtherTrialAccounts: 0,
      ipRecentClaimAccounts: 0,
    };

    if (params.deviceKey) {
      // `other.userId <> $userId`: không tính chính người đang claim.
      // otherAccounts (luật 2, 4) chỉ xét 30 ngày; trialAccounts (luật 1) xét cả campaign.
      const result = await tx.run(
        `MATCH (:Device {key: $deviceKey})<-[r:USED_DEVICE]-(other:User)
         WHERE other.userId <> $userId
         RETURN count(DISTINCT CASE WHEN r.lastSeen >= datetime($since) THEN other END) AS otherAccounts,
                count(DISTINCT CASE WHEN ${GOT_TRIAL_IN_CAMPAIGN} THEN other END) AS trialAccounts`,
        params,
      );
      const record = result.records[0];
      facts.deviceOtherAccounts = record.get('otherAccounts') as number;
      facts.deviceOtherTrialAccounts = record.get('trialAccounts') as number;
    }

    if (params.ipKey) {
      // allAccounts tính cả user hiện tại (nếu đã từng dùng IP này)
      // để xác định mạng công cộng.
      const result = await tx.run(
        `MATCH (:Ip {key: $ipKey})<-[r:USED_IP]-(other:User)
         WHERE r.lastSeen >= datetime($since)
         WITH other, r, other.userId <> $userId AS isOther
         RETURN count(DISTINCT other) AS allAccounts,
                count(DISTINCT CASE WHEN isOther AND ${GOT_TRIAL} THEN other END) AS trialAccounts,
                count(DISTINCT CASE WHEN isOther AND r.lastSeen >= datetime($burstSince)
                  AND EXISTS { MATCH (other)-[:HAS_ASSESSMENT]->(a:Assessment)
                               WHERE a.evaluatedAt >= datetime($burstSince) }
                  THEN other END) AS recentClaimAccounts`,
        params,
      );
      const record = result.records[0];
      facts.ipIsPublic =
        (record.get('allAccounts') as number) >= PUBLIC_NETWORK_MIN_ACCOUNTS;
      facts.ipOtherTrialAccounts = record.get('trialAccounts') as number;
      facts.ipRecentClaimAccounts = record.get('recentClaimAccounts') as number;
    }

    return facts;
  }

  // Ghi "user này dùng thiết bị/IP này": firstSeen giữ lần đầu, lastSeen cập nhật.
  private async linkUser(
    tx: ManagedTransaction,
    params: AssessmentInput & { now: string },
  ): Promise<void> {
    if (params.deviceKey) {
      await tx.run(
        `MATCH (u:User {userId: $userId}), (d:Device {key: $deviceKey})
         MERGE (u)-[r:USED_DEVICE]->(d)
         ON CREATE SET r.firstSeen = datetime($now)
         SET r.lastSeen = datetime($now)`,
        params,
      );
    }
    if (params.ipKey) {
      await tx.run(
        `MATCH (u:User {userId: $userId}), (i:Ip {key: $ipKey})
         MERGE (u)-[r:USED_IP]->(i)
         ON CREATE SET r.firstSeen = datetime($now)
         SET r.lastSeen = datetime($now)`,
        params,
      );
    }
  }
}
