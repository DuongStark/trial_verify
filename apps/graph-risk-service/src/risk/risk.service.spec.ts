import { ConflictException, NotFoundException } from '@nestjs/common';
import type { RiskRepository, StoredAssessment } from './risk.repository.js';
import { RiskService } from './risk.service.js';

const INPUT = {
  claimId: 'claim-1',
  userId: 'user-1',
  campaignId: 'PREMIUM_7_DAYS',
  visitorId: 'visitor-abc',
  ip: '203.0.113.7',
};

const STORED: StoredAssessment = {
  assessmentId: 'a-1',
  claimId: 'claim-1',
  userId: 'user-1',
  campaignId: 'PREMIUM_7_DAYS',
  level: 'LOW',
  decision: 'ALLOW',
  reasons: [],
  evaluatedAt: '2026-12-12T10:00:00.000Z',
};

function createService() {
  const repository = {
    findAssessment: vi.fn(),
    evaluateAndSave: vi.fn(),
  };
  const service = new RiskService(repository as unknown as RiskRepository);
  return { service, repository };
}

describe('RiskService', () => {
  const original = process.env.FP_HMAC_SECRET;
  beforeAll(() => {
    process.env.FP_HMAC_SECRET = 'test-secret';
  });
  afterAll(() => {
    process.env.FP_HMAC_SECRET = original;
  });

  it('claim mới: chấm và lưu, chỉ gửi bản băm của visitorId và IP', async () => {
    const { service, repository } = createService();
    repository.findAssessment.mockResolvedValue(null);
    repository.evaluateAndSave.mockResolvedValue(STORED);

    await expect(service.assess(INPUT)).resolves.toEqual(STORED);

    const saved = repository.evaluateAndSave.mock.calls[0][0];
    expect(saved.deviceKey).toMatch(/^[0-9a-f]{64}$/);
    expect(saved.ipKey).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(saved)).not.toContain('visitor-abc');
    expect(JSON.stringify(saved)).not.toContain('203.0.113.7');
  });

  it('không có visitorId / ip → key là null', async () => {
    const { service, repository } = createService();
    repository.findAssessment.mockResolvedValue(null);
    repository.evaluateAndSave.mockResolvedValue(STORED);

    await service.assess({ ...INPUT, visitorId: null, ip: '' });

    expect(repository.evaluateAndSave).toHaveBeenCalledWith(
      expect.objectContaining({ deviceKey: null, ipKey: null }),
    );
  });

  it('gửi lại cùng claim → trả kết quả cũ, không chấm lại', async () => {
    const { service, repository } = createService();
    repository.findAssessment.mockResolvedValue(STORED);

    await expect(service.assess(INPUT)).resolves.toEqual(STORED);
    expect(repository.evaluateAndSave).not.toHaveBeenCalled();
  });

  it.each([
    ['user khác', { userId: 'user-2' }],
    ['campaign khác', { campaignId: 'OTHER' }],
  ])('cùng claimId nhưng %s → 409 ASSESSMENT_CONFLICT', async (_, change) => {
    const { service, repository } = createService();
    repository.findAssessment.mockResolvedValue(STORED);

    const error = await service
      .assess({ ...INPUT, ...change })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ConflictException);
    expect((error as ConflictException).getResponse()).toMatchObject({
      code: 'ASSESSMENT_CONFLICT',
    });
  });

  it('hai request cùng claim chạy song song: vấp khóa duy nhất → đọc lại kết quả cũ', async () => {
    const { service, repository } = createService();
    repository.findAssessment
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(STORED);
    repository.evaluateAndSave.mockRejectedValue(
      Object.assign(new Error('exists'), {
        code: 'Neo.ClientError.Schema.ConstraintValidationFailed',
      }),
    );

    await expect(service.assess(INPUT)).resolves.toEqual(STORED);
  });

  it('lỗi khác của Neo4j thì ném tiếp', async () => {
    const { service, repository } = createService();
    repository.findAssessment.mockResolvedValue(null);
    repository.evaluateAndSave.mockRejectedValue(new Error('neo4j down'));

    await expect(service.assess(INPUT)).rejects.toThrow('neo4j down');
  });

  it('getAssessment không thấy → 404 ASSESSMENT_NOT_FOUND', async () => {
    const { service, repository } = createService();
    repository.findAssessment.mockResolvedValue(null);

    await expect(service.getAssessment('x')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
