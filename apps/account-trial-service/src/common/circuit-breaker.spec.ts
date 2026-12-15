import { CircuitBreaker, CircuitOpenError } from './circuit-breaker.js';

const infra = () => true;
const fail = () => Promise.reject(new Error('timeout'));
const ok = () => Promise.resolve('ok');

describe('CircuitBreaker', () => {
  afterEach(() => vi.useRealTimers());

  it('lỗi hạ tầng 3 lần liên tiếp thì ngắt, không gọi nữa', async () => {
    const breaker = new CircuitBreaker(3, 15_000);
    for (let i = 0; i < 3; i++) {
      await expect(breaker.call(fail, infra)).rejects.toThrow('timeout');
    }
    expect(breaker.getState()).toBe('OPEN');
    const fn = vi.fn(ok);
    await expect(breaker.call(fn, infra)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(fn).not.toHaveBeenCalled();
  });

  it('lỗi 4xx (không phải hạ tầng) không làm ngắt', async () => {
    const breaker = new CircuitBreaker(3, 15_000);
    for (let i = 0; i < 5; i++) {
      await expect(breaker.call(fail, () => false)).rejects.toThrow();
    }
    expect(breaker.getState()).toBe('CLOSED');
  });

  it('hết 15 giây: HALF_OPEN, thử 1 request thành công thì đóng lại', async () => {
    vi.useFakeTimers();
    const breaker = new CircuitBreaker(1, 15_000);
    await expect(breaker.call(fail, infra)).rejects.toThrow();
    vi.advanceTimersByTime(15_000);
    expect(breaker.getState()).toBe('HALF_OPEN');
    await expect(breaker.call(ok, infra)).resolves.toBe('ok');
    expect(breaker.getState()).toBe('CLOSED');
  });

  it('HALF_OPEN thử lỗi thì ngắt lại ngay', async () => {
    vi.useFakeTimers();
    const breaker = new CircuitBreaker(3, 15_000);
    for (let i = 0; i < 3; i++) await breaker.call(fail, infra).catch(() => {});
    vi.advanceTimersByTime(15_000);
    await expect(breaker.call(fail, infra)).rejects.toThrow();
    expect(breaker.getState()).toBe('OPEN');
  });

  it('tắt cầu dao (enabled=false) thì luôn gọi thẳng', async () => {
    const breaker = new CircuitBreaker(1, 15_000, false);
    await breaker.call(fail, infra).catch(() => {});
    const fn = vi.fn(ok);
    await breaker.call(fn, infra);
    expect(fn).toHaveBeenCalledOnce();
  });
});
