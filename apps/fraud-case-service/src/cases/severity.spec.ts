import { computeSeverity } from './severity.js';

describe('computeSeverity', () => {
  it('trả mức gốc theo loại hồ sơ khi ít hồ sơ liên quan', () => {
    expect(computeSeverity('AUTO_REJECT', 0)).toBe('P1');
    expect(computeSeverity('PHONE_VERIFICATION_FAILED', 1)).toBe('P2');
    expect(computeSeverity('PHONE_VERIFIED', 1)).toBe('P3');
  });

  it('tăng một mức khi có từ 2 hồ sơ liên quan', () => {
    expect(computeSeverity('PHONE_VERIFIED', 2)).toBe('P2');
    expect(computeSeverity('PHONE_VERIFICATION_FAILED', 5)).toBe('P1');
  });

  it('không vượt quá P1', () => {
    expect(computeSeverity('AUTO_REJECT', 10)).toBe('P1');
  });
});
