import { Prisma } from '@prisma/client';
import {
  activatedEvent,
  rejectedEvent,
} from '../../test/fixtures/trial-events.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { TrialEventHandler } from './trial-event.handler.js';

// Prisma giả: $transaction chạy callback với chính object tx giả.
function createPrisma(
  options: { seen?: boolean; existingCase?: boolean } = {},
) {
  const tx = {
    inboxEvent: {
      findUnique: vi
        .fn()
        .mockResolvedValue(options.seen ? { eventId: 'x' } : null),
      create: vi.fn().mockResolvedValue({}),
    },
    fraudCase: {
      findUnique: vi
        .fn()
        .mockResolvedValue(
          options.existingCase ? { caseId: 'old-case' } : null,
        ),
      create: vi.fn().mockResolvedValue({ caseId: 'case-1' }),
    },
    caseEvent: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    $transaction: vi.fn((callback: (client: typeof tx) => unknown) =>
      callback(tx),
    ),
  };
  return {
    tx,
    handler: new TrialEventHandler(prisma as unknown as PrismaService),
  };
}

describe('TrialEventHandler', () => {
  it('rejected RISK → tạo hồ sơ AUTO_REJECT P1 + CASE_CREATED + inbox', async () => {
    const { tx, handler } = createPrisma();

    const result = await handler.handle(rejectedEvent('RISK'));

    expect(result).toEqual({ status: 'PROCESSED', createdCaseId: 'case-1' });
    expect(tx.fraudCase.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        claimId: 'claim-1',
        caseType: 'AUTO_REJECT',
        severity: 'P1',
        riskLevel: 'HIGH',
        reasonsJson: ['DEVICE_ALREADY_USED_FOR_TRIAL'],
      }),
    });
    expect(tx.caseEvent.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        caseId: 'case-1',
        eventType: 'CASE_CREATED',
      }),
    });
    expect(tx.inboxEvent.create).toHaveBeenCalledWith({
      data: { eventId: 'event-1' },
    });
  });

  it('rejected sai mã điện thoại → PHONE_VERIFICATION_FAILED P2', async () => {
    const { tx, handler } = createPrisma();

    await handler.handle(rejectedEvent('PHONE_VERIFICATION_FAILED'));

    expect(tx.fraudCase.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        caseType: 'PHONE_VERIFICATION_FAILED',
        severity: 'P2',
      }),
    });
  });

  it('activated qua điện thoại → PHONE_VERIFIED P3', async () => {
    const { tx, handler } = createPrisma();

    await handler.handle(activatedEvent(true));

    expect(tx.fraudCase.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        caseType: 'PHONE_VERIFIED',
        severity: 'P3',
      }),
    });
  });

  it('activated ALLOW thẳng → không tạo hồ sơ nhưng vẫn ghi inbox', async () => {
    const { tx, handler } = createPrisma();

    const result = await handler.handle(activatedEvent(false));

    expect(result).toEqual({ status: 'PROCESSED', createdCaseId: null });
    expect(tx.fraudCase.create).not.toHaveBeenCalled();
    expect(tx.inboxEvent.create).toHaveBeenCalledWith({
      data: { eventId: 'event-2' },
    });
  });

  it('eventId đã có trong inbox → bỏ qua, không ghi gì', async () => {
    const { tx, handler } = createPrisma({ seen: true });

    const result = await handler.handle(rejectedEvent());

    expect(result).toEqual({ status: 'DUPLICATE' });
    expect(tx.fraudCase.create).not.toHaveBeenCalled();
    expect(tx.inboxEvent.create).not.toHaveBeenCalled();
  });

  it('claim đã có hồ sơ (event khác id) → không tạo hồ sơ thứ hai', async () => {
    const { tx, handler } = createPrisma({ existingCase: true });

    const result = await handler.handle(rejectedEvent());

    expect(result).toEqual({ status: 'PROCESSED', createdCaseId: null });
    expect(tx.fraudCase.create).not.toHaveBeenCalled();
    expect(tx.inboxEvent.create).toHaveBeenCalled();
  });

  it('đụng khóa chính inbox khi xử lý song song → coi như trùng', async () => {
    const { tx, handler } = createPrisma();
    tx.inboxEvent.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );

    await expect(handler.handle(rejectedEvent())).resolves.toEqual({
      status: 'DUPLICATE',
    });
  });
});
