import type {
  CaseConclusion,
  CaseEventType,
  CaseType,
  ClaimStatus,
  RiskDecision,
  RiskLevel,
} from '../types/api';

export const REASON_LABELS: Record<string, string> = {
  DEVICE_ALREADY_USED_FOR_TRIAL: 'Thiết bị đã có tài khoản khác nhận trial',
  DEVICE_MANY_ACCOUNTS: 'Thiết bị gắn với từ 3 tài khoản khác',
  DEVICE_MISSING: 'Không có dấu vân tay thiết bị',
  DEVICE_SHARED: 'Thiết bị dùng chung với 1–2 tài khoản khác',
  IP_RECENT_TRIAL: 'Mạng này vừa có tài khoản khác nhận trial',
  CLAIM_BURST: 'Nhiều tài khoản xin trial dồn dập từ cùng mạng',
};

export function translateReason(code: string): string {
  return REASON_LABELS[code] ?? code;
}

export const CASE_TYPE_LABELS: Record<CaseType, string> = {
  AUTO_REJECT: 'Tự động từ chối',
  PHONE_VERIFICATION_FAILED: 'Xác minh SĐT thất bại',
  PHONE_VERIFIED: 'Đã xác minh SĐT',
};

export const CLAIM_STATUS_LABELS: Record<ClaimStatus, string> = {
  PENDING_RISK_CHECK: 'Đang kiểm tra',
  VERIFY_REQUIRED: 'Cần xác minh SĐT',
  ACTIVE: 'Đang hoạt động',
  EXPIRED: 'Đã hết hạn',
  REJECTED: 'Không khả dụng',
};

export const RISK_LEVEL_LABELS: Record<RiskLevel, string> = {
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
};

export const RISK_DECISION_LABELS: Record<RiskDecision, string> = {
  ALLOW: 'Cho phép',
  VERIFY: 'Cần xác minh SĐT',
  REJECT: 'Từ chối',
};

export const CASE_EVENT_LABELS: Record<CaseEventType, string> = {
  CASE_CREATED: 'Tạo hồ sơ',
  CASE_ENRICHED: 'Bổ sung tài khoản liên quan',
  CASE_CLOSED: 'Đóng hồ sơ',
};

export const CONCLUSION_LABELS: Record<CaseConclusion, string> = {
  CONFIRMED_FRAUD: 'Xác nhận gian lận',
  FALSE_POSITIVE: 'Từ chối oan',
};
