import { createHash, randomInt } from 'node:crypto';

// Dùng chung cho xác minh email và (bước B2) số điện thoại.
export const CODE_TTL_MS = 10 * 60 * 1000; // mã sống 10 phút
export const CODE_MAX_ATTEMPTS = 5; // sai 5 lần thì mã bỏ đi, phải xin mã mới
export const RESEND_COOLDOWN_MS = 60 * 1000; // xin lại mã sau ít nhất 60 giây

// randomInt dùng bộ sinh số ngẫu nhiên an toàn, không đoán trước được như Math.random.
export function generateCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

// Chỉ lưu bản băm. Đọc được database cũng không thấy mã gốc.
export function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex');
}
