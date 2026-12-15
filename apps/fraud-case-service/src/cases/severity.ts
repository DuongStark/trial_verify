import type { CaseType, Severity } from '@prisma/client';

// Mức gốc theo loại hồ sơ (THIET_KE_CHOT mục 5.5).
const BASE_SEVERITY: Record<CaseType, Severity> = {
  AUTO_REJECT: 'P1',
  PHONE_VERIFICATION_FAILED: 'P2',
  PHONE_VERIFIED: 'P3',
};

// Có từ 2 hồ sơ liên quan trở lên thì nghi là cả một nhóm → điều tra sớm hơn.
export const RELATED_CASES_TO_ESCALATE = 2;

// Hàm thuần (không đọc DB) để unit test dễ.
export function computeSeverity(
  caseType: CaseType,
  relatedCaseCount: number,
): Severity {
  const base = BASE_SEVERITY[caseType];

  if (relatedCaseCount < RELATED_CASES_TO_ESCALATE) {
    return base;
  }

  // Tăng một mức, tối đa P1.
  if (base === 'P3') return 'P2';
  return 'P1';
}
