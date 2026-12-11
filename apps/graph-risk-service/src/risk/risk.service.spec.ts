import { RiskService } from './risk.service.js';

const INPUT = {
  claimId: 'claim-1',
  userId: 'user-1',
  campaignId: 'PREMIUM_7_DAYS',
};

describe('RiskService', () => {
  it('trả assessment ALLOW tối thiểu cho M2', () => {
    const service = new RiskService();
    const result = service.assess(INPUT);

    expect(result).toMatchObject({
      claimId: 'claim-1',
      userId: 'user-1',
      campaignId: 'PREMIUM_7_DAYS',
      level: 'LOW',
      decision: 'ALLOW',
      reasons: [],
    });
    expect(result.assessmentId).toHaveLength(64);
  });

  it('cùng claim cho cùng assessmentId', () => {
    const service = new RiskService();

    const first = service.assess(INPUT);
    const second = service.assess(INPUT);

    expect(first.assessmentId).toBe(second.assessmentId);
  });

  it('claim khác cho assessmentId khác', () => {
    const service = new RiskService();

    const first = service.assess(INPUT);
    const second = service.assess({ ...INPUT, claimId: 'claim-2' });

    expect(first.assessmentId).not.toBe(second.assessmentId);
  });
});
