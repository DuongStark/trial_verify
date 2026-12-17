import { describe, expect, it } from 'vitest';
import { translateReason, REASON_LABELS, CASE_TYPE_LABELS, CLAIM_STATUS_LABELS } from './reasons';
import { formatDateTime, formatPercent, formatShortId, calcRemainingDays } from './format';

describe('reasons and formatting utilities', () => {
  it('translates all 6 documented risk reason codes into Vietnamese', () => {
    expect(translateReason('DEVICE_ALREADY_USED_FOR_TRIAL')).toBe(
      'Thiết bị đã có tài khoản khác nhận trial',
    );
    expect(translateReason('DEVICE_MANY_ACCOUNTS')).toBe(
      'Thiết bị gắn với từ 3 tài khoản khác',
    );
    expect(translateReason('DEVICE_MISSING')).toBe('Không có dấu vân tay thiết bị');
    expect(translateReason('DEVICE_SHARED')).toBe('Thiết bị dùng chung với 1–2 tài khoản khác');
    expect(translateReason('IP_RECENT_TRIAL')).toBe('Mạng này vừa có tài khoản khác nhận trial');
    expect(translateReason('CLAIM_BURST')).toBe(
      'Nhiều tài khoản xin trial dồn dập từ cùng mạng',
    );
    expect(Object.keys(REASON_LABELS)).toHaveLength(6);
  });

  it('falls back to raw reason code when unknown', () => {
    expect(translateReason('FUTURE_SIGNAL_CODE')).toBe('FUTURE_SIGNAL_CODE');
  });

  it('provides Vietnamese labels for case types and claim statuses', () => {
    expect(CASE_TYPE_LABELS.AUTO_REJECT).toBeTruthy();
    expect(CASE_TYPE_LABELS.PHONE_VERIFICATION_FAILED).toBeTruthy();
    expect(CASE_TYPE_LABELS.PHONE_VERIFIED).toBeTruthy();
    expect(CLAIM_STATUS_LABELS.PENDING_RISK_CHECK).toBeTruthy();
    expect(CLAIM_STATUS_LABELS.VERIFY_REQUIRED).toBeTruthy();
    expect(CLAIM_STATUS_LABELS.ACTIVE).toBeTruthy();
    expect(CLAIM_STATUS_LABELS.EXPIRED).toBeTruthy();
    expect(CLAIM_STATUS_LABELS.REJECTED).toBeTruthy();
  });

  it('formats short UUID, percentages, timestamps, and remaining days safely', () => {
    expect(formatShortId('6f1c2c1e-0000-4000-8000-000000000001')).toBe('6f1c2c1e');
    expect(formatShortId('short')).toBe('short');
    expect(formatPercent(0.5)).toBe('50.0%');
    expect(formatPercent(0)).toBe('0.0%');
    expect(formatPercent(Number.NaN)).toBe('0.0%');
    expect(formatDateTime(null)).toBe('—');
    expect(formatDateTime(undefined)).toBe('—');
    expect(formatDateTime('2026-12-17T10:30:00.000Z')).not.toBe('—');
    const future = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    expect(calcRemainingDays(future)).toBeGreaterThanOrEqual(3);
    expect(calcRemainingDays(null)).toBe(0);
  });
});
