import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CODE_MAX_ATTEMPTS,
  CODE_TTL_MS,
  RESEND_COOLDOWN_MS,
  generateCode,
  hashCode,
} from '../common/verification-code.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CLAIM_SELECT, isUuid, toClaimView, USER_MESSAGES } from './claim-view.js';
import type { ClaimView } from './claim-view.js';
import {
  activatedEvent,
  asReasons,
  rejectedEvent,
  trialPeriod,
} from './trial-events.js';

// 0912345678 → +84912345678: một số chỉ có một cách viết, để kiểm tra trùng chính xác.
export function normalizePhone(phone: string): string {
  return phone.startsWith('0') ? `+84${phone.slice(1)}` : phone;
}

// Lớp rào 3: claim bị đánh giá VERIFY phải xác minh số điện thoại (THIET_KE_CHOT mục 1).
// SMS là giả lập: mã được gửi thành thư vào Mailpit.
@Injectable()
export class PhoneVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  async requestCode(userId: string, claimId: string, rawPhone: string) {
    const claim = await this.getAwaitingClaim(userId, claimId);
    const phoneNumber = normalizePhone(rawPhone);
    // BR-08: mỗi số chỉ nhận trial một lần cho mỗi campaign.
    const used = await this.prisma.trialClaim.findFirst({
      where: { campaignId: claim.campaignId, phoneNumber },
      select: { claimId: true },
    });
    if (used) throw this.phoneUsed();
    const latest = await this.latestCode(claimId);
    if (latest && Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
      throw new HttpException(
        { code: 'RESEND_TOO_SOON', message: 'Vui lòng chờ 60 giây trước khi xin mã mới' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    const code = generateCode();
    await this.prisma.verificationCode.create({
      data: {
        userId,
        purpose: 'PHONE',
        claimId,
        target: phoneNumber,
        codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      },
    });
    try {
      await this.mail.send(
        `sms${phoneNumber.replace('+', '')}@sms.trial.local`,
        `[SMS giả lập] gửi tới ${phoneNumber}`,
        `Mã xác minh dùng thử của bạn: ${code}. Hết hạn sau 10 phút.`,
      );
    } catch {
      throw new ServiceUnavailableException({
        code: 'SMS_SEND_FAILED',
        message: 'Chưa gửi được mã, vui lòng thử lại sau 60 giây',
      });
    }
    return {
      claimId,
      phoneNumber,
      expiresInSeconds: CODE_TTL_MS / 1000,
      resendAfterSeconds: RESEND_COOLDOWN_MS / 1000,
    };
  }

  async verifyCode(userId: string, claimId: string, code: string): Promise<ClaimView> {
    const claim = await this.getAwaitingClaim(userId, claimId);
    const latest = await this.latestCode(claimId);
    if (!latest) {
      throw this.invalidCode(CODE_MAX_ATTEMPTS - (await this.totalAttempts(claimId)));
    }
    if (latest.expiresAt.getTime() <= Date.now()) {
      throw new UnprocessableEntityException({
        code: 'CODE_EXPIRED',
        message: 'Mã đã hết hạn, hãy xin mã mới',
      });
    }
    const result = {
      claimId,
      userId,
      campaignId: claim.campaignId,
      decision: claim.decision,
      riskLevel: claim.riskLevel,
      reasons: asReasons(claim.reasonsJson),
    };
    if (latest.codeHash !== hashCode(code)) {
      await this.prisma.verificationCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      // BR-09: đếm cả các mã cũ của claim này, để xin mã mới không "reset" được số lần sai.
      const remaining = CODE_MAX_ATTEMPTS - (await this.totalAttempts(claimId));
      if (remaining > 0) throw this.invalidCode(remaining);
      await this.prisma.$transaction(async (tx) => {
        const updated = await tx.trialClaim.updateMany({
          where: { claimId, status: 'VERIFY_REQUIRED' },
          data: { status: 'REJECTED' },
        });
        if (updated.count === 1) {
          await tx.outboxEvent.create({
            data: rejectedEvent(result, 'PHONE_VERIFICATION_FAILED'),
          });
        }
      });
      throw new UnprocessableEntityException({
        code: 'TOO_MANY_ATTEMPTS',
        message: USER_MESSAGES.REJECTED,
      });
    }
    // Đúng mã thì không chấm điểm lại: số điện thoại chính là bằng chứng mới.
    const period = trialPeriod(claim.campaign.durationDays);
    try {
      await this.prisma.$transaction(async (tx) => {
        // "Chỉ đánh dấu nếu chưa dùng": hai request cùng gửi đúng mã thì chỉ một request thắng.
        const usedCode = await tx.verificationCode.updateMany({
          where: { id: latest.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        const updated = await tx.trialClaim.updateMany({
          where: { claimId, status: 'VERIFY_REQUIRED' },
          data: { status: 'ACTIVE', phoneNumber: latest.target, ...period },
        });
        if (usedCode.count === 0 || updated.count === 0) {
          throw this.notAwaiting();
        }
        await tx.outboxEvent.create({
          data: activatedEvent(result, period.activatedAt, period.expiresAt, true),
        });
      });
    } catch (error) {
      // Unique (campaign_id, phone_number): người khác vừa dùng số này trước.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw this.phoneUsed();
      }
      throw error;
    }
    const row = await this.prisma.trialClaim.findUniqueOrThrow({
      where: { claimId },
      select: CLAIM_SELECT,
    });
    return toClaimView(row);
  }

  private async getAwaitingClaim(userId: string, claimId: string) {
    const claim = isUuid(claimId)
      ? await this.prisma.trialClaim.findFirst({
          where: { claimId, userId },
          select: {
            campaignId: true,
            status: true,
            decision: true,
            riskLevel: true,
            reasonsJson: true,
            campaign: { select: { durationDays: true } },
          },
        })
      : null;
    if (!claim) {
      throw new NotFoundException({
        code: 'CLAIM_NOT_FOUND',
        message: 'Không tìm thấy yêu cầu dùng thử',
      });
    }
    if (claim.status !== 'VERIFY_REQUIRED') throw this.notAwaiting();
    return claim;
  }

  private latestCode(claimId: string) {
    return this.prisma.verificationCode.findFirst({
      where: { claimId, purpose: 'PHONE', usedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, target: true, codeHash: true, expiresAt: true, createdAt: true },
    });
  }

  private async totalAttempts(claimId: string): Promise<number> {
    const sum = await this.prisma.verificationCode.aggregate({
      where: { claimId, purpose: 'PHONE' },
      _sum: { attempts: true },
    });
    return sum._sum.attempts ?? 0;
  }

  private notAwaiting() {
    return new ConflictException({
      code: 'CLAIM_NOT_AWAITING_VERIFICATION',
      message: 'Yêu cầu này không ở bước xác minh số điện thoại',
    });
  }

  private phoneUsed() {
    return new ConflictException({
      code: 'PHONE_ALREADY_USED',
      message: 'Số điện thoại này đã được dùng để nhận bản dùng thử',
    });
  }

  private invalidCode(remainingAttempts: number) {
    return new UnprocessableEntityException({
      code: 'INVALID_CODE',
      message: 'Mã xác minh không đúng',
      details: [{ remainingAttempts }],
    });
  }
}
