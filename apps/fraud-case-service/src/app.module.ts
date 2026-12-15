import { Module } from '@nestjs/common';
import { CasesModule } from './cases/cases.module.js';
import { EventsModule } from './events/events.module.js';
import { HealthController } from './health.controller.js';
import { PrismaModule } from './prisma/prisma.module.js';

@Module({
  imports: [PrismaModule, CasesModule, EventsModule],
  controllers: [HealthController],
})
export class AppModule {}
