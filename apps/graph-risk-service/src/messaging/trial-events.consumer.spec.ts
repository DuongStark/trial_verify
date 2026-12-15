import type { Channel, ConsumeMessage } from 'amqplib';
import type { Neo4jService } from '../neo4j/neo4j.service.js';
import { TrialEventsConsumer } from './trial-events.consumer.js';

const EVENT = {
  eventId: 'evt-1',
  eventType: 'trial.activated.v1',
  occurredAt: '2026-12-12T10:00:00.000Z',
  payload: {
    claimId: 'claim-1',
    userId: 'user-1',
    campaignId: 'PREMIUM_7_DAYS',
    decision: 'ALLOW',
    riskLevel: 'LOW',
    reasons: [],
    verifiedByPhone: false,
    activatedAt: '2026-12-12T10:00:00.000Z',
    expiresAt: '2026-12-19T10:00:00.000Z',
  },
};

function message(content: string, redelivered = false): ConsumeMessage {
  return {
    content: Buffer.from(content),
    fields: { redelivered },
  } as unknown as ConsumeMessage;
}

// tx.run giả: câu đầu tiên (kiểm tra ProcessedEvent) trả 1 dòng nếu `seen`.
function createConsumer(seen: boolean) {
  const tx = {
    run: vi
      .fn()
      .mockResolvedValueOnce({ records: seen ? [{}] : [] })
      .mockResolvedValue({ records: [] }),
  };
  const neo4j = {
    write: vi.fn((work: (t: typeof tx) => Promise<unknown>) => work(tx)),
  };
  const channel = { ack: vi.fn(), nack: vi.fn() };
  const consumer = new TrialEventsConsumer(neo4j as unknown as Neo4jService);
  return {
    consumer,
    neo4j,
    tx,
    channel: channel as unknown as Channel & typeof channel,
  };
}

describe('TrialEventsConsumer', () => {
  it('event mới → ghi Trial rồi ack', async () => {
    const { consumer, tx, channel } = createConsumer(false);
    const msg = message(JSON.stringify(EVENT));

    await consumer.handleMessage(channel, msg);

    expect(tx.run).toHaveBeenCalledTimes(2);
    expect(tx.run.mock.calls[1][0]).toContain('GOT_TRIAL');
    expect(tx.run.mock.calls[1][1]).toMatchObject({
      eventId: 'evt-1',
      userId: 'user-1',
      claimId: 'claim-1',
    });
    expect(channel.ack).toHaveBeenCalledWith(msg);
  });

  it('event trùng → bỏ qua (không ghi) nhưng vẫn ack', async () => {
    const { consumer, tx, channel } = createConsumer(true);
    const msg = message(JSON.stringify(EVENT));

    await consumer.handleMessage(channel, msg);

    expect(tx.run).toHaveBeenCalledTimes(1);
    expect(channel.ack).toHaveBeenCalledWith(msg);
  });

  it.each([
    ['không phải JSON', 'not-json{'],
    [
      'thiếu userId',
      JSON.stringify({
        ...EVENT,
        payload: { ...EVENT.payload, userId: undefined },
      }),
    ],
    [
      'sai eventType',
      JSON.stringify({ ...EVENT, eventType: 'trial.rejected.v1' }),
    ],
  ])('message hỏng (%s) → nack không requeue (DLQ)', async (_, content) => {
    const { consumer, neo4j, channel } = createConsumer(false);
    const msg = message(content);

    await consumer.handleMessage(channel, msg);

    expect(neo4j.write).not.toHaveBeenCalled();
    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('lỗi lần đầu → nack requeue để giao lại', async () => {
    const { consumer, neo4j, channel } = createConsumer(false);
    neo4j.write.mockRejectedValue(new Error('neo4j down'));
    const msg = message(JSON.stringify(EVENT), false);

    await consumer.handleMessage(channel, msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, true);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('lỗi lần hai (redelivered) → nack không requeue (DLQ)', async () => {
    const { consumer, neo4j, channel } = createConsumer(false);
    neo4j.write.mockRejectedValue(new Error('neo4j down'));
    const msg = message(JSON.stringify(EVENT), true);

    await consumer.handleMessage(channel, msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });
});
