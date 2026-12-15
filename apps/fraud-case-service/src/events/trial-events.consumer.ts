import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import amqp from 'amqplib';
import type { Channel, ChannelModel, ConsumeMessage } from 'amqplib';
import { EnrichmentService } from '../cases/enrichment.service.js';
import { InvalidEventError, parseTrialEvent } from './trial-event.js';
import { TrialEventHandler } from './trial-event.handler.js';

// Topology phải khai báo giống hệt ở S1/S2; khác tham số là RabbitMQ báo lỗi.
export const EXCHANGE = 'fraud.events';
export const DEAD_LETTER_EXCHANGE = 'fraud.dlx';
export const DEAD_LETTER_QUEUE = 'fraud.dlq';
export const QUEUE = 'case.trial-events';
// '#' khớp nhiều từ: routing key là eventType, ví dụ 'trial.rejected.v1' (3 từ).
// 'trial.*' chỉ khớp đúng 2 từ nên sẽ KHÔNG nhận được event nào.
export const ROUTING_PATTERN = 'trial.#';
const PREFETCH = 5;
const RECONNECT_DELAY_MS = 5_000;

// Chỉ cần ack/nack nên tách kiểu nhỏ này ra cho unit test dễ giả lập.
export type AckChannel = Pick<Channel, 'ack' | 'nack'>;

@Injectable()
export class TrialEventsConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrialEventsConsumer.name);
  private connection?: ChannelModel;
  private reconnectTimer?: NodeJS.Timeout;
  private stopping = false;

  constructor(
    private readonly handler: TrialEventHandler,
    private readonly enrichment: EnrichmentService,
  ) {}

  onModuleInit(): void {
    // Không await: RabbitMQ chưa sẵn sàng cũng không chặn service khởi động (/health vẫn OK).
    void this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.reconnectTimer);
    await this.connection?.close().catch(() => undefined);
  }

  private async connect(): Promise<void> {
    const url = process.env.RABBITMQ_URL ?? 'amqp://app:app_pass@rabbitmq:5672';

    try {
      const connection = await amqp.connect(url);
      this.connection = connection;
      // Rớt kết nối giữa chừng → hẹn kết nối lại.
      connection.on('error', (error) =>
        this.logger.warn(`RabbitMQ lỗi: ${error.message}`),
      );
      connection.on('close', () => this.scheduleReconnect());

      const channel = await connection.createChannel();
      await this.assertTopology(channel);
      // Mỗi lần chỉ nhận tối đa 5 message chưa ack, tránh ôm quá nhiều khi DB chậm.
      await channel.prefetch(PREFETCH);
      await channel.consume(
        QUEUE,
        (msg) => {
          if (!msg) return; // Queue bị xóa/consumer bị hủy.
          this.handleDelivery(channel, msg).catch((error: unknown) =>
            this.logger.error(`Không ack/nack được message: ${String(error)}`),
          );
        },
        { noAck: false },
      );
      this.logger.log(`Đang nghe queue ${QUEUE}`);
    } catch (error) {
      this.logger.warn(`Chưa kết nối được RabbitMQ: ${String(error)}`);
      await this.connection?.close().catch(() => undefined);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopping || this.reconnectTimer) return;
    this.connection = undefined;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.connect();
    }, RECONNECT_DELAY_MS);
  }

  private async assertTopology(channel: Channel): Promise<void> {
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    await channel.assertExchange(DEAD_LETTER_EXCHANGE, 'fanout', {
      durable: true,
    });
    await channel.assertQueue(DEAD_LETTER_QUEUE, { durable: true });
    await channel.bindQueue(DEAD_LETTER_QUEUE, DEAD_LETTER_EXCHANGE, '');
    await channel.assertQueue(QUEUE, {
      durable: true,
      arguments: { 'x-dead-letter-exchange': DEAD_LETTER_EXCHANGE },
    });
    await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_PATTERN);
  }

  // Quyết định ack/nack cho một message. public để unit test.
  async handleDelivery(
    channel: AckChannel,
    msg: ConsumeMessage,
  ): Promise<void> {
    let event;
    try {
      event = parseTrialEvent(msg.content);
    } catch (error) {
      if (error instanceof InvalidEventError) {
        // Sai định dạng: requeue=false → RabbitMQ chuyển sang fraud.dlx → fraud.dlq.
        this.logger.warn(`Message hỏng → DLQ: ${error.message}`);
        channel.nack(msg, false, false);
        return;
      }
      throw error;
    }

    let createdCaseId: string | null = null;
    try {
      const result = await this.handler.handle(event);
      createdCaseId =
        result.status === 'PROCESSED' ? result.createdCaseId : null;
    } catch (error) {
      // Lỗi tạm (DB chập chờn): giao lại một lần; lần hai vẫn lỗi → DLQ.
      const requeue = !msg.fields.redelivered;
      this.logger.error(
        `Xử lý event ${event.eventId} lỗi (${requeue ? 'giao lại' : 'đưa vào DLQ'}): ${String(error)}`,
      );
      channel.nack(msg, false, requeue);
      return;
    }

    // Transaction đã commit → mới ack. Ack xong mà sập thì event không mất.
    channel.ack(msg);

    if (createdCaseId) {
      // Không await: S2 chậm không được làm chậm việc nhận event.
      void this.enrichment.enrichNow(createdCaseId);
    }
  }
}
