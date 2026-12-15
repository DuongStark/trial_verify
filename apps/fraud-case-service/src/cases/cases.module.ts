import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CasesController } from './cases.controller.js';
import { CasesService } from './cases.service.js';
import { DashboardController } from './dashboard.controller.js';
import { EnrichmentService } from './enrichment.service.js';
import { GraphClient } from './graph-client.service.js';

@Module({
  imports: [AuthModule],
  controllers: [CasesController, DashboardController],
  providers: [CasesService, EnrichmentService, GraphClient],
  // Consumer RabbitMQ cần gọi enrichment ngay sau khi tạo hồ sơ.
  exports: [EnrichmentService],
})
export class CasesModule {}
