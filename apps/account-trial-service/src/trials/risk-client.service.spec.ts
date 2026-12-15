import {
  RiskClient,
  RiskAssessmentResponse,
  RiskRequestRejectedError,
} from './risk-client.service.js';

const ASSESSMENT: RiskAssessmentResponse = {
  assessmentId: 'assessment-1',
  claimId: 'claim-1',
  level: 'LOW',
  decision: 'ALLOW',
  reasons: [],
  evaluatedAt: '2026-01-01T00:00:01.000Z',
};

const INPUT = {
  claimId: 'claim-1',
  userId: 'user-1',
  campaignId: 'PREMIUM_7_DAYS',
  visitorId: 'visitor-1',
  ip: '10.0.0.1',
};

describe('RiskClient', () => {
  const originalToken = process.env.INTERNAL_SERVICE_TOKEN;
  const originalUrl = process.env.RISK_SERVICE_URL;

  beforeEach(() => {
    process.env.INTERNAL_SERVICE_TOKEN = 'internal-secret';
    process.env.RISK_SERVICE_URL = 'http://risk-test:3002';
  });

  afterEach(() => {
    process.env.INTERNAL_SERVICE_TOKEN = originalToken;
    process.env.RISK_SERVICE_URL = originalUrl;
    vi.unstubAllGlobals();
  });

  it('gửi đúng URL, token và body tới S2', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ASSESSMENT,
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await new RiskClient().assess(INPUT);

    expect(result).toEqual(ASSESSMENT);
    expect(fetchMock).toHaveBeenCalledWith(
      'http://risk-test:3002/internal/risk/assessments',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Internal-Token': 'internal-secret',
        },
        body: JSON.stringify(INPUT),
      }),
    );
  });

  it('ném lỗi khi S2 trả status không phải 2xx', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 503 }),
    );

    await expect(new RiskClient().assess(INPUT)).rejects.toThrow('HTTP 503');
  });

  it('S2 trả 4xx: ném RiskRequestRejectedError và không làm ngắt cầu dao', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 409 }),
    );
    const client = new RiskClient();
    for (let i = 0; i < 4; i++) {
      await expect(client.assess(INPUT)).rejects.toBeInstanceOf(
        RiskRequestRejectedError,
      );
    }
    expect(client.breaker.getState()).toBe('CLOSED');
  });

  it('S2 lỗi 5xx 3 lần: cầu dao ngắt, lần sau không gọi fetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 503 });
    vi.stubGlobal('fetch', fetchMock);
    const client = new RiskClient();
    for (let i = 0; i < 3; i++) {
      await expect(client.assess(INPUT)).rejects.toThrow('HTTP 503');
    }
    await expect(client.assess(INPUT)).rejects.toThrow('OPEN');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('ném lỗi khi thiếu internal token', async () => {
    delete process.env.INTERNAL_SERVICE_TOKEN;

    await expect(new RiskClient().assess(INPUT)).rejects.toThrow(
      'INTERNAL_SERVICE_TOKEN',
    );
  });
});
