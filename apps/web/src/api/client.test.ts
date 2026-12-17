import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  TOKEN_STORAGE_KEY,
  apiRequest,
  extractFieldErrors,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from './client';

describe('apiClient', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    localStorage.clear();
    setUnauthorizedHandler(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('attaches Bearer token from localStorage and returns parsed JSON', async () => {
    setStoredToken('jwt-token-123');
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ userId: 'u1', email: 'a@example.com' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    globalThis.fetch = fetchMock;

    const result = await apiRequest<{ userId: string }>('/api/users/me');

    expect(result.userId).toBe('u1');
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer jwt-token-123');
  });

  it('throws normalized ApiError with field details on 400 VALIDATION_ERROR', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          code: 'VALIDATION_ERROR',
          message: 'Dữ liệu không hợp lệ',
          details: [
            { field: 'email', errors: ['Email không hợp lệ'] },
            { field: 'password', errors: ['Mật khẩu phải từ 8 ký tự'] },
          ],
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    let caught: unknown;
    try {
      await apiRequest('/api/auth/register', { method: 'POST', body: '{}' });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiError);
    const apiErr = caught as ApiError;
    expect(apiErr.status).toBe(400);
    expect(apiErr.code).toBe('VALIDATION_ERROR');
    expect(extractFieldErrors(apiErr)).toEqual({
      email: 'Email không hợp lệ',
      password: 'Mật khẩu phải từ 8 ký tự',
    });
  });

  it('clears stored token and triggers unauthorizedHandler on 401 for protected endpoints', async () => {
    setStoredToken('expired-jwt');
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ code: 'AUTH_TOKEN_INVALID', message: 'Token hết hạn' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(apiRequest('/api/users/me')).rejects.toMatchObject({
      status: 401,
      code: 'AUTH_TOKEN_INVALID',
    });

    expect(getStoredToken()).toBeNull();
    expect(localStorage.getItem(TOKEN_STORAGE_KEY)).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('does NOT trigger unauthorizedHandler on 401 when skipAuthRedirect is true (login)', async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ code: 'INVALID_CREDENTIALS', message: 'Sai email hoặc mật khẩu' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    await expect(
      apiRequest('/api/auth/login', {
        method: 'POST',
        body: '{}',
        skipAuthRedirect: true,
      }),
    ).rejects.toMatchObject({
      status: 401,
      code: 'INVALID_CREDENTIALS',
    });

    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('wraps network failures as ApiError with status 0 and NETWORK_ERROR code', async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(apiRequest('/api/trials/campaigns')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
