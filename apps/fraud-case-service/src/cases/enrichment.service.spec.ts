import type { PrismaService } from '../prisma/prisma.service.js';
import { EnrichmentService } from './enrichment.service.js';
import type { GraphClient } from './graph-client.service.js';

const PENDING_CASE = {
  caseId: 'case-1',
  userId: 'user-1',
  caseType: 'PHONE_VERIFIED',
  enrichmentStatus: 'PENDING',
};

function setup(relatedCaseCount = 0) {
  const tx = {
    fraudCase: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    caseEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    fraudCase: {
      findUnique: vi.fn().mockResolvedValue(PENDING_CASE),
      update: vi.fn().mockResolvedValue({}),
      count: vi.fn().mockResolvedValue(relatedCaseCount),
    },
    $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  };
  const graphClient = { getNeighbors: vi.fn() };
  const service = new EnrichmentService(
    prisma as unknown as PrismaService,
    graphClient as unknown as GraphClient,
  );
  return { prisma, tx, graphClient, service };
}

describe('EnrichmentService.enrichCase', () => {
  it('thành công → lưu related_user_ids, DONE, tăng mức khi ≥ 2 hồ sơ liên quan', async () => {
    const { tx, graphClient, service } = setup(2);
    graphClient.getNeighbors.mockResolvedValue([
      { userId: 'user-2', sharedDevices: 1, sharedIps: 0 },
      { userId: 'user-3', sharedDevices: 0, sharedIps: 1 },
      { userId: 'user-1', sharedDevices: 1, sharedIps: 1 },
    ]);

    await service.enrichCase('case-1');

    expect(tx.fraudCase.updateMany).toHaveBeenCalledWith({
      where: { caseId: 'case-1', enrichmentStatus: 'PENDING' },
      data: expect.objectContaining({
        relatedUserIds: ['user-2', 'user-3'],
        severity: 'P2',
        enrichmentStatus: 'DONE',
      }),
    });
    expect(tx.caseEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ eventType: 'CASE_ENRICHED' }),
    });
  });

  it('S2 lỗi → giữ PENDING, tăng attempts, hẹn lần sau', async () => {
    const { prisma, tx, graphClient, service } = setup();
    graphClient.getNeighbors.mockRejectedValue(new Error('S2 trả HTTP 503'));

    await service.enrichCase('case-1');

    expect(prisma.fraudCase.update).toHaveBeenCalledWith({
      where: { caseId: 'case-1' },
      data: expect.objectContaining({
        enrichmentAttempts: { increment: 1 },
        lastError: 'S2 trả HTTP 503',
        nextEnrichmentAt: expect.any(Date),
      }),
    });
    expect(tx.fraudCase.updateMany).not.toHaveBeenCalled();
  });
});
