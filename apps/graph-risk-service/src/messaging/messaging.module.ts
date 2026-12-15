import { Module } from '@nestjs/common';
import { TrialEventsConsumer } from './trial-events.consumer.js';

@Module({
  providers: [TrialEventsConsumer],
})
export class MessagingModule {}
