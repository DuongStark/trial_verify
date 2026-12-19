import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateClaimDto } from './dto/create-claim.dto.js';
import { CLAIM_SELECT, isUuid, toClaimView } from './claim-view.js';
import type { ClaimView } from './claim-view.js';
import { RiskClient, RiskRequestRejectedError } from './risk-client.service.js';
import type { RiskAssessmentResponse } from './risk-client.service.js';
import {
  activatedEvent,
  rejectedEvent,
  trialPeriod,
} from './trial-events.js';

// Retry worker thử lại sau 15 giây (THIET_KE_CHOT mục 3.5).
export const RETRY_DELAY_MS = 15_000;
// S2 trả 4xx = lỗi code/cấu hình của chính hệ thống (client không tự gây ra được):
// vẫn thử lại nhưng thưa, để sửa xong lỗi thì claim tự chạy tiếp, không kẹt PENDING mãi.
export const REJECTED_RETRY_DELAY_MS = 5 * 60_000;

export interface CampaignView {
  campaignId: string;
  name: string;
  durationDays: number;
  active: boolean;
}

@Injectable()
export class TrialsService {
  private readonly logger = new Logger(TrialsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly riskClient: RiskClient,
  ) {}

  // Chỉ trả campaign đang bật; campaign tắt không nên xuất hiện cho user.
  listActiveCampaigns(): Promise<CampaignView[]> {
    return this.prisma.trialCampaign.findMany({
      where: { active: true },
      select: {
        campaignId: true,
        name: true,
        durationDays: true,
        active: true,
      },
      orderBy: { campaignId: 'asc' },
    });
  }

  async listClaims(userId: string): Promise<ClaimView[]> {
    const rows = await this.prisma.trialClaim.findMany({
      where: { userId },
      select: CLAIM_SELECT,
      orderBy: { requestedAt: 'desc' },
    });
    return rows.map((row) => toClaimView(row));
  }

  // Claim của người khác cũng trả 404: không cho dò claimId của ai tồn tại.
  async getClaim(userId: string, claimId: string): Promise<ClaimView> {
    const row = isUuid(claimId)
      ? await this.prisma.trialClaim.findFirst({
          where: { claimId, userId },
          select: CLAIM_SELECT,
        })
      : null;
    if (!row) {
      throw new NotFoundException({
        code: 'CLAIM_NOT_FOUND',
        message: 'Không tìm thấy yêu cầu dùng thử',
      });
    }
    return toClaimView(row);
  }

