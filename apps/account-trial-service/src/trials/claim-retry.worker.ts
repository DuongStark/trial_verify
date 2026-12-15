import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { RiskClient } from './risk-client.service.js';
import { TrialsService } from './trials.service.js';

const INTERVAL_MS = 10_000;
const BATCH_SIZE = 20;

// Retry worker (THIET_KE_CHOT mục 3.5): claim kẹt PENDING vì S2 lỗi sẽ được chấm lại
// khi S2 sống lại, không cần user bấm lại.
@Injectable()
export class ClaimRetryWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ClaimRetryWorker.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly riskClient: RiskClient,
    private readonly trials: TrialsService,
  ) {}

  onModuleInit(): void {
    // Tắt được để đo so sánh trong FAULT-01.
    if (process.env.RETRY_WORKER_ENABLED === 'false') return;
    this.timer = setInterval(() => void this.runOnce(), INTERVAL_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  async runOnce(): Promise<number> {
    // Lượt trước chưa xong thì bỏ qua, tránh hai lượt chấm cùng một claim.
    if (this.running) return 0;
    // Cầu dao đang ngắt: S2 chắc chắn chưa sống, gọi cũng vô ích.
    if (this.riskClient.breaker.getState() === 'OPEN') return 0;
    this.running = true;
    try {
      const due = await this.prisma.trialClaim.findMany({
        where: { status: 'PENDING_RISK_CHECK', nextRetryAt: { lte: new Date() } },
        orderBy: { nextRetryAt: 'asc' },
        take: BATCH_SIZE,
        select: { claimId: true },
      });
      for (const { claimId } of due) {
        await this.trials.assessClaim(claimId);
      }
      if (due.length > 0) this.logger.log(`Đã thử chấm lại ${due.length} claim`);
      return due.length;
    } catch (error) {
      this.logger.warn(`Retry worker lỗi: ${error instanceof Error ? error.message : String(error)}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
