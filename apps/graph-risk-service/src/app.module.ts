import { Module } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { RiskModule } from './risk/risk.module.js';

@Module({
  imports: [RiskModule],
  controllers: [HealthController],
})
export class AppModule {}
