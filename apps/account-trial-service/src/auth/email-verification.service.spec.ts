import {
  ConflictException,
  HttpStatus,
  UnprocessableEntityException,
} from '@nestjs/common';
import { hashCode } from '../common/verification-code.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { EmailVerificationService } from './email-verification.service.js';

const NOW = new Date('2026-12-12T10:00:00Z');

function codeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'code-1',
    codeHash: hashCode('123456'),
    expiresAt: new Date(NOW.getTime() + 5 * 60 * 1000),
    attempts: 0,
    createdAt: new Date(NOW.getTime() - 2 * 60 * 1000),
    ...overrides,
  };
}

function setup() {
  const prisma = {
    account: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ emailNormalized: 'an@example.com', emailVerified: false }),
      update: vi.fn().mockResolvedValue({}),
    },
    verificationCode: {
      create: vi.fn().mockResolvedValue({}),
      findFirst: vi.fn().mockResolvedValue(codeRow()),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  const mail = { send: vi.fn().mockResolvedValue(undefined) };
  const service = new EmailVerificationService(
    prisma as unknown as PrismaService,
    mail as unknown as MailService,
  );
  return { prisma, mail, service };
}

describe('EmailVerificationService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  describe('issue', () => {
    it('lưu bản băm của mã 6 số, hạn 10 phút, rồi gửi mã gốc qua email', async () => {
      const { prisma, mail, service } = setup();

      await service.issue('user-1', 'an@example.com');

      const { data } = prisma.verificationCode.create.mock.calls[0][0];
      const sentText: string = mail.send.mock.calls[0][2];
      const code = /\d{6}/.exec(sentText)?.[0];

      expect(code).toBeDefined();
      expect(data).toMatchObject({
        userId: 'user-1',
        purpose: 'EMAIL',
        target: 'an@example.com',
        codeHash: hashCode(code!),
      });
      expect(data.codeHash).not.toContain(code);
      expect(data.expiresAt.getTime() - NOW.getTime()).toBe(10 * 60 * 1000);
      expect(mail.send.mock.calls[0][0]).toBe('an@example.com');
    });
  });

  describe('verify', () => {
    it('mã đúng: đánh dấu mã đã dùng và email đã xác minh', async () => {
      const { prisma, service } = setup();

      await expect(service.verify('user-1', '123456')).resolves.toEqual({
        emailVerified: true,
      });

      expect(prisma.verificationCode.updateMany).toHaveBeenCalledWith({
        where: { id: 'code-1', usedAt: null },
        data: { usedAt: NOW },
      });
      expect(prisma.account.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: { emailVerified: true },
      });
    });

    it('mã sai: tăng số lần sai, trả 422 INVALID_CODE', async () => {
      const { prisma, service } = setup();

      await expect(service.verify('user-1', '000000')).rejects.toMatchObject({
        response: { code: 'INVALID_CODE' },
      });
      expect(prisma.verificationCode.update).toHaveBeenCalledWith({
        where: { id: 'code-1' },
        data: { attempts: { increment: 1 } },
      });
      expect(prisma.account.update).not.toHaveBeenCalled();
    });

    it('chưa từng xin mã: 422 INVALID_CODE', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue(null);

      await expect(service.verify('user-1', '123456')).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    });

    it('mã hết hạn: 422 CODE_EXPIRED, kể cả khi gõ đúng', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue(
        codeRow({ expiresAt: new Date(NOW.getTime() - 1) }),
      );

      await expect(service.verify('user-1', '123456')).rejects.toMatchObject({
        response: { code: 'CODE_EXPIRED' },
      });
      expect(prisma.account.update).not.toHaveBeenCalled();
    });

    it('đã sai 5 lần: 422 TOO_MANY_ATTEMPTS, kể cả khi gõ đúng', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue(codeRow({ attempts: 5 }));

      await expect(service.verify('user-1', '123456')).rejects.toMatchObject({
        response: { code: 'TOO_MANY_ATTEMPTS' },
      });
      expect(prisma.account.update).not.toHaveBeenCalled();
    });

    it('hai request cùng lúc: request đến sau không dùng lại được mã', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.updateMany.mockResolvedValue({ count: 0 });

      await expect(service.verify('user-1', '123456')).rejects.toMatchObject({
        response: { code: 'INVALID_CODE' },
      });
      expect(prisma.account.update).not.toHaveBeenCalled();
    });

    it('email đã xác minh: 409 EMAIL_ALREADY_VERIFIED', async () => {
      const { prisma, service } = setup();
      prisma.account.findUnique.mockResolvedValue({
        emailNormalized: 'an@example.com',
        emailVerified: true,
      });

      await expect(service.verify('user-1', '123456')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('resend', () => {
    it('mã gần nhất mới gửi chưa đủ 60 giây: 429 RESEND_TOO_SOON', async () => {
      const { prisma, mail, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue(
        codeRow({ createdAt: new Date(NOW.getTime() - 30 * 1000) }),
      );

      await expect(service.resend('user-1')).rejects.toMatchObject({
        status: HttpStatus.TOO_MANY_REQUESTS,
        response: { code: 'RESEND_TOO_SOON' },
      });
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('đủ 60 giây: tạo mã mới và gửi lại', async () => {
      const { prisma, mail, service } = setup();

      await expect(service.resend('user-1')).resolves.toEqual({ sent: true });
      expect(prisma.verificationCode.create).toHaveBeenCalledOnce();
      expect(mail.send).toHaveBeenCalledOnce();
    });

    it('email đã xác minh: 409, không gửi mã', async () => {
      const { prisma, mail, service } = setup();
      prisma.account.findUnique.mockResolvedValue({
        emailNormalized: 'an@example.com',
        emailVerified: true,
      });

      await expect(service.resend('user-1')).rejects.toBeInstanceOf(ConflictException);
      expect(mail.send).not.toHaveBeenCalled();
    });
  });
});
