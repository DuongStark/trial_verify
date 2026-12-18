import { Injectable } from '@nestjs/common';
import { CircuitBreaker } from '../common/circuit-breaker.js';

export interface RiskAssessmentInput {
  claimId: string;
  userId: string;
  campaignId: string;
  visitorId: string | null;
  ip: string | null;
}

export interface RiskAssessmentResponse {
  assessmentId: string;
  claimId: string;
  level: string;
  decision: string;
  reasons: string[];
  evaluatedAt: string;
}

// S2 trả 4xx: lỗi code/cấu hình phía S1, không phải S2 sập → không tính vào cầu dao,
// claim được hẹn thử lại thưa (REJECTED_RETRY_DELAY_MS).
export class RiskRequestRejectedError extends Error {
  constructor(readonly status: number) {
    super(`S2 từ chối request (HTTP ${status})`);
  }
}

// Lỗi hạ tầng = timeout, mất kết nối, 5xx. Chỉ loại này mới tính vào cầu dao.
export function isInfraError(error: unknown): boolean {
  return !(error instanceof RiskRequestRejectedError);
}

@Injectable()
export class RiskClient {
  readonly breaker = new CircuitBreaker(
    3,
    15_000,
    process.env.CIRCUIT_BREAKER_ENABLED !== 'false',
  );

  assess(input: RiskAssessmentInput): Promise<RiskAssessmentResponse> {
    return this.breaker.call(() => this.post(input), isInfraError);
  }

  private async post(input: RiskAssessmentInput): Promise<RiskAssessmentResponse> {
    const baseUrl = process.env.RISK_SERVICE_URL ?? 'http://graph-risk:3002';
    const token = process.env.INTERNAL_SERVICE_TOKEN;
    const timeoutMs = Number(process.env.RISK_HTTP_TIMEOUT_MS ?? 2000);
    if (!token) {
      throw new Error('INTERNAL_SERVICE_TOKEN chưa được cấu hình');
    }
    const response = await fetch(`${baseUrl}/internal/risk/assessments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Token': token,
      },
      body: JSON.stringify(input),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status >= 400 && response.status < 500) {
      throw new RiskRequestRejectedError(response.status);
    }
    if (!response.ok) {
      throw new Error(`S2 trả HTTP ${response.status}`);
    }
    return (await response.json()) as RiskAssessmentResponse;
  }
}
