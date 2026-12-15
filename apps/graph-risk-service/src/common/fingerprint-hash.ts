import { createHmac } from 'node:crypto';

// Băm HMAC-SHA256 dấu vân tay / IP trước khi lưu vào Neo4j.
// Dùng HMAC (có khóa bí mật) thay vì SHA-256 trần: IPv4 chỉ có ~4 tỷ giá trị,
// băm trần thì kẻ có database dò ngược ra IP gốc trong vài phút.
export function hashFingerprint(value: string): string {
  const secret = process.env.FP_HMAC_SECRET;

  if (!secret) {
    throw new Error('FP_HMAC_SECRET chưa được cấu hình');
  }

  return createHmac('sha256', secret).update(value).digest('hex');
}
