import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { computeSeverity } from '../cases/severity.js';
import { ENRICHMENT_RETRY_DELAY_MS } from '../cases/enrichment.service.js';
import { decideCaseType, type TrialEvent } from './trial-event.js';

export type HandleResult =
  | { status: 'DUPLICATE' }
  | { status: 'PROCESSED'; createdCaseId: string | null };

// Ghi event vào DB. Không biết gì về RabbitMQ để unit test dễ.
@Injectable()
export class TrialEventHandler {
  constructor(private readonly prisma: PrismaService) {}

  async handle(event: TrialEvent): Promise<HandleResult> {
    try {
      return await this.prisma.$transaction((tx) => this.handleInTx(tx, event));
    } catch (error) {
      // Hai bản sao cùng eventId xử lý song song: bản sau đụng khóa chính inbox
      // → coi như trùng, không cần giao lại.
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        return { status: 'DUPLICATE' };
      }
      throw error;
    }
  }

  // Inbox + hồ sơ + lịch sử nằm chung một transaction: hoặc ghi cả, hoặc không ghi gì.
  private async handleInTx(
    tx: Prisma.TransactionClient,
    event: TrialEvent,
  ): Promise<HandleResult> {
    const seen = await tx.inboxEvent.findUnique({
      where: { eventId: event.eventId },
    });
    if (seen) return { status: 'DUPLICATE' };

    let createdCaseId: string | null = null;
    const caseType = decideCaseType(event);
    const { payload } = event;

    if (caseType) {
      // Mỗi claim chỉ một hồ sơ (claim_id unique): event khác id nhưng cùng claim thì bỏ qua.
      const existing = await tx.fraudCase.findUnique({
        where: { claimId: payload.claimId },
        select: { caseId: true },
      });

      if (!existing) {
        const created = await tx.fraudCase.create({
          data: {
            claimId: payload.claimId,
            userId: payload.userId,
            campaignId: payload.campaignId,
            caseType,
            riskLevel: payload.riskLevel ?? null,
            reasonsJson: payload.reasons,
            severity: computeSeverity(caseType, 0),
            // Consumer sẽ enrichment ngay; hẹn worker chỉ nhặt lại nếu lần ngay bị hỏng.
            nextEnrichmentAt: new Date(Date.now() + ENRICHMENT_RETRY_DELAY_MS),
          },
        });
        await tx.caseEvent.create({
          data: {
            caseId: created.caseId,
            eventType: 'CASE_CREATED',
            payloadJson: {
              sourceEventId: event.eventId,
              sourceEventType: event.eventType,
              occurredAt: event.occurredAt,
            },
          },
        });
        createdCaseId = created.caseId;
      }
    }

    // Ghi inbox cả khi không tạo hồ sơ, để lần giao lại được nhận ra là trùng.
    await tx.inboxEvent.create({ data: { eventId: event.eventId } });

    return { status: 'PROCESSED', createdCaseId };
  }
}
