import { Module } from '@nestjs/common';
import { OutboxPublisher } from './outbox-publisher.service.js';

@Module({
  providers: [OutboxPublisher],
})
export class OutboxModule {}
