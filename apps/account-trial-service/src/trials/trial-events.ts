import type { Prisma } from '@prisma/client';

// Event kết quả cuối của một claim (THIET_KE_CHOT mục 6).
// Mỗi claim phát đúng MỘT event: activated hoặc rejected.
export const TRIAL_ACTIVATED = 'trial.activated.v1';
export const TRIAL_REJECTED = 'trial.rejected.v1';
export const PUBLISHED_EVENT_TYPES = [TRIAL_ACTIVATED, TRIAL_REJECTED];

export interface ClaimResult {
  claimId: string;
  userId: string;
  campaignId: string;
  decision: string | null;
  riskLevel: string | null;
  reasons: string[];
}

export function activatedEvent(
  claim: ClaimResult,
  activatedAt: Date,
  expiresAt: Date,
  verifiedByPhone: boolean,
): Prisma.OutboxEventCreateInput {
  return {
    aggregateId: claim.claimId,
    eventType: TRIAL_ACTIVATED,
    payloadJson: {
      ...claim,
      verifiedByPhone,
      activatedAt: activatedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
    },
  };
}

export function rejectedEvent(
  claim: ClaimResult,
  rejectReason: 'RISK' | 'PHONE_VERIFICATION_FAILED',
): Prisma.OutboxEventCreateInput {
  return {
    aggregateId: claim.claimId,
    eventType: TRIAL_REJECTED,
    payloadJson: { ...claim, rejectReason },
  };
}

export function trialPeriod(durationDays: number, from = new Date()) {
  return {
    activatedAt: from,
    expiresAt: new Date(from.getTime() + durationDays * 24 * 60 * 60 * 1000),
  };
}

export function asReasons(value: Prisma.JsonValue): string[] {
  return Array.isArray(value) ? value.map(String) : [];
}
