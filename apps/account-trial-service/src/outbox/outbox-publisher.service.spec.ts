import { PrismaService } from '../prisma/prisma.service.js';
import { OutboxPublisher } from './outbox-publisher.service.js';

const EVENT = {
  eventId: 'e1',
  eventType: 'trial.rejected.v1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  payloadJson: { claimId: 'c1' },
};

function setup() {
  const prisma = {
    outboxEvent: {
      findMany: vi.fn().mockResolvedValue([EVENT, { ...EVENT, eventId: 'e2' }]),
      update: vi.fn().mockResolvedValue({}),
    },
  };
  const publisher = new OutboxPublisher(prisma as unknown as PrismaService);
  const publish = vi.fn().mockResolvedValue(undefined);
  Object.assign(publisher, { publish, resetConnection: vi.fn() });
  return { prisma, publisher, publish };
}

describe('OutboxPublisher', () => {
  it('RabbitMQ xác nhận xong mới đánh dấu SENT', async () => {
    const { prisma, publisher, publish } = setup();
    await expect(publisher.runOnce()).resolves.toBe(2);
    expect(publish).toHaveBeenCalledWith('trial.rejected.v1', {
      eventId: 'e1',
      eventType: 'trial.rejected.v1',
      occurredAt: '2026-01-01T00:00:00.000Z',
      payload: { claimId: 'c1' },
    });
    expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
      where: { eventId: 'e1' },
      data: expect.objectContaining({ status: 'SENT' }),
    });
  });

  it('gửi lỗi: giữ NEW, tăng retry_count, dừng lượt để giữ thứ tự', async () => {
    const { prisma, publisher, publish } = setup();
    publish.mockRejectedValueOnce(new Error('RabbitMQ sập'));
    await expect(publisher.runOnce()).resolves.toBe(0);
    expect(publish).toHaveBeenCalledOnce();
    expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
      where: { eventId: 'e1' },
      data: { retryCount: { increment: 1 }, lastError: 'RabbitMQ sập' },
    });
  });
});
