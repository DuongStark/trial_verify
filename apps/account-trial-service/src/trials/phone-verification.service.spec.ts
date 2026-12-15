import { Prisma } from '@prisma/client';
import { hashCode } from '../common/verification-code.js';
import { MailService } from '../mail/mail.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { normalizePhone, PhoneVerificationService } from './phone-verification.service.js';

const CLAIM_ID = '11111111-1111-4111-8111-111111111111';
const CLAIM = {
  campaignId: 'PREMIUM_7_DAYS',
  status: 'VERIFY_REQUIRED',
  decision: 'VERIFY',
  riskLevel: 'MEDIUM',
  reasonsJson: ['DEVICE_MISSING'],
  campaign: { durationDays: 7 },
};
const CODE = {
  id: 'code-1',
  target: '+84912345678',
  codeHash: hashCode('123456'),
  expiresAt: new Date(Date.now() + 600_000),
  createdAt: new Date(Date.now() - 120_000),
};

function setup() {
  const tx = {
    verificationCode: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    trialClaim: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    outboxEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    tx,
    trialClaim: {
      findFirst: vi.fn().mockResolvedValueOnce(CLAIM).mockResolvedValue(null),
      findUniqueOrThrow: vi.fn().mockResolvedValue({
        claimId: CLAIM_ID,
        campaignId: CLAIM.campaignId,
        status: 'ACTIVE',
        requestedAt: new Date(),
        activatedAt: new Date(),
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      }),
    },
    verificationCode: {
      create: vi.fn().mockResolvedValue({}),
      findFirst: vi.fn().mockResolvedValue(CODE),
      update: vi.fn().mockResolvedValue({}),
      aggregate: vi.fn().mockResolvedValue({ _sum: { attempts: 1 } }),
    },
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  };
  const mail = { send: vi.fn().mockResolvedValue(undefined) };
  const service = new PhoneVerificationService(
    prisma as unknown as PrismaService,
    mail as unknown as MailService,
  );
  return { prisma, mail, service };
}

describe('PhoneVerificationService', () => {
  it('chuẩn hóa số 0xxx thành +84xxx', () => {
    expect(normalizePhone('0912345678')).toBe('+84912345678');
    expect(normalizePhone('+84912345678')).toBe('+84912345678');
  });

  describe('requestCode', () => {
    it('gửi mã qua SMS giả lập (Mailpit), chỉ lưu bản băm', async () => {
      const { prisma, mail, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue(null);
      await service.requestCode('user-1', CLAIM_ID, '0912345678');
      const { data } = prisma.verificationCode.create.mock.calls[0][0];
      expect(data).toMatchObject({ purpose: 'PHONE', claimId: CLAIM_ID, target: '+84912345678' });
      expect(data.codeHash).toHaveLength(64);
      expect(mail.send).toHaveBeenCalledOnce();
    });

    it('số đã dùng cho campaign: 409 PHONE_ALREADY_USED', async () => {
      const { prisma, service } = setup();
      prisma.trialClaim.findFirst.mockReset();
      prisma.trialClaim.findFirst
        .mockResolvedValueOnce(CLAIM)
        .mockResolvedValueOnce({ claimId: 'claim-khac' });
      await expect(service.requestCode('user-1', CLAIM_ID, '0912345678')).rejects.toMatchObject({
        response: { code: 'PHONE_ALREADY_USED' },
      });
    });

    it('xin lại trong 60 giây: 429 RESEND_TOO_SOON', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue({ ...CODE, createdAt: new Date() });
      await expect(service.requestCode('user-1', CLAIM_ID, '0912345678')).rejects.toMatchObject({
        status: 429,
      });
    });

    it('claim không ở VERIFY_REQUIRED: 409', async () => {
      const { prisma, service } = setup();
      prisma.trialClaim.findFirst.mockReset();
      prisma.trialClaim.findFirst.mockResolvedValue({ ...CLAIM, status: 'ACTIVE' });
      await expect(service.requestCode('user-1', CLAIM_ID, '0912345678')).rejects.toMatchObject({
        response: { code: 'CLAIM_NOT_AWAITING_VERIFICATION' },
      });
    });
  });

  describe('verifyCode', () => {
    it('đúng mã: ACTIVE + ghi số điện thoại + outbox activated (verifiedByPhone)', async () => {
      const { prisma, service } = setup();
      const view = await service.verifyCode('user-1', CLAIM_ID, '123456');
      expect(view.status).toBe('ACTIVE');
      expect(prisma.tx.trialClaim.updateMany.mock.calls[0][0].data).toMatchObject({
        status: 'ACTIVE',
        phoneNumber: '+84912345678',
      });
      expect(prisma.tx.outboxEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'trial.activated.v1',
          payloadJson: expect.objectContaining({ verifiedByPhone: true }),
        }),
      });
    });

    it('sai mã: 422 INVALID_CODE kèm số lần còn lại', async () => {
      const { service } = setup();
      await expect(service.verifyCode('user-1', CLAIM_ID, '000000')).rejects.toMatchObject({
        response: { code: 'INVALID_CODE', details: [{ remainingAttempts: 4 }] },
      });
    });

    it('sai lần thứ 5: REJECTED + outbox rejected PHONE_VERIFICATION_FAILED', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.aggregate.mockResolvedValue({ _sum: { attempts: 5 } });
      await expect(service.verifyCode('user-1', CLAIM_ID, '000000')).rejects.toMatchObject({
        response: { code: 'TOO_MANY_ATTEMPTS' },
      });
      expect(prisma.tx.trialClaim.updateMany.mock.calls[0][0].data.status).toBe('REJECTED');
      expect(prisma.tx.outboxEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'trial.rejected.v1',
          payloadJson: expect.objectContaining({ rejectReason: 'PHONE_VERIFICATION_FAILED' }),
        }),
      });
    });

    it('mã hết hạn: 422 CODE_EXPIRED', async () => {
      const { prisma, service } = setup();
      prisma.verificationCode.findFirst.mockResolvedValue({ ...CODE, expiresAt: new Date(0) });
      await expect(service.verifyCode('user-1', CLAIM_ID, '123456')).rejects.toMatchObject({
        response: { code: 'CODE_EXPIRED' },
      });
    });

    it('người khác vừa dùng số này (unique): 409 PHONE_ALREADY_USED', async () => {
      const { prisma, service } = setup();
      prisma.tx.trialClaim.updateMany.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '6' }),
      );
      await expect(service.verifyCode('user-1', CLAIM_ID, '123456')).rejects.toMatchObject({
        response: { code: 'PHONE_ALREADY_USED' },
      });
    });
  });
});
