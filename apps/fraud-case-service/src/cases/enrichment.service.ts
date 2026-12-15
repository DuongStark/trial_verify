import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { GraphClient } from './graph-client.service.js';
import { computeSeverity } from './severity.js';

// Thiết kế (mục 5.4): S2 lỗi thì hẹn 30 giây sau thử lại.
export const ENRICHMENT_RETRY_DELAY_MS = 30_000;
const WORKER_INTERVAL_MS = 10_000;
const WORKER_BATCH_SIZE = 20;

// Bổ sung "tài khoản liên quan" cho hồ sơ bằng cách hỏi S2.
// Hồ sơ luôn được tạo trước; enrichment lỗi chỉ làm hồ sơ ở trạng thái PENDING.
@Injectable()
export class EnrichmentService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EnrichmentService.name);
  private timer?: NodeJS.Timeout;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly graphClient: GraphClient,
  ) {}

  onModuleInit(): void {
    this.timer = setInterval(
      () => void this.runPendingBatch(),
      WORKER_INTERVAL_MS,
    );
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  // Gọi ngay sau khi tạo hồ sơ. Không ném lỗi: người gọi (consumer) đã ack xong.
  async enrichNow(caseId: string): Promise<void> {
    try {
      await this.enrichCase(caseId);
    } catch (error) {
      this.logger.error(`Enrichment hồ sơ ${caseId} lỗi: ${String(error)}`);
    }
  }

  // Worker: xử lý các hồ sơ PENDING đã tới hạn thử lại.
  async runPendingBatch(): Promise<void> {
    // Lượt trước chưa xong thì bỏ qua, tránh hai lượt chồng lên nhau.
    if (this.running) return;
    this.running = true;

    try {
      const cases = await this.prisma.fraudCase.findMany({
        where: {
          enrichmentStatus: 'PENDING',
          OR: [
            { nextEnrichmentAt: null },
            { nextEnrichmentAt: { lte: new Date() } },
          ],
        },
        orderBy: { createdAt: 'asc' },
        take: WORKER_BATCH_SIZE,
        select: { caseId: true },
      });

      for (const { caseId } of cases) {
        await this.enrichNow(caseId);
      }
    } catch (error) {
      this.logger.error(`Worker enrichment lỗi: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }

  async enrichCase(caseId: string): Promise<void> {
    const fraudCase = await this.prisma.fraudCase.findUnique({
      where: { caseId },
    });

    if (!fraudCase || fraudCase.enrichmentStatus === 'DONE') return;

    let neighborIds: string[];
    try {
      const neighbors = await this.graphClient.getNeighbors(fraudCase.userId);
      neighborIds = neighbors.map((neighbor) => neighbor.userId);
    } catch (error) {
      // Giữ PENDING, ghi lỗi và hẹn lần sau. Hồ sơ không bị mất.
      await this.prisma.fraudCase.update({
        where: { caseId },
        data: {
          enrichmentAttempts: { increment: 1 },
          lastError: error instanceof Error ? error.message : String(error),
          nextEnrichmentAt: new Date(Date.now() + ENRICHMENT_RETRY_DELAY_MS),
        },
      });
      this.logger.warn(`Chưa lấy được tài khoản liên quan cho hồ sơ ${caseId}`);
      return;
    }

    // Bỏ trùng và bỏ chính user của hồ sơ.
    const relatedUserIds = [...new Set(neighborIds)].filter(
      (userId) => userId !== fraudCase.userId,
    );
    const relatedCaseCount = await this.prisma.fraudCase.count({
      where: { userId: { in: relatedUserIds }, caseId: { not: caseId } },
    });
    const severity = computeSeverity(fraudCase.caseType, relatedCaseCount);

    await this.prisma.$transaction(async (tx) => {
      // where PENDING: nếu worker và lời gọi ngay cùng chạy, chỉ một bên ghi.
      const updated = await tx.fraudCase.updateMany({
        where: { caseId, enrichmentStatus: 'PENDING' },
        data: {
          relatedUserIds,
          severity,
          enrichmentStatus: 'DONE',
          lastError: null,
          nextEnrichmentAt: null,
        },
      });

      if (updated.count === 1) {
        await tx.caseEvent.create({
          data: {
            caseId,
            eventType: 'CASE_ENRICHED',
            payloadJson: { relatedUserIds, relatedCaseCount, severity },
          },
        });
      }
    });
  }
}
