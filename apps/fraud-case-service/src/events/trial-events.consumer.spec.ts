import type { ConsumeMessage } from 'amqplib';
import { rejectedEvent } from '../../test/fixtures/trial-events.js';
import type { EnrichmentService } from '../cases/enrichment.service.js';
import type { TrialEventHandler } from './trial-event.handler.js';
import { TrialEventsConsumer } from './trial-events.consumer.js';

function message(content: unknown, redelivered = false): ConsumeMessage {
  const body = typeof content === 'string' ? content : JSON.stringify(content);
  return {
    content: Buffer.from(body),
    fields: { redelivered },
    properties: {},
  } as unknown as ConsumeMessage;
}

function setup(handle: ReturnType<typeof vi.fn>) {
  const channel = { ack: vi.fn(), nack: vi.fn() };
  const enrichment = { enrichNow: vi.fn().mockResolvedValue(undefined) };
  const consumer = new TrialEventsConsumer(
    { handle } as unknown as TrialEventHandler,
    enrichment as unknown as EnrichmentService,
  );
  return { channel, enrichment, consumer };
}

describe('TrialEventsConsumer.handleDelivery', () => {
  it('xử lý xong → ack rồi mới kích hoạt enrichment', async () => {
    const handle = vi
      .fn()
      .mockResolvedValue({ status: 'PROCESSED', createdCaseId: 'case-1' });
    const { channel, enrichment, consumer } = setup(handle);
    const msg = message(rejectedEvent());

    await consumer.handleDelivery(channel, msg);

    expect(channel.ack).toHaveBeenCalledWith(msg);
    expect(channel.nack).not.toHaveBeenCalled();
    expect(enrichment.enrichNow).toHaveBeenCalledWith('case-1');
  });

  it('event trùng → vẫn ack, không enrichment', async () => {
    const handle = vi.fn().mockResolvedValue({ status: 'DUPLICATE' });
    const { channel, enrichment, consumer } = setup(handle);

    await consumer.handleDelivery(channel, message(rejectedEvent()));

    expect(channel.ack).toHaveBeenCalled();
    expect(enrichment.enrichNow).not.toHaveBeenCalled();
  });

  it('message hỏng → nack không requeue (vào DLQ), không gọi handler', async () => {
    const handle = vi.fn();
    const { channel, consumer } = setup(handle);
    const msg = message('{oops');

    await consumer.handleDelivery(channel, msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
    expect(handle).not.toHaveBeenCalled();
  });

  it('eventType lạ → nack không requeue', async () => {
    const { channel, consumer } = setup(vi.fn());
    const msg = message({ ...rejectedEvent(), eventType: 'trial.weird.v1' });

    await consumer.handleDelivery(channel, msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });

  it('lỗi lần đầu → nack requeue để giao lại', async () => {
    const { channel, consumer } = setup(
      vi.fn().mockRejectedValue(new Error('DB down')),
    );
    const msg = message(rejectedEvent(), false);

    await consumer.handleDelivery(channel, msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, true);
    expect(channel.ack).not.toHaveBeenCalled();
  });

  it('lỗi lần hai (redelivered) → nack không requeue (vào DLQ)', async () => {
    const { channel, consumer } = setup(
      vi.fn().mockRejectedValue(new Error('DB down')),
    );
    const msg = message(rejectedEvent(), true);

    await consumer.handleDelivery(channel, msg);

    expect(channel.nack).toHaveBeenCalledWith(msg, false, false);
  });
});
