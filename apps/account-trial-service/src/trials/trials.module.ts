import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { MailModule } from '../mail/mail.module.js';
import { ClaimRetryWorker } from './claim-retry.worker.js';
import { PhoneVerificationService } from './phone-verification.service.js';
import { RiskClient } from './risk-client.service.js';
import { TrialsController } from './trials.controller.js';
import { TrialsService } from './trials.service.js';

@Module({
  imports: [AuthModule, MailModule],
  controllers: [TrialsController],
  providers: [TrialsService, RiskClient, PhoneVerificationService, ClaimRetryWorker],
})
export class TrialsModule {}
