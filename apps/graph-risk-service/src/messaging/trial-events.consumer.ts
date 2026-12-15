import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { connect } from 'amqplib';
import type { Channel, ChannelModel, ConsumeMessage } from 'amqplib';
import { Neo4jService } from '../neo4j/neo4j.service.js';
import {
  parseTrialActivated,
  type TrialActivatedEvent,
} from './trial-activated.event.js';

// Tên và tham số topology phải giống hệt S1/S3, nếu khác RabbitMQ
// báo PRECONDITION_FAILED khi assert.
export const EXCHANGE = 'fraud.events';
export const DLX = 'fraud.dlx';
export const DLQ = 'fraud.dlq';
export const QUEUE = 'risk.trial-events';
export const ROUTING_KEY = 'trial.activated.v1';

const PREFETCH = 5;
const RECONNECT_DELAY_MS = 5000;

@Injectable()
export class TrialEventsConsumer implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrialEventsConsumer.name);
  private connection?: ChannelModel;
  private reconnectTimer?: NodeJS.Timeout;
  private stopping = false;

  constructor(private readonly neo4j: Neo4jService) {}

  onModuleInit(): void {
    // Không await: RabbitMQ chưa lên cũng không được chặn service khởi động.
    // /health và API chấm điểm vẫn chạy, consumer tự kết nối lại sau.
    void this.start();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    clearTimeout(this.reconnectTimer);
    await this.connection?.close().catch(() => undefined);
  }

  private async start(): Promise<void> {
    const url = process.env.RABBITMQ_URL ?? 'amqp://localhost:5672';
    try {
      const connection = await connect(url);
      this.connection = connection;
      // Rớt kết nối → hẹn kết nối lại. 'error' luôn đi kèm 'close'.
      connection.on('error', (error: Error) =>
        this.logger.warn(`RabbitMQ lỗi: ${error.message}`),
      );
      connection.on('close', () => this.scheduleReconnect());

      const channel = await connection.createChannel();
      // Channel có thể đóng riêng (ví dụ ack sai). Khi đó đóng luôn
      // connection để đi vào nhánh kết nối lại. Phải có listener 'error',
      // nếu không Node coi là lỗi chưa xử lý và làm sập process.
      channel.on('error', (error: Error) =>
        this.logger.warn(`Channel RabbitMQ lỗi: ${error.message}`),
      );
      channel.on('close', () => {
        void connection.close().catch(() => undefined);
      });
      await this.setupTopology(channel);
      await channel.consume(QUEUE, (msg) => {
        if (msg) void this.handleMessage(channel, msg);
      });
      this.logger.log(`Đang nghe queue ${QUEUE}`);
    } catch (error) {
      this.logger.warn(
        `Chưa kết nối được RabbitMQ: ${(error as Error).message}`,
      );
      await this.connection?.close().catch(() => undefined);
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.stopping || this.reconnectTimer) return;
    this.connection = undefined;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      void this.start();
    }, RECONNECT_DELAY_MS);
  }

  private async setupTopology(channel: Channel): Promise<void> {
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    await channel.assertExchange(DLX, 'fanout', { durable: true });
    await channel.assertQueue(DLQ, { durable: true });
    await channel.bindQueue(DLQ, DLX, '');
    // Message bị nack không requeue sẽ tự chuyển sang fraud.dlx → fraud.dlq.
    await channel.assertQueue(QUEUE, {
      durable: true,
      arguments: { 'x-dead-letter-exchange': DLX },
    });
    await channel.bindQueue(QUEUE, EXCHANGE, ROUTING_KEY);
    // Mỗi lần chỉ giữ tối đa 5 message chưa ack.
    await channel.prefetch(PREFETCH);
  }

  async handleMessage(channel: Channel, msg: ConsumeMessage): Promise<void> {
    const event = parseTrialActivated(msg.content);
    if (!event) {
      this.logger.warn('Message trial sai định dạng → DLQ');
      channel.nack(msg, false, false);
      return;
    }

    try {
      await this.recordTrial(event);
      // Chỉ ack sau khi Neo4j đã commit: S2 sập giữa chừng thì message
      // vẫn còn trong queue, không mất.
      channel.ack(msg);
    } catch (error) {
      // Lỗi tạm (Neo4j chập chờn): giao lại một lần.
      // Lần hai vẫn lỗi thì vào DLQ, tránh vòng lặp vô hạn.
      const requeue = !msg.fields.redelivered;
      this.logger.error(
        `Xử lý event ${event.eventId} lỗi (${requeue ? 'giao lại' : '→ DLQ'}): ${(error as Error).message}`,
      );
      channel.nack(msg, false, requeue);
    }
  }

  // Ghi "user này đã nhận trial campaign X". Trả false nếu event đã xử lý rồi.
  async recordTrial(event: TrialActivatedEvent): Promise<boolean> {
    const { claimId, userId, campaignId, activatedAt } = event.payload;

    return this.neo4j.write(async (tx) => {
      // RabbitMQ có thể giao một event nhiều lần. ProcessedEvent ghi trong
      // cùng transaction nên event trùng bị bỏ qua.
      const seen = await tx.run(
        'MATCH (p:ProcessedEvent {eventId: $eventId}) RETURN p LIMIT 1',
        { eventId: event.eventId },
      );
      if (seen.records.length > 0) {
        return false;
      }

      await tx.run(
        `MERGE (u:User {userId: $userId})
         ON CREATE SET u.createdAt = datetime()
         MERGE (t:Trial {claimId: $claimId})
         SET t.campaignId = $campaignId, t.at = datetime($activatedAt)
         MERGE (u)-[:GOT_TRIAL]->(t)
         CREATE (:ProcessedEvent {eventId: $eventId, processedAt: datetime()})`,
        { userId, claimId, campaignId, activatedAt, eventId: event.eventId },
      );
      return true;
    });
  }
}
