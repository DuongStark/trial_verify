// Bộ luật mục 4.2 của THIET_KE_CHOT.md.
// Đây là hàm thuần: chỉ nhận số liệu đã đếm sẵn, không gọi Neo4j.
// Nhờ vậy unit test luật không cần database.

export type Decision = 'ALLOW' | 'VERIFY' | 'REJECT';
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

// Số liệu đếm từ đồ thị (30 ngày gần nhất), đã loại chính user đang claim.
export interface RiskFacts {
  hasDevice: boolean; // claim có gửi visitorId không
  deviceOtherAccounts: number; // số tài khoản khác dùng thiết bị này
  deviceOtherTrialAccounts: number; // trong đó, bao nhiêu người đã nhận trial campaign này
  hasIp: boolean;
  ipIsPublic: boolean; // IP có từ 10 tài khoản trở lên (mạng công cộng)
  ipOtherTrialAccounts: number; // tài khoản khác cùng IP đã nhận trial campaign này
  ipRecentClaimAccounts: number; // tài khoản khác cùng IP gửi claim trong 10 phút qua
}

export interface RiskVerdict {
  decision: Decision;
  level: RiskLevel;
  reasons: string[];
}

export const PUBLIC_NETWORK_MIN_ACCOUNTS = 10;
export const DEVICE_MANY_ACCOUNTS_MIN = 3;
export const CLAIM_BURST_MIN_ACCOUNTS = 3;

const LEVEL_OF: Record<Decision, RiskLevel> = {
  ALLOW: 'LOW',
  VERIFY: 'MEDIUM',
  REJECT: 'HIGH',
};

export function decide(facts: RiskFacts): RiskVerdict {
  const rejects: string[] = [];
  const verifies: string[] = [];

  // Nhóm D — thiết bị. Chỉ nhóm này được phép dẫn tới REJECT.
  if (facts.hasDevice) {
    if (facts.deviceOtherTrialAccounts > 0) {
      rejects.push('DEVICE_ALREADY_USED_FOR_TRIAL'); // luật 1
    }
    if (facts.deviceOtherAccounts >= DEVICE_MANY_ACCOUNTS_MIN) {
      rejects.push('DEVICE_MANY_ACCOUNTS'); // luật 2
    } else if (facts.deviceOtherAccounts > 0) {
      verifies.push('DEVICE_SHARED'); // luật 4
    }
  } else {
    verifies.push('DEVICE_MISSING'); // luật 3
  }

  // Nhóm N, V — IP. IP một mình không bao giờ REJECT,
  // vì cả trăm người có thể dùng chung wifi trường.
  if (facts.hasIp) {
    if (!facts.ipIsPublic && facts.ipOtherTrialAccounts > 0) {
      verifies.push('IP_RECENT_TRIAL'); // luật 5
    }
    if (facts.ipRecentClaimAccounts >= CLAIM_BURST_MIN_ACCOUNTS) {
      verifies.push('CLAIM_BURST'); // luật 6, tính cả mạng công cộng
    }
  }

  // Ghi tất cả lý do khớp, quyết định lấy mức nặng nhất.
  const decision: Decision =
    rejects.length > 0 ? 'REJECT' : verifies.length > 0 ? 'VERIFY' : 'ALLOW';

  return {
    decision,
    level: LEVEL_OF[decision],
    reasons: [...rejects, ...verifies],
  };
}
