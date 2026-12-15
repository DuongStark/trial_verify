import type { CaseEvent, FraudCase } from '@prisma/client';

// Đổi bản ghi DB sang JSON trả cho client (đặt tên trường rõ nghĩa hơn).
export function toCaseView(fraudCase: FraudCase) {
  return {
    caseId: fraudCase.caseId,
    claimId: fraudCase.claimId,
    userId: fraudCase.userId,
    campaignId: fraudCase.campaignId,
    caseType: fraudCase.caseType,
    riskLevel: fraudCase.riskLevel,
    reasons: fraudCase.reasonsJson as string[],
    severity: fraudCase.severity,
    relatedUserIds: fraudCase.relatedUserIds as string[],
    enrichmentStatus: fraudCase.enrichmentStatus,
    enrichmentAttempts: fraudCase.enrichmentAttempts,
    nextEnrichmentAt: fraudCase.nextEnrichmentAt,
    lastError: fraudCase.lastError,
    status: fraudCase.status,
    conclusion: fraudCase.conclusion,
    conclusionNote: fraudCase.conclusionNote,
    closedAt: fraudCase.closedAt,
    createdAt: fraudCase.createdAt,
  };
}

export type CaseView = ReturnType<typeof toCaseView>;

export function toCaseEventView(event: CaseEvent) {
  return {
    id: event.id,
    caseId: event.caseId,
    eventType: event.eventType,
    payload: event.payloadJson,
    createdAt: event.createdAt,
  };
}

export type CaseEventView = ReturnType<typeof toCaseEventView>;
