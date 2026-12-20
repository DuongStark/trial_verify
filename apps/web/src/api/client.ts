import { demoIpOverride } from '../demo/demoMode';
import type { ApiErrorDetail, ApiErrorPayload } from '../types/api';

export const TOKEN_STORAGE_KEY = 'veritrial_access_token';

export class ApiError extends Error {
  status: number;
  code: string;
  details: ApiErrorDetail[];

  constructor(status: number, code: string, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export interface ApiRequestOptions extends RequestInit {
  skipAuthRedirect?: boolean;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { skipAuthRedirect = false, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders);

  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const token = getStoredToken();
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  // Chế độ demo: gateway chỉ đọc header này khi chạy với GATEWAY_IP_MODE=demo.
  const demoIp = demoIpOverride();
  if (demoIp) {
    headers.set('X-Demo-IP', demoIp);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...rest,
      headers,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Không thể kết nối đến máy chủ. Vui lòng kiểm tra mạng và thử lại.',
    );
  }

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }

  if (!response.ok) {
    const payload = (parsed && typeof parsed === 'object' ? parsed : {}) as Partial<ApiErrorPayload>;
    const code = typeof payload.code === 'string' ? payload.code : `HTTP_${response.status}`;
    const message =
      typeof payload.message === 'string' && payload.message.trim().length > 0
        ? payload.message
        : `Yêu cầu thất bại (mã ${response.status})`;
    const details = Array.isArray(payload.details) ? payload.details : [];

    if (response.status === 401 && !skipAuthRedirect) {
      setStoredToken(null);
      unauthorizedHandler?.();
    }

    throw new ApiError(response.status, code, message, details);
  }

  return parsed as T;
}

export function extractFieldErrors(error: unknown): Record<string, string> {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_ERROR') {
    return {};
  }
  const map: Record<string, string> = {};
  for (const item of error.details) {
    if (item && typeof item.field === 'string' && Array.isArray(item.errors) && item.errors[0]) {
      map[item.field] = item.errors[0];
    }
  }
  return map;
}
