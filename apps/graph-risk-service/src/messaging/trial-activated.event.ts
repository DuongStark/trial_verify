// Event S1 phát khi một trial được cấp (ALLOW, hoặc VERIFY rồi xác minh SĐT xong).
export interface TrialActivatedEvent {
  eventId: string;
  eventType: 'trial.activated.v1';
  occurredAt: string;
  payload: {
    claimId: string;
    userId: string;
    campaignId: string;
    activatedAt: string;
  };
}

const isText = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0;

// Trả null nếu message sai định dạng. Message như vậy gửi lại bao nhiêu lần
// cũng vẫn sai, nên consumer đưa thẳng vào DLQ.
export function parseTrialActivated(
  content: Buffer,
): TrialActivatedEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(content.toString('utf8'));
  } catch {
    return null;
  }

  if (typeof data !== 'object' || data === null) return null;
  const event = data as Record<string, unknown>;
  const payload = event.payload as Record<string, unknown> | undefined;

  if (
    !isText(event.eventId) ||
    event.eventType !== 'trial.activated.v1' ||
    typeof payload !== 'object' ||
    payload === null ||
    !isText(payload.claimId) ||
    !isText(payload.userId) ||
    !isText(payload.campaignId) ||
    !isText(payload.activatedAt) ||
    Number.isNaN(Date.parse(payload.activatedAt))
  ) {
    return null;
  }

  return data as TrialActivatedEvent;
}
