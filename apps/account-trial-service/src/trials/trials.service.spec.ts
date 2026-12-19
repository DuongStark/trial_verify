import {
  BadRequestException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CircuitOpenError } from '../common/circuit-breaker.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { RiskClient, RiskRequestRejectedError } from './risk-client.service.js';
import {
  REJECTED_RETRY_DELAY_MS,
  RETRY_DELAY_MS,
  TrialsService,
} from './trials.service.js';

const CAMPAIGN_ID = 'PREMIUM_7_DAYS';
const CLAIM_ID = '11111111-1111-4111-8111-111111111111';

const PENDING_ROW = {
  claimId: CLAIM_ID,
  campaignId: CAMPAIGN_ID,
  status: 'PENDING_RISK_CHECK',
  requestedAt: new Date('2026-01-01T00:00:00Z'),
  activatedAt: null,
  expiresAt: null,
  userId: 'user-1',
  visitorId: 'visitor-1',
  clientIp: '10.0.0.1',
  campaign: { durationDays: 7 },
};

const ASSESSMENT = {
  assessmentId: 'assessment-1',
  claimId: CLAIM_ID,
  level: 'LOW',
  decision: 'ALLOW',
  reasons: [],
  evaluatedAt: '2026-01-01T00:00:01.000Z',
};

function uniqueConstraintError(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.19.3',
  });
}

