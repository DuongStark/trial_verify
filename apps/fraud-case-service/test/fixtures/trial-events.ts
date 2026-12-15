import type { TrialEvent } from '../../src/events/trial-event.js';

// Event mẫu dùng chung cho các unit test.
export function rejectedEvent(
  rejectReason: 'RISK' | 'PHONE_VERIFICATION_FAILED' = 'RISK',
): TrialEvent {
  return {
    eventId: 'event-1',
    eventType: 'trial.rejected.v1',
    occurredAt: '2026-12-12T10:00:00Z',
    payload: {
      claimId: 'claim-1',
      userId: 'user-1',
      campaignId: 'PREMIUM_7_DAYS',
      decision: 'REJECT',
      riskLevel: 'HIGH',
      reasons: ['DEVICE_ALREADY_USED_FOR_TRIAL'],
      rejectReason,
    },
  };
}

export function activatedEvent(verifiedByPhone: boolean): TrialEvent {
  return {
    eventId: 'event-2',
    eventType: 'trial.activated.v1',
    occurredAt: '2026-12-12T10:00:00Z',
    payload: {
      claimId: 'claim-2',
      userId: 'user-2',
      campaignId: 'PREMIUM_7_DAYS',
      decision: verifiedByPhone ? 'VERIFY' : 'ALLOW',
      riskLevel: verifiedByPhone ? 'MEDIUM' : 'LOW',
      reasons: [],
      verifiedByPhone,
    },
  };
}
