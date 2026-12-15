import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { connect } from 'amqplib';
import type { ChannelModel, ConfirmChannel } from 'amqplib';
import { PrismaService } from '../prisma/prisma.service.js';
import { PUBLISHED_EVENT_TYPES } from '../trials/trial-events.js';

export const EXCHANGE = 'fraud.events';
const INTERVAL_MS = 2_000;
const BATCH_SIZE = 50;
const CONFIRM_TIMEOUT_MS = 2_000;

// Outbox publisher (THIET_KE_CHOT mục 3.6).
// Claim và event được ghi cùng một transaction vào bảng s1_outbox; ở đây đọc ra và gửi RabbitMQ.
// RabbitMQ sập thì event vẫn nằm trong outbox, lượt sau gửi lại → không mất event.
@Injectable()
export class OutboxPublisher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxPublisher.name);
  private timer?: NodeJS.Timeout;
  private running = false;
  private connection?: ChannelModel;
  private channel?: ConfirmChannel;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.runOnce(), INTERVAL_MS);
  }

  async onModuleDestroy(): Promise<void> {
    clearInterval(this.timer);
    await this.connection?.close().catch(() => undefined);
  }

  async runOnce(): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    let sent = 0;
    try {
      const events = await this.prisma.outboxEvent.findMany({
        where: { status: 'NEW', eventType: { in: PUBLISHED_EVENT_TYPES } },
        orderBy: { createdAt: 'asc' },
        take: BATCH_SIZE,
      });
      for (const event of events) {
        try {
          await this.publish(event.eventType, {
            eventId: event.eventId,
            eventType: event.eventType,
            occurredAt: event.createdAt.toISOString(),
            payload: event.payloadJson,
          });
        } catch (error) {
          // Giữ NEW để lượt sau gửi lại; dừng lượt này để giữ thứ tự gửi.
          await this.prisma.outboxEvent.update({
            where: { eventId: event.eventId },
            data: {
              retryCount: { increment: 1 },
              lastError: error instanceof Error ? error.message : String(error),
            },
          });
          await this.resetConnection();
          break;
        }
        // RabbitMQ đã xác nhận mới đánh dấu SENT. Nếu sập đúng giữa hai bước,
        // event sẽ bị gửi lại lần nữa (at-least-once) → bên nhận chống trùng bằng inbox.
        await this.prisma.outboxEvent.update({
          where: { eventId: event.eventId },
          data: { status: 'SENT', sentAt: new Date(), lastError: null },
        });
        sent++;
      }
    } catch (error) {
      this.logger.warn(`Outbox publisher lỗi: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
    return sent;
  }

  private async publish(routingKey: string, message: unknown): Promise<void> {
    const channel = await this.getChannel();
    const body = Buffer.from(JSON.stringify(message));
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('RabbitMQ không xác nhận trong 2 giây')),
        CONFIRM_TIMEOUT_MS,
      );
      // persistent: RabbitMQ khởi động lại vẫn còn message.
      // Callback chỉ chạy khi broker xác nhận (publisher confirm).
      channel.publish(
        EXCHANGE,
        routingKey,
        body,
        {
          persistent: true,
          contentType: 'application/json',
          messageId: (message as { eventId: string }).eventId,
        },
        (error) => {
          clearTimeout(timer);
          if (error) reject(error instanceof Error ? error : new Error(String(error)));
          else resolve();
        },
      );
    });
  }

  private async getChannel(): Promise<ConfirmChannel> {
    if (this.channel) return this.channel;
    const url = process.env.RABBITMQ_URL ?? 'amqp://app:app_pass@rabbitmq:5672';
    this.connection = await connect(url, { timeout: CONFIRM_TIMEOUT_MS });
    // Mất kết nối thì bỏ channel cũ, lượt sau tự kết nối lại.
    this.connection.on('error', () => undefined);
    this.connection.on('close', () => {
      this.connection = undefined;
      this.channel = undefined;
    });
    const channel = await this.connection.createConfirmChannel();
    channel.on('error', () => undefined);
    channel.on('close', () => {
      this.channel = undefined;
    });
    // S1 chỉ khai báo exchange; queue do bên nhận (S2, S3) tự khai báo.
    await channel.assertExchange(EXCHANGE, 'topic', { durable: true });
    this.channel = channel;
    this.logger.log('Đã kết nối RabbitMQ');
    return channel;
  }

  private async resetConnection(): Promise<void> {
    const connection = this.connection;
    this.connection = undefined;
    this.channel = undefined;
    await connection?.close().catch(() => undefined);
  }
}