  async createClaim(
    userId: string,
    dto: CreateClaimDto,
    idempotencyKey: string | undefined,
    clientIp: string | null,
  ): Promise<ClaimView> {
    const key = idempotencyKey?.trim();
    if (!key) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Thiếu header Idempotency-Key',
      });
    }
    if (key.length > 128) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_INVALID',
        message: 'Idempotency-Key quá dài (tối đa 128 ký tự)',
      });
    }
    // Lớp rào 1: chỉ hộp thư thật, đã xác minh, mới được xin trial.
    const account = await this.prisma.account.findUnique({
      where: { userId },
      select: { emailVerified: true },
    });
    if (!account?.emailVerified) {
      throw new ForbiddenException({
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Hãy xác minh email trước khi nhận dùng thử',
      });
    }
    const campaign = await this.prisma.trialCampaign.findUnique({
      where: { campaignId: dto.campaignId },
      select: { active: true },
    });
    if (!campaign || !campaign.active) {
      throw new UnprocessableEntityException({
        code: 'CAMPAIGN_INACTIVE',
        message: 'Campaign không tồn tại hoặc đã tắt',
      });
    }
    let claimId: string;
    try {
      // Lưu visitorId + IP để retry worker gửi lại cho S2 đúng dữ liệu lần đầu.
      const created = await this.prisma.trialClaim.create({
        data: {
          userId,
          campaignId: dto.campaignId,
          idempotencyKey: key,
          visitorId: dto.visitorId ?? null,
          clientIp,
          // Hẹn sẵn cho retry worker: nếu S1 dừng trước khi gọi xong S2,
          // claim vẫn được nhặt lại thay vì kẹt PENDING mãi.
          nextRetryAt: new Date(Date.now() + RETRY_DELAY_MS),
        },
        select: { claimId: true },
      });
      claimId = created.claimId;
    } catch (error) {
      // Hai request đồng thời có thể cùng lọt qua bước kiểm tra.
      // Unique constraint của PostgreSQL là chốt chặn cuối.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        claimId = await this.resolveClaimConflict(userId, dto.campaignId, key);
      } else {
        throw error;
      }
    }
    return this.assessClaim(claimId);
  }

  // Dùng chung cho request tạo claim và retry worker.
  async assessClaim(claimId: string): Promise<ClaimView> {
    const claim = await this.prisma.trialClaim.findUniqueOrThrow({
      where: { claimId },
      select: {
        ...CLAIM_SELECT,
        userId: true,
        visitorId: true,
        clientIp: true,
        campaign: { select: { durationDays: true } },
      },
    });
    // Claim đã rời trạng thái chờ (ví dụ ACTIVE) → không đánh giá lại.
    if (claim.status !== 'PENDING_RISK_CHECK') {
      return toClaimView(claim);
    }
    let assessment: RiskAssessmentResponse;
    try {
      assessment = await this.riskClient.assess({
        claimId,
        userId: claim.userId,
        campaignId: claim.campaignId,
        visitorId: claim.visitorId,
        ip: claim.clientIp,
      });
    } catch (error) {
      // S2 lỗi / timeout / cầu dao ngắt: giữ PENDING, không bao giờ tự cấp trial.
      // S2 trả 4xx: cũng giữ PENDING, hẹn thử lại thưa hơn.
      return this.keepPending(
        claimId,
        error instanceof Error ? error.message : 'S2 không phản hồi',
        error instanceof RiskRequestRejectedError
          ? REJECTED_RETRY_DELAY_MS
          : RETRY_DELAY_MS,
      );
    }
    if (!['ALLOW', 'VERIFY', 'REJECT'].includes(assessment.decision)) {
      // Không hiểu câu trả lời của S2 → không cấp trial.
      return this.keepPending(
        claimId,
        `S2 trả decision không hợp lệ: ${assessment.decision}`,
        RETRY_DELAY_MS,
      );
    }
    await this.applyAssessment(
      { ...claim, claimId },
      assessment,
      claim.campaign.durationDays,
    );
    return this.readClaim(claimId);
  }

  // Auto policy: đổi lời khuyên của S2 thành trạng thái thật của claim.
  // Cập nhật claim và ghi outbox trong CÙNG transaction: hoặc cả hai, hoặc không gì cả.
  private async applyAssessment(
    claim: { claimId: string; userId: string; campaignId: string },
    assessment: RiskAssessmentResponse,
    durationDays: number,
  ): Promise<void> {
    const result = {
      claimId: claim.claimId,
      userId: claim.userId,
      campaignId: claim.campaignId,
      decision: assessment.decision,
      riskLevel: assessment.level,
      reasons: assessment.reasons,
    };
    const common = {
      assessmentId: assessment.assessmentId,
      riskLevel: assessment.level,
      decision: assessment.decision,
      reasonsJson: assessment.reasons,
      lastError: null,
      nextRetryAt: null,
    };
    await this.prisma.$transaction(async (tx) => {
      const period = trialPeriod(durationDays);
      const data: Prisma.TrialClaimUpdateManyMutationInput =
        assessment.decision === 'ALLOW'
          ? { ...common, status: 'ACTIVE', ...period }
          : assessment.decision === 'VERIFY'
            ? { ...common, status: 'VERIFY_REQUIRED' }
            : { ...common, status: 'REJECTED' };
      // Chỉ đổi khi claim vẫn đang chờ, để request đến muộn không ghi đè.
      const updated = await tx.trialClaim.updateMany({
        where: { claimId: claim.claimId, status: 'PENDING_RISK_CHECK' },
        data,
      });
      if (updated.count === 0) return;
      // VERIFY chưa phát event: kết quả cuối có sau bước xác minh số điện thoại.
      if (assessment.decision === 'ALLOW') {
        await tx.outboxEvent.create({
          data: activatedEvent(result, period.activatedAt, period.expiresAt, false),
        });
      } else if (assessment.decision === 'REJECT') {
        await tx.outboxEvent.create({ data: rejectedEvent(result, 'RISK') });
      }
    });
  }

  private async keepPending(
    claimId: string,
    reason: string,
    retryDelayMs: number,
  ): Promise<ClaimView> {
    this.logger.warn(`Chưa xử lý được claim ${claimId}: ${reason}`);
    // Chỉ ghi lỗi khi claim vẫn đang chờ, để không ghi nhầm vào claim
    // mà request khác đã xử lý xong.
    await this.prisma.trialClaim.updateMany({
      where: { claimId, status: 'PENDING_RISK_CHECK' },
      data: {
        lastError: reason,
        retryCount: { increment: 1 },
        nextRetryAt: new Date(Date.now() + retryDelayMs),
      },
    });
    return this.readClaim(claimId);
  }

  // Đọc lại để luôn trả trạng thái thật, kể cả khi request khác đổi trước.
  private async readClaim(claimId: string): Promise<ClaimView> {
    const row = await this.prisma.trialClaim.findUniqueOrThrow({
      where: { claimId },
      select: CLAIM_SELECT,
    });
    return toClaimView(row);
  }

  private async resolveClaimConflict(
    userId: string,
    campaignId: string,
    idempotencyKey: string,
  ): Promise<string> {
    const byKey = await this.prisma.trialClaim.findUnique({
      where: { userId_idempotencyKey: { userId, idempotencyKey } },
      select: { claimId: true, campaignId: true },
    });
    if (byKey) {
      if (byKey.campaignId !== campaignId) {
        throw new ConflictException({
          code: 'IDEMPOTENCY_KEY_REUSED',
          message: 'Idempotency-Key đã được dùng cho campaign khác',
        });
      }
      // Cùng key + cùng campaign: trả lại claim cũ, không tạo mới.
      return byKey.claimId;
    }
    const byCampaign = await this.prisma.trialClaim.findUnique({
      where: { userId_campaignId: { userId, campaignId } },
      select: { claimId: true },
    });
    if (byCampaign) {
      throw new ConflictException({
        code: 'TRIAL_ALREADY_CLAIMED',
        message: 'Bạn đã nhận trial cho campaign này',
      });
    }
    throw new ConflictException({
      code: 'CLAIM_CONFLICT',
      message: 'Không thể tạo claim, vui lòng thử lại',
    });
  }
}
