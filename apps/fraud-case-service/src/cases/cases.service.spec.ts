import {
  ConflictException,
  GatewayTimeoutException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { FraudCase } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service.js';
import { CasesService } from './cases.service.js';
import { GraphClient, GraphError } from './graph-client.service.js';

const CASE_ID = '11111111-1111-4111-8111-111111111111';

function fraudCase(overrides: Partial<FraudCase> = {}): FraudCase {
  return {
    caseId: CASE_ID,
    claimId: 'claim-1',
    userId: 'user-1',
    campaignId: 'PREMIUM_7_DAYS',
    caseType: 'AUTO_REJECT',
    riskLevel: 'HIGH',
    reasonsJson: ['DEVICE_ALREADY_USED_FOR_TRIAL'],
    severity: 'P1',
    relatedUserIds: [],
    enrichmentStatus: 'DONE',
    enrichmentAttempts: 1,
    nextEnrichmentAt: null,
    lastError: null,
    status: 'OPEN',
    conclusion: null,
    conclusionNote: null,
    closedAt: null,
    createdAt: new Date('2026-12-12T10:00:00Z'),
    ...overrides,
  };
}

function setup(found: FraudCase | null = fraudCase()) {
  const tx = {
    fraudCase: { updateMany: vi.fn().mockResolvedValue({ count: 1 }) },
    caseEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    fraudCase: {
      findUnique: vi.fn().mockResolvedValue(found),
      findMany: vi.fn().mockResolvedValue([]),
      count: vi.fn().mockResolvedValue(0),
    },
    $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  };
  const graphClient = { getUserGraph: vi.fn() };
  const service = new CasesService(
    prisma as unknown as PrismaService,
    graphClient as unknown as GraphClient,
  );
  return { prisma, tx, graphClient, service };
}

describe('CasesService', () => {
  describe('listCases', () => {
    it('422 INVALID_FILTER khi severity sai', async () => {
      const { service } = setup();
      const promise = service.listCases({ severity: 'P9' });

      await expect(promise).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      await expect(promise).rejects.toMatchObject({
        response: { code: 'INVALID_FILTER' },
      });
    });

    it('422 INVALID_FILTER khi type hoặc limit sai', async () => {
      const { service } = setup();
      await expect(service.listCases({ type: 'FOO' })).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
      await expect(service.listCases({ limit: '0' })).rejects.toBeInstanceOf(
        UnprocessableEntityException,
      );
    });

    it('lọc đúng và sắp P1 trước, mới nhất trước', async () => {
      const { prisma, service } = setup();

      const result = await service.listCases({
        severity: 'P1',
        status: 'OPEN',
      });

      expect(result).toEqual({ items: [], total: 0, limit: 50, offset: 0 });
      expect(prisma.fraudCase.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { severity: 'P1', caseType: undefined, status: 'OPEN' },
          orderBy: [{ severity: 'asc' }, { createdAt: 'desc' }],
        }),
      );
    });
  });

  it('404 CASE_NOT_FOUND khi id không phải uuid (không gọi DB)', async () => {
    const { prisma, service } = setup();

    await expect(service.getCase('abc')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.fraudCase.findUnique).not.toHaveBeenCalled();
  });

  describe('concludeCase', () => {
    it('409 CASE_NOT_READY khi enrichment chưa DONE', async () => {
      const { service } = setup(fraudCase({ enrichmentStatus: 'PENDING' }));
      const promise = service.concludeCase(CASE_ID, {
        conclusion: 'FALSE_POSITIVE',
      });

      await expect(promise).rejects.toBeInstanceOf(ConflictException);
      await expect(promise).rejects.toMatchObject({
        response: { code: 'CASE_NOT_READY' },
      });
    });

    it('409 CASE_ALREADY_CLOSED khi hồ sơ đã đóng', async () => {
      const { service } = setup(fraudCase({ status: 'CLOSED' }));

      await expect(
        service.concludeCase(CASE_ID, { conclusion: 'CONFIRMED_FRAUD' }),
      ).rejects.toMatchObject({ response: { code: 'CASE_ALREADY_CLOSED' } });
    });

    it('409 CASE_ALREADY_CLOSED khi admin khác vừa đóng trước (race)', async () => {
      const { tx, service } = setup();
      tx.fraudCase.updateMany.mockResolvedValue({ count: 0 });

      await expect(
        service.concludeCase(CASE_ID, { conclusion: 'CONFIRMED_FRAUD' }),
      ).rejects.toMatchObject({ response: { code: 'CASE_ALREADY_CLOSED' } });
      expect(tx.caseEvent.create).not.toHaveBeenCalled();
    });

    it('đóng hồ sơ và ghi CASE_CLOSED', async () => {
      const { tx, service } = setup();

      await service.concludeCase(CASE_ID, {
        conclusion: 'FALSE_POSITIVE',
        note: 'oan',
      });

      expect(tx.fraudCase.updateMany).toHaveBeenCalledWith({
        where: { caseId: CASE_ID, status: 'OPEN', enrichmentStatus: 'DONE' },
        data: expect.objectContaining({
          status: 'CLOSED',
          conclusion: 'FALSE_POSITIVE',
          conclusionNote: 'oan',
        }),
      });
      expect(tx.caseEvent.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ eventType: 'CASE_CLOSED' }),
      });
    });
  });

  describe('getGraph', () => {
    it('trả nguyên body S2', async () => {
      const { graphClient, service } = setup();
      graphClient.getUserGraph.mockResolvedValue({ nodes: [1], edges: [] });

      await expect(service.getGraph(CASE_ID)).resolves.toEqual({
        nodes: [1],
        edges: [],
      });
      expect(graphClient.getUserGraph).toHaveBeenCalledWith('user-1');
    });

    it('S2 không trả lời → 503 RISK_SERVICE_UNAVAILABLE', async () => {
      const { graphClient, service } = setup();
      graphClient.getUserGraph.mockRejectedValue(
        new GraphError('UNAVAILABLE', 'down', true),
      );
      const promise = service.getGraph(CASE_ID);

      await expect(promise).rejects.toBeInstanceOf(ServiceUnavailableException);
      await expect(promise).rejects.toMatchObject({
        response: { code: 'RISK_SERVICE_UNAVAILABLE' },
      });
    });

    it('S2 quá chậm → 504 RISK_SERVICE_TIMEOUT', async () => {
      const { graphClient, service } = setup();
      graphClient.getUserGraph.mockRejectedValue(
        new GraphError('TIMEOUT', 'slow', true),
      );

      await expect(service.getGraph(CASE_ID)).rejects.toBeInstanceOf(
        GatewayTimeoutException,
      );
    });

    it('S2 trả 404 → 404 USER_NOT_IN_GRAPH', async () => {
      const { graphClient, service } = setup();
      graphClient.getUserGraph.mockRejectedValue(
        new GraphError('NOT_FOUND', '404', false),
      );

      await expect(service.getGraph(CASE_ID)).rejects.toMatchObject({
        response: { code: 'USER_NOT_IN_GRAPH' },
      });
    });
  });
});
