import { Module } from '@nestjs/common';
import { CasesModule } from '../cases/cases.module.js';
import { TrialEventHandler } from './trial-event.handler.js';
import { TrialEventsConsumer } from './trial-events.consumer.js';

@Module({
  imports: [CasesModule],
  providers: [TrialEventHandler, TrialEventsConsumer],
})
export class EventsModule {}
