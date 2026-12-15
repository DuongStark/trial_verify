import { PrismaService } from '../prisma/prisma.service.js';
import { ClaimRetryWorker } from './claim-retry.worker.js';
import { RiskClient } from './risk-client.service.js';
import { TrialsService } from './trials.service.js';

function setup(state = 'CLOSED') {
  const prisma = {
    trialClaim: {
      findMany: vi.fn().mockResolvedValue([{ claimId: 'c1' }, { claimId: 'c2' }]),
    },
  };
  const risk = { breaker: { getState: () => state } };
  const trials = { assessClaim: vi.fn().mockResolvedValue({}) };
  const worker = new ClaimRetryWorker(
    prisma as unknown as PrismaService,
    risk as unknown as RiskClient,
    trials as unknown as TrialsService,
  );
  return { prisma, trials, worker };
}

describe('ClaimRetryWorker', () => {
  it('chấm lại các claim PENDING đến hạn', async () => {
    const { prisma, trials, worker } = setup();
    await expect(worker.runOnce()).resolves.toBe(2);
    expect(prisma.trialClaim.findMany.mock.calls[0][0].where.status).toBe('PENDING_RISK_CHECK');
    expect(trials.assessClaim).toHaveBeenCalledWith('c1');
    expect(trials.assessClaim).toHaveBeenCalledWith('c2');
  });

  it('cầu dao đang OPEN: bỏ qua lượt này', async () => {
    const { prisma, worker } = setup('OPEN');
    await expect(worker.runOnce()).resolves.toBe(0);
    expect(prisma.trialClaim.findMany).not.toHaveBeenCalled();
  });
});
