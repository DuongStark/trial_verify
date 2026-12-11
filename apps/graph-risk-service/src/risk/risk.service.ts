import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CreateAssessmentDto } from './dto/create-assessment.dto.js';

export interface AssessmentResult {
  assessmentId: string;
  claimId: string;
  userId: string;
  campaignId: string;
  level: 'LOW' | 'MEDIUM' | 'HIGH';
  decision: 'ALLOW' | 'VERIFY' | 'REJECT';
  reasons: string[];
  ruleVersion: string;
  evaluatedAt: string;
}

@Injectable()
export class RiskService {
  // Bản tạm: chưa dùng Neo4j hay bộ luật.
  // Luôn ALLOW để nối được luồng S1 → S2. Bước B4 sẽ thay bằng bộ luật thật.
  assess(dto: CreateAssessmentDto): AssessmentResult {
    // Cùng claim luôn cho cùng assessmentId,
    // nhờ vậy S2 idempotent mà chưa cần lưu trữ.
    const assessmentId = createHash('sha256')
      .update(dto.claimId)
      .digest('hex');

    return {
      assessmentId,
      claimId: dto.claimId,
      userId: dto.userId,
      campaignId: dto.campaignId,
      level: 'LOW',
      decision: 'ALLOW',
      reasons: [],
      ruleVersion: 'stub-v1',
      evaluatedAt: new Date().toISOString(),
    };
  }
}
