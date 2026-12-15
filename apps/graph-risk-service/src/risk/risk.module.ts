import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { RiskAdminController } from './risk-admin.controller.js';
import { RiskController } from './risk.controller.js';
import { RiskRepository } from './risk.repository.js';
import { RiskService } from './risk.service.js';

@Module({
  imports: [AuthModule],
  controllers: [RiskController, RiskAdminController],
  providers: [RiskService, RiskRepository],
})
export class RiskModule {}
