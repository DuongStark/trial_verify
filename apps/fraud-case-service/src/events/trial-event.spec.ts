import {
  activatedEvent,
  rejectedEvent,
} from '../../test/fixtures/trial-events.js';
import {
  decideCaseType,
  InvalidEventError,
  parseTrialEvent,
} from './trial-event.js';

const toBuffer = (value: unknown) => Buffer.from(JSON.stringify(value));

describe('parseTrialEvent', () => {
  it('đọc được event hợp lệ', () => {
    expect(parseTrialEvent(toBuffer(rejectedEvent()))).toEqual(rejectedEvent());
  });

  it('ném InvalidEventError khi không phải JSON', () => {
    expect(() => parseTrialEvent(Buffer.from('not json'))).toThrow(
      InvalidEventError,
    );
  });

  it('ném InvalidEventError khi eventType lạ', () => {
    const event = { ...rejectedEvent(), eventType: 'trial.unknown.v1' };
    expect(() => parseTrialEvent(toBuffer(event))).toThrow(InvalidEventError);
  });

  it('ném InvalidEventError khi thiếu claimId', () => {
    const event = rejectedEvent();
    const payload: Record<string, unknown> = { ...event.payload };
    delete payload.claimId;
    expect(() => parseTrialEvent(toBuffer({ ...event, payload }))).toThrow(
      InvalidEventError,
    );
  });

  it('ném InvalidEventError khi rejectReason sai', () => {
    const event = rejectedEvent();
    const bad = {
      ...event,
      payload: { ...event.payload, rejectReason: 'OTHER' },
    };
    expect(() => parseTrialEvent(toBuffer(bad))).toThrow(InvalidEventError);
  });

  it('ném InvalidEventError khi activated thiếu verifiedByPhone', () => {
    const event = activatedEvent(true);
    const bad = {
      ...event,
      payload: { ...event.payload, verifiedByPhone: undefined },
    };
    expect(() => parseTrialEvent(toBuffer(bad))).toThrow(InvalidEventError);
  });
});

describe('decideCaseType', () => {
  it('rejected + RISK → AUTO_REJECT', () => {
    expect(decideCaseType(rejectedEvent('RISK'))).toBe('AUTO_REJECT');
  });

  it('rejected + sai mã điện thoại → PHONE_VERIFICATION_FAILED', () => {
    expect(decideCaseType(rejectedEvent('PHONE_VERIFICATION_FAILED'))).toBe(
      'PHONE_VERIFICATION_FAILED',
    );
  });

  it('activated sau xác minh điện thoại → PHONE_VERIFIED', () => {
    expect(decideCaseType(activatedEvent(true))).toBe('PHONE_VERIFIED');
  });

  it('activated ALLOW thẳng → không tạo hồ sơ', () => {
    expect(decideCaseType(activatedEvent(false))).toBeNull();
  });
});
