export interface ApiErrorDetail {
  field?: string;
  errors?: string[];
  remainingAttempts?: number;
  [key: string]: unknown;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: ApiErrorDetail[];
}

export type UserRole = 'USER' | 'ADMIN';

export interface UserProfile {
  userId: string;
  email: string;
  role: UserRole;
  status: string;
  emailVerified: boolean;
  createdAt: string;
}

export interface RegisterResponse {
  userId: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface LoginResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

export interface Campaign {
  campaignId: string;
  name: string;
  durationDays: number;
  active: boolean;
}

export type ClaimStatus =
  | 'PENDING_RISK_CHECK'
  | 'VERIFY_REQUIRED'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'REJECTED';

export interface TrialClaim {
  claimId: string;
  campaignId: string;
  status: ClaimStatus;
  message: string;
  requestedAt: string;
  activatedAt: string | null;
  expiresAt: string | null;
}

export interface PhoneCodeResponse {
  claimId: string;
  phoneNumber: string;
  expiresInSeconds: number;
  resendAfterSeconds: number;
}

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type RiskDecision = 'ALLOW' | 'VERIFY' | 'REJECT';

export interface RiskAssessment {
  assessmentId: string;
  claimId: string;
  userId: string;
  campaignId: string;
  level: RiskLevel;
  decision: RiskDecision;
  reasons: string[];
  evaluatedAt: string;
}

export type CaseType =
  | 'AUTO_REJECT'
  | 'PHONE_VERIFICATION_FAILED'
  | 'PHONE_VERIFIED';

export type CaseSeverity = 'P1' | 'P2' | 'P3';
export type EnrichmentStatus = 'PENDING' | 'DONE';
export type CaseStatus = 'OPEN' | 'CLOSED';
export type CaseConclusion = 'CONFIRMED_FRAUD' | 'FALSE_POSITIVE';

export interface FraudCase {
  caseId: string;
  claimId: string;
  userId: string;
  campaignId: string;
  caseType: CaseType;
  riskLevel: RiskLevel | null;
  reasons: string[];
  severity: CaseSeverity;
  relatedUserIds: string[];
  enrichmentStatus: EnrichmentStatus;
  enrichmentAttempts?: number;
  nextEnrichmentAt?: string | null;
  lastError?: string | null;
  status: CaseStatus;
  conclusion: CaseConclusion | null;
  conclusionNote: string | null;
  closedAt: string | null;
  createdAt: string;
}

export interface CaseListResponse {
  items: FraudCase[];
  total: number;
  limit: number;
  offset: number;
}

export type CaseEventType = 'CASE_CREATED' | 'CASE_ENRICHED' | 'CASE_CLOSED';

export interface CaseEvent {
  id: string;
  caseId: string;
  eventType: CaseEventType;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface RelatedCasesResponse {
  caseId: string;
  relatedUserIds: string[];
  relatedCases: FraudCase[];
}

export type GraphNodeType = 'USER' | 'DEVICE' | 'IP';

export interface GraphNode {
  id: string;
  type: GraphNodeType;
  label: string;
}

export interface GraphEdge {
  source: string;
  target: string;
  type: string;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface DashboardOverview {
  totalCases: number;
  byType: {
    AUTO_REJECT: number;
    PHONE_VERIFICATION_FAILED: number;
    PHONE_VERIFIED: number;
  };
  bySeverity: {
    P1: number;
    P2: number;
    P3: number;
  };
  byStatus: {
    OPEN: number;
    CLOSED: number;
  };
  pendingEnrichment: number;
  concluded: {
    confirmedFraud: number;
    falsePositive: number;
  };
  falsePositiveRate: number;
}

export interface ServiceHealthStatus {
  account: boolean;
  risk: boolean;
  fraudCase: boolean;
}
