import { decide, type RiskFacts } from './risk-rules.js';

// Một claim "sạch": có thiết bị, có IP, không trùng gì.
const CLEAN: RiskFacts = {
  hasDevice: true,
  deviceOtherAccounts: 0,
  deviceOtherTrialAccounts: 0,
  hasIp: true,
  ipIsPublic: false,
  ipOtherTrialAccounts: 0,
  ipRecentClaimAccounts: 0,
};

describe('decide (luật mục 4.2)', () => {
  it('không khớp luật nào → ALLOW / LOW', () => {
    expect(decide(CLEAN)).toEqual({
      decision: 'ALLOW',
      level: 'LOW',
      reasons: [],
    });
  });

  it('luật 1: thiết bị đã có người khác nhận trial → REJECT', () => {
    const result = decide({
      ...CLEAN,
      deviceOtherAccounts: 1,
      deviceOtherTrialAccounts: 1,
    });

    expect(result.decision).toBe('REJECT');
    expect(result.level).toBe('HIGH');
    expect(result.reasons).toContain('DEVICE_ALREADY_USED_FOR_TRIAL');
  });

  it('luật 2: thiết bị gắn ≥ 3 tài khoản khác → REJECT', () => {
    const result = decide({ ...CLEAN, deviceOtherAccounts: 3 });

    expect(result).toEqual({
      decision: 'REJECT',
      level: 'HIGH',
      reasons: ['DEVICE_MANY_ACCOUNTS'],
    });
  });

  it('luật 3: không có visitorId → VERIFY', () => {
    expect(decide({ ...CLEAN, hasDevice: false })).toEqual({
      decision: 'VERIFY',
      level: 'MEDIUM',
      reasons: ['DEVICE_MISSING'],
    });
  });

  it.each([1, 2])('luật 4: thiết bị gắn %i tài khoản khác → VERIFY', (n) => {
    expect(decide({ ...CLEAN, deviceOtherAccounts: n })).toEqual({
      decision: 'VERIFY',
      level: 'MEDIUM',
      reasons: ['DEVICE_SHARED'],
    });
  });

  it('luật 5: IP thường có người khác nhận trial → VERIFY', () => {
    expect(decide({ ...CLEAN, ipOtherTrialAccounts: 1 }).reasons).toEqual([
      'IP_RECENT_TRIAL',
    ]);
  });

  it('luật 5 bỏ qua mạng công cộng', () => {
    const result = decide({
      ...CLEAN,
      ipIsPublic: true,
      ipOtherTrialAccounts: 50,
    });

    expect(result.decision).toBe('ALLOW');
  });

  it('luật 6: ≥ 3 tài khoản khác claim trong 10 phút → VERIFY, kể cả mạng công cộng', () => {
    const result = decide({
      ...CLEAN,
      ipIsPublic: true,
      ipRecentClaimAccounts: 3,
    });

    expect(result).toEqual({
      decision: 'VERIFY',
      level: 'MEDIUM',
      reasons: ['CLAIM_BURST'],
    });
  });

  it('luật 6 chưa đủ ngưỡng (2) → ALLOW', () => {
    expect(decide({ ...CLEAN, ipRecentClaimAccounts: 2 }).decision).toBe(
      'ALLOW',
    );
  });

  it('IP một mình không bao giờ REJECT', () => {
    const result = decide({
      ...CLEAN,
      ipOtherTrialAccounts: 100,
      ipRecentClaimAccounts: 100,
    });

    expect(result.decision).toBe('VERIFY');
    expect(result.reasons).toEqual(['IP_RECENT_TRIAL', 'CLAIM_BURST']);
  });

  it('ghi tất cả lý do khớp và lấy mức nặng nhất', () => {
    const result = decide({
      ...CLEAN,
      deviceOtherAccounts: 4,
      deviceOtherTrialAccounts: 2,
      ipOtherTrialAccounts: 1,
      ipRecentClaimAccounts: 5,
    });

    expect(result.decision).toBe('REJECT');
    expect(result.level).toBe('HIGH');
    expect(result.reasons).toEqual([
      'DEVICE_ALREADY_USED_FOR_TRIAL',
      'DEVICE_MANY_ACCOUNTS',
      'IP_RECENT_TRIAL',
      'CLAIM_BURST',
    ]);
  });

  it('không có IP thì bỏ qua luật 5 và 6', () => {
    const result = decide({
      ...CLEAN,
      hasDevice: false,
      hasIp: false,
      ipOtherTrialAccounts: 9,
      ipRecentClaimAccounts: 9,
    });

    expect(result.reasons).toEqual(['DEVICE_MISSING']);
  });
});