function createPrismaMock() {
  const tx = {
    trialClaim: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    outboxEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  return {
    tx,
    account: { findUnique: vi.fn().mockResolvedValue({ emailVerified: true }) },
    trialCampaign: {
      findMany: vi.fn(),
      findUnique: vi.fn().mockResolvedValue({ active: true }),
    },
    trialClaim: {
      create: vi.fn().mockResolvedValue({ claimId: CLAIM_ID }),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      // Lần 1: assessClaim đọc claim; lần 2: đọc lại trạng thái sau khi xử lý.
      findUniqueOrThrow: vi.fn().mockResolvedValue(PENDING_ROW),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    $transaction: vi.fn(async (callback: (client: typeof tx) => unknown) => callback(tx)),
  };
}

function setup() {
  const prisma = createPrismaMock();
  const risk = { assess: vi.fn().mockResolvedValue(ASSESSMENT) };
  const service = new TrialsService(
    prisma as unknown as PrismaService,
    risk as unknown as RiskClient,
  );
  const create = (key: string | undefined = 'key-1', visitorId?: string) =>
    service.createClaim('user-1', { campaignId: CAMPAIGN_ID, visitorId }, key, '10.0.0.1');
  return { prisma, risk, service, create };
}

describe('TrialsService', () => {
  it('listActiveCampaigns chỉ lấy campaign active', async () => {
    const { prisma, service } = setup();
    prisma.trialCampaign.findMany.mockResolvedValue([]);
    await service.listActiveCampaigns();
    expect(prisma.trialCampaign.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { active: true } }),
    );
  });

  describe('createClaim', () => {
    it('lưu visitorId + IP và gửi cả hai cho S2', async () => {
      const { prisma, risk, create } = setup();
      await create('key-1', 'visitor-1');
      expect(prisma.trialClaim.create).toHaveBeenCalledWith({
        data: {
          userId: 'user-1',
          campaignId: CAMPAIGN_ID,
          idempotencyKey: 'key-1',
          visitorId: 'visitor-1',
          clientIp: '10.0.0.1',
          nextRetryAt: expect.any(Date),
        },
        select: { claimId: true },
      });
      expect(risk.assess).toHaveBeenCalledWith({
        claimId: CLAIM_ID,
        userId: 'user-1',
        campaignId: CAMPAIGN_ID,
        visitorId: 'visitor-1',
        ip: '10.0.0.1',
      });
    });

    it('ALLOW: ACTIVE đúng 7 ngày + outbox trial.activated.v1 trong cùng transaction', async () => {
      const { prisma, create } = setup();
      await create();
      const { data } = prisma.tx.trialClaim.updateMany.mock.calls[0][0];
      expect(data.status).toBe('ACTIVE');
      expect(data.expiresAt.getTime() - data.activatedAt.getTime()).toBe(7 * 24 * 3600 * 1000);
      expect(prisma.tx.outboxEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'trial.activated.v1',
          payloadJson: expect.objectContaining({ verifiedByPhone: false, claimId: CLAIM_ID }),
        }),
      });
    });

    it('REJECT: REJECTED + outbox trial.rejected.v1 (rejectReason RISK)', async () => {
      const { prisma, risk, create } = setup();
      risk.assess.mockResolvedValue({
        ...ASSESSMENT,
        decision: 'REJECT',
        level: 'HIGH',
        reasons: ['DEVICE_ALREADY_USED_FOR_TRIAL'],
      });
      await create();
      expect(prisma.tx.trialClaim.updateMany.mock.calls[0][0].data.status).toBe('REJECTED');
      expect(prisma.tx.outboxEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          eventType: 'trial.rejected.v1',
          payloadJson: expect.objectContaining({
            rejectReason: 'RISK',
            reasons: ['DEVICE_ALREADY_USED_FOR_TRIAL'],
          }),
        }),
      });
    });

    it('VERIFY: VERIFY_REQUIRED và chưa phát event', async () => {
      const { prisma, risk, create } = setup();
      risk.assess.mockResolvedValue({ ...ASSESSMENT, decision: 'VERIFY', level: 'MEDIUM' });
      await create();
      expect(prisma.tx.trialClaim.updateMany.mock.calls[0][0].data.status).toBe('VERIFY_REQUIRED');
      expect(prisma.tx.outboxEvent.create).not.toHaveBeenCalled();
    });

    it('claim đã bị request khác xử lý (count=0): không ghi outbox', async () => {
      const { prisma, create } = setup();
      prisma.tx.trialClaim.updateMany.mockResolvedValue({ count: 0 });
      await create();
      expect(prisma.tx.outboxEvent.create).not.toHaveBeenCalled();
    });

    it('trả trạng thái REJECTED kèm câu thông báo chung, không lộ lý do', async () => {
      const { prisma, create } = setup();
      prisma.trialClaim.findUniqueOrThrow
        .mockResolvedValueOnce(PENDING_ROW)
        .mockResolvedValueOnce({ ...PENDING_ROW, status: 'REJECTED' });
      const view = await create();
      expect(view.status).toBe('REJECTED');
      expect(view.message).toContain('Tài khoản của bạn vẫn hoạt động bình thường');
      expect(view).not.toHaveProperty('reasons');
      expect(view).not.toHaveProperty('riskLevel');
    });

    it.each([
      ['S2 timeout', new Error('The operation was aborted due to timeout')],
      ['cầu dao ngắt', new CircuitOpenError()],
    ])('%s: giữ PENDING và hẹn thử lại', async (_name, error) => {
      const { prisma, risk, create } = setup();
      risk.assess.mockRejectedValue(error);
      await create();
      const { data } = prisma.trialClaim.updateMany.mock.calls[0][0];
      expect(data.nextRetryAt).toBeInstanceOf(Date);
      expect(data.retryCount).toEqual({ increment: 1 });
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('S2 trả 4xx: giữ PENDING, hẹn thử lại thưa (5 phút) thay vì 15 giây', async () => {
      const { prisma, risk, create } = setup();
      risk.assess.mockRejectedValue(new RiskRequestRejectedError(400));
      const before = Date.now();
      await create();
      const { data } = prisma.trialClaim.updateMany.mock.calls[0][0];
      expect(data.nextRetryAt.getTime() - before).toBeGreaterThanOrEqual(REJECTED_RETRY_DELAY_MS);
      expect(REJECTED_RETRY_DELAY_MS).toBeGreaterThan(RETRY_DELAY_MS);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('decision lạ: giữ PENDING, không cấp trial', async () => {
      const { prisma, risk, create } = setup();
      risk.assess.mockResolvedValue({ ...ASSESSMENT, decision: 'MAYBE' });
      await create();
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.trialClaim.updateMany.mock.calls[0][0].data.lastError).toContain('MAYBE');
    });

    it('claim cũ đã ACTIVE (gửi lại cùng key): trả claim cũ, không gọi S2', async () => {
      const { prisma, risk, create } = setup();
      prisma.trialClaim.create.mockRejectedValue(uniqueConstraintError());
      prisma.trialClaim.findUnique.mockResolvedValue({ claimId: CLAIM_ID, campaignId: CAMPAIGN_ID });
      prisma.trialClaim.findUniqueOrThrow.mockResolvedValue({ ...PENDING_ROW, status: 'ACTIVE' });
      const view = await create();
      expect(view.status).toBe('ACTIVE');
      expect(risk.assess).not.toHaveBeenCalled();
    });

    it('cùng key nhưng khác campaign: 409 IDEMPOTENCY_KEY_REUSED', async () => {
      const { prisma, create } = setup();
      prisma.trialClaim.create.mockRejectedValue(uniqueConstraintError());
      prisma.trialClaim.findUnique.mockResolvedValue({ claimId: CLAIM_ID, campaignId: 'KHAC' });
      await expect(create()).rejects.toMatchObject({ response: { code: 'IDEMPOTENCY_KEY_REUSED' } });
    });

    it('key khác nhưng đã claim campaign: 409 TRIAL_ALREADY_CLAIMED', async () => {
      const { prisma, create } = setup();
      prisma.trialClaim.create.mockRejectedValue(uniqueConstraintError());
      prisma.trialClaim.findUnique
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ claimId: CLAIM_ID });
      await expect(create('key-moi')).rejects.toMatchObject({
        response: { code: 'TRIAL_ALREADY_CLAIMED' },
      });
    });

    it('thiếu Idempotency-Key: 400', async () => {
      const { create } = setup();
      await expect(create('')).rejects.toBeInstanceOf(BadRequestException);
    });

    it('chưa xác minh email: 403 EMAIL_NOT_VERIFIED', async () => {
      const { prisma, create } = setup();
      prisma.account.findUnique.mockResolvedValue({ emailVerified: false });
      await expect(create()).rejects.toMatchObject({
        status: 403,
        response: { code: 'EMAIL_NOT_VERIFIED' },
      });
      expect(prisma.trialClaim.create).not.toHaveBeenCalled();
    });

    it('campaign tắt: 422 CAMPAIGN_INACTIVE', async () => {
      const { prisma, create } = setup();
      prisma.trialCampaign.findUnique.mockResolvedValue({ active: false });
      await expect(create()).rejects.toBeInstanceOf(UnprocessableEntityException);
    });
  });

  describe('getClaim', () => {
    it('ACTIVE đã quá hạn hiển thị EXPIRED', async () => {
      const { prisma, service } = setup();
      prisma.trialClaim.findFirst.mockResolvedValue({
        ...PENDING_ROW,
        status: 'ACTIVE',
        expiresAt: new Date('2020-01-01T00:00:00Z'),
      });
      await expect(service.getClaim('user-1', CLAIM_ID)).resolves.toMatchObject({
        status: 'EXPIRED',
      });
    });

    it('claim của người khác hoặc id sai định dạng: 404', async () => {
      const { prisma, service } = setup();
      prisma.trialClaim.findFirst.mockResolvedValue(null);
      await expect(service.getClaim('user-2', CLAIM_ID)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.getClaim('user-1', 'abc')).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
