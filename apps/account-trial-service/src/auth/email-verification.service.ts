import {
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CODE_MAX_ATTEMPTS,
  CODE_TTL_MS,
  RESEND_COOLDOWN_MS,
  generateCode,
  hashCode,
} from '../common/verification-code.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

@Injectable()
export class EmailVerificationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  // Tạo mã mới và gửi qua email. Mã cũ tự hết tác dụng vì verify chỉ xét mã mới nhất.
  async issue(userId: string, email: string): Promise<void> {
    const code = generateCode();

    await this.prisma.verificationCode.create({
      data: {
        userId,
        purpose: 'EMAIL',
        target: email,
        codeHash: hashCode(code),
        expiresAt: new Date(Date.now() + CODE_TTL_MS),
      },
    });

    await this.mail.send(
      email,
      'Mã xác minh email',
      `Mã xác minh của bạn: ${code}\nMã hết hạn sau 10 phút. Không chia sẻ mã này cho ai.`,
    );
  }

  async verify(userId: string, code: string): Promise<{ emailVerified: true }> {
    await this.getUnverifiedAccount(userId);
    const latest = await this.latestCode(userId);

    if (!latest) {
      throw this.invalidCode();
    }
    if (latest.expiresAt.getTime() <= Date.now()) {
      throw new UnprocessableEntityException({
        code: 'CODE_EXPIRED',
        message: 'Mã đã hết hạn, hãy xin mã mới',
      });
    }
    if (latest.attempts >= CODE_MAX_ATTEMPTS) {
      throw new UnprocessableEntityException({
        code: 'TOO_MANY_ATTEMPTS',
        message: 'Nhập sai quá nhiều lần, hãy xin mã mới',
      });
    }
    if (latest.codeHash !== hashCode(code)) {
      await this.prisma.verificationCode.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      throw this.invalidCode();
    }

    await this.prisma.$transaction(async (tx) => {
      // "Chỉ đánh dấu nếu chưa dùng": hai request cùng gửi đúng mã thì chỉ một request thắng.
      const used = await tx.verificationCode.updateMany({
        where: { id: latest.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count === 0) {
        throw this.invalidCode();
      }
      await tx.account.update({
        where: { userId },
        data: { emailVerified: true },
      });
    });

    return { emailVerified: true };
  }

  async resend(userId: string): Promise<{ sent: true }> {
    const account = await this.getUnverifiedAccount(userId);
    const latest = await this.latestCode(userId);

    if (latest && Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_MS) {
      throw new HttpException(
        { code: 'RESEND_TOO_SOON', message: 'Vui lòng chờ 60 giây trước khi xin mã mới' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    await this.issue(userId, account.emailNormalized);
    return { sent: true };
  }

  private async getUnverifiedAccount(userId: string) {
    const account = await this.prisma.account.findUnique({
      where: { userId },
      select: { emailNormalized: true, emailVerified: true },
    });

    if (!account) {
      throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Không tìm thấy tài khoản' });
    }
    if (account.emailVerified) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_VERIFIED',
        message: 'Email đã được xác minh',
      });
    }
    return account;
  }

  // Chỉ mã mới nhất còn chưa dùng mới có giá trị.
  private latestCode(userId: string) {
    return this.prisma.verificationCode.findFirst({
      where: { userId, purpose: 'EMAIL', usedAt: null },
      orderBy: { createdAt: 'desc' },
      select: { id: true, codeHash: true, expiresAt: true, attempts: true, createdAt: true },
    });
  }

  private invalidCode() {
    return new UnprocessableEntityException({
      code: 'INVALID_CODE',
      message: 'Mã xác minh không đúng',
    });
  }
}
