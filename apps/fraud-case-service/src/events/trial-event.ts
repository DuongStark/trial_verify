import type { CaseType } from '@prisma/client';

// Format event S1 phát qua RabbitMQ (THIET_KE_CHOT mục 6).
export interface TrialEventPayload {
  claimId: string;
  userId: string;
  campaignId: string;
  decision?: string;
  riskLevel?: string;
  reasons: string[];
  rejectReason?: 'RISK' | 'PHONE_VERIFICATION_FAILED';
  verifiedByPhone?: boolean;
}

export interface TrialEvent {
  eventId: string;
  eventType: 'trial.rejected.v1' | 'trial.activated.v1';
  occurredAt: string;
  payload: TrialEventPayload;
}

// Message sai định dạng: gửi lại bao nhiêu lần cũng sai → đưa thẳng vào DLQ.
export class InvalidEventError extends Error {}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

// Kiểm tra từng trường bắt buộc; thiếu hoặc sai kiểu là ném InvalidEventError.
export function parseTrialEvent(content: Buffer): TrialEvent {
  let raw: unknown;
  try {
    raw = JSON.parse(content.toString('utf8'));
  } catch {
    throw new InvalidEventError('Message không phải JSON');
  }

  const event = raw as Partial<TrialEvent> | null;
  if (!event || typeof event !== 'object') {
    throw new InvalidEventError('Message không phải object');
  }
  if (!isNonEmptyString(event.eventId) || !isNonEmptyString(event.occurredAt)) {
    throw new InvalidEventError('Thiếu eventId hoặc occurredAt');
  }
  if (
    event.eventType !== 'trial.rejected.v1' &&
    event.eventType !== 'trial.activated.v1'
  ) {
    throw new InvalidEventError(`eventType lạ: ${String(event.eventType)}`);
  }

  const payload = event.payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    !isNonEmptyString(payload.claimId) ||
    !isNonEmptyString(payload.userId) ||
    !isNonEmptyString(payload.campaignId) ||
    !Array.isArray(payload.reasons) ||
    !payload.reasons.every((reason) => typeof reason === 'string')
  ) {
    throw new InvalidEventError(
      'Payload thiếu claimId/userId/campaignId/reasons',
    );
  }
  if (
    payload.riskLevel !== undefined &&
    payload.riskLevel !== null &&
    typeof payload.riskLevel !== 'string'
  ) {
    throw new InvalidEventError('riskLevel phải là chuỗi');
  }

  if (
    event.eventType === 'trial.rejected.v1' &&
    payload.rejectReason !== 'RISK' &&
    payload.rejectReason !== 'PHONE_VERIFICATION_FAILED'
  ) {
    throw new InvalidEventError(
      'rejectReason phải là RISK hoặc PHONE_VERIFICATION_FAILED',
    );
  }
  if (
    event.eventType === 'trial.activated.v1' &&
    typeof payload.verifiedByPhone !== 'boolean'
  ) {
    throw new InvalidEventError('verifiedByPhone phải là boolean');
  }

  return event as TrialEvent;
}

// Quy tắc mục 5.1. Trả null = không cần tạo hồ sơ (ALLOW thẳng).
export function decideCaseType(event: TrialEvent): CaseType | null {
  if (event.eventType === 'trial.rejected.v1') {
    return event.payload.rejectReason === 'RISK'
      ? 'AUTO_REJECT'
      : 'PHONE_VERIFICATION_FAILED';
  }
  return event.payload.verifiedByPhone ? 'PHONE_VERIFIED' : null;
}
