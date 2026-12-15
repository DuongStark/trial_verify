// Cầu dao cho lời gọi S1 → S2 (THIET_KE_CHOT mục 3.4).
// Giống cầu dao điện: lỗi liên tiếp nhiều lần thì "ngắt", không gọi nữa một lúc,
// để user không phải chờ timeout 2 giây cho mỗi request khi S2 đang treo.
export type CircuitState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export class CircuitOpenError extends Error {
  constructor() {
    super('Cầu dao S2 đang ngắt (OPEN), không gọi S2');
  }
}

export class CircuitBreaker {
  private state: CircuitState = 'CLOSED';
  private failures = 0;
  private openedAt = 0;
  private trialInFlight = false;

  constructor(
    private readonly failureThreshold = 3,
    private readonly openMs = 15_000,
    private readonly enabled = true,
  ) {}

  getState(): CircuitState {
    // Hết thời gian ngắt thì chuyển sang thử lại một request.
    if (this.state === 'OPEN' && Date.now() - this.openedAt >= this.openMs) {
      this.state = 'HALF_OPEN';
    }
    return this.state;
  }

  // isInfraError: chỉ lỗi hạ tầng (timeout, mạng, 5xx) mới tính. 4xx là lỗi dữ liệu.
  async call<T>(fn: () => Promise<T>, isInfraError: (error: unknown) => boolean): Promise<T> {
    if (!this.enabled) return fn();
    const state = this.getState();
    if (state === 'OPEN' || (state === 'HALF_OPEN' && this.trialInFlight)) {
      throw new CircuitOpenError();
    }
    this.trialInFlight = state === 'HALF_OPEN';
    try {
      const result = await fn();
      this.state = 'CLOSED';
      this.failures = 0;
      return result;
    } catch (error) {
      if (isInfraError(error)) this.recordFailure();
      throw error;
    } finally {
      this.trialInFlight = false;
    }
  }

  private recordFailure(): void {
    this.failures++;
    if (this.state === 'HALF_OPEN' || this.failures >= this.failureThreshold) {
      this.state = 'OPEN';
      this.openedAt = Date.now();
    }
  }
}
