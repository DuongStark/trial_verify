import type { Prisma } from '@prisma/client';

// Lớp rào 4: user chỉ thấy trạng thái + câu thông báo chung, không thấy lý do/điểm rủi ro.
export const USER_MESSAGES: Record<string, string> = {
  PENDING_RISK_CHECK: 'Yêu cầu đang được xử lý, vui lòng kiểm tra lại sau ít phút.',
  VERIFY_REQUIRED: 'Cần xác minh số điện thoại để nhận bản dùng thử.',
  ACTIVE: 'Bản dùng thử đang hoạt động.',
  EXPIRED: 'Bản dùng thử đã hết hạn.',
  REJECTED:
    'Hiện chưa thể cấp bản dùng thử. Tài khoản của bạn vẫn hoạt động bình thường.',
};

export const CLAIM_SELECT = {
  claimId: true,
  campaignId: true,
  status: true,
  requestedAt: true,
  activatedAt: true,
  expiresAt: true,
} as const;

export type ClaimRow = Prisma.TrialClaimGetPayload<{ select: typeof CLAIM_SELECT }>;

export interface ClaimView {
  claimId: string;
  campaignId: string;
  status: string;
  message: string;
  requestedAt: Date;
  activatedAt: Date | null;
  expiresAt: Date | null;
}

// EXPIRED không lưu trong DB: ACTIVE mà đã quá expires_at thì hiển thị EXPIRED.
export function toClaimView(row: ClaimRow, now = new Date()): ClaimView {
  const status =
    row.status === 'ACTIVE' && row.expiresAt && row.expiresAt <= now
      ? 'EXPIRED'
      : row.status;
  return {
    claimId: row.claimId,
    campaignId: row.campaignId,
    status,
    message: USER_MESSAGES[status] ?? '',
    requestedAt: row.requestedAt,
    activatedAt: row.activatedAt,
    expiresAt: row.expiresAt,
  };
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
