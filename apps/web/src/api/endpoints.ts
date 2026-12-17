import { apiRequest } from './client';
import type {
  Campaign,
  CaseConclusion,
  CaseEvent,
  CaseListResponse,
  CaseSeverity,
  CaseStatus,
  CaseType,
  DashboardOverview,
  FraudCase,
  GraphResponse,
  LoginResponse,
  PhoneCodeResponse,
  RegisterResponse,
  RelatedCasesResponse,
  RiskAssessment,
  ServiceHealthStatus,
  TrialClaim,
  UserProfile,
} from '../types/api';

export const authApi = {
  register(body: { email: string; password: string }): Promise<RegisterResponse> {
    return apiRequest<RegisterResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    });
  },

  login(body: { email: string; password: string }): Promise<LoginResponse> {
    return apiRequest<LoginResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
      skipAuthRedirect: true,
    });
  },

  verifyEmail(code: string): Promise<{ emailVerified: boolean }> {
    return apiRequest<{ emailVerified: boolean }>('/api/auth/email/verify', {
      method: 'POST',
      body: JSON.stringify({ code }),
    });
  },

  resendEmailCode(): Promise<{ sent: boolean }> {
    return apiRequest<{ sent: boolean }>('/api/auth/email/resend', {
      method: 'POST',
    });
  },

  getMe(): Promise<UserProfile> {
    return apiRequest<UserProfile>('/api/users/me');
  },
};

export const trialsApi = {
  listCampaigns(): Promise<Campaign[]> {
    return apiRequest<Campaign[]>('/api/trials/campaigns');
  },

  createClaim(
    body: { campaignId: string; visitorId?: string },
    idempotencyKey: string,
  ): Promise<TrialClaim> {
    return apiRequest<TrialClaim>('/api/trials/claims', {
      method: 'POST',
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(body),
    });
  },

  listClaims(): Promise<TrialClaim[]> {
    return apiRequest<TrialClaim[]>('/api/trials/claims');
  },

  getClaim(claimId: string): Promise<TrialClaim> {
    return apiRequest<TrialClaim>(`/api/trials/claims/${encodeURIComponent(claimId)}`);
  },

  requestPhoneCode(claimId: string, phoneNumber: string): Promise<PhoneCodeResponse> {
    return apiRequest<PhoneCodeResponse>(
      `/api/trials/claims/${encodeURIComponent(claimId)}/phone`,
      {
        method: 'POST',
        body: JSON.stringify({ phoneNumber }),
      },
    );
  },

  verifyPhoneCode(claimId: string, code: string): Promise<TrialClaim> {
    return apiRequest<TrialClaim>(
      `/api/trials/claims/${encodeURIComponent(claimId)}/phone/verify`,
      {
        method: 'POST',
        body: JSON.stringify({ code }),
      },
    );
  },
};

export interface CaseFilters {
  severity?: CaseSeverity;
  type?: CaseType;
  status?: CaseStatus;
  limit?: number;
  offset?: number;
}

async function pingHealth(path: string): Promise<boolean> {
  try {
    const res = await fetch(path, { headers: { Accept: 'application/json' } });
    return res.ok;
  } catch {
    return false;
  }
}

export const adminApi = {
  getDashboardOverview(): Promise<DashboardOverview> {
    return apiRequest<DashboardOverview>('/api/dashboard/overview');
  },

  listCases(filters: CaseFilters = {}): Promise<CaseListResponse> {
    const params = new URLSearchParams();
    if (filters.severity) params.set('severity', filters.severity);
    if (filters.type) params.set('type', filters.type);
    if (filters.status) params.set('status', filters.status);
    if (typeof filters.limit === 'number') params.set('limit', String(filters.limit));
    if (typeof filters.offset === 'number') params.set('offset', String(filters.offset));
    const query = params.toString();
    return apiRequest<CaseListResponse>(query ? `/api/cases?${query}` : '/api/cases');
  },

  getCase(caseId: string): Promise<FraudCase> {
    return apiRequest<FraudCase>(`/api/cases/${encodeURIComponent(caseId)}`);
  },

  listCaseEvents(caseId: string): Promise<CaseEvent[]> {
    return apiRequest<CaseEvent[]>(`/api/cases/${encodeURIComponent(caseId)}/events`);
  },

  listRelatedCases(caseId: string): Promise<RelatedCasesResponse> {
    return apiRequest<RelatedCasesResponse>(`/api/cases/${encodeURIComponent(caseId)}/related`);
  },

  getCaseGraph(caseId: string): Promise<GraphResponse> {
    return apiRequest<GraphResponse>(`/api/cases/${encodeURIComponent(caseId)}/graph`);
  },

  concludeCase(
    caseId: string,
    body: { conclusion: CaseConclusion; note?: string },
  ): Promise<FraudCase> {
    return apiRequest<FraudCase>(`/api/cases/${encodeURIComponent(caseId)}/conclusion`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  getRiskAssessment(claimId: string): Promise<RiskAssessment> {
    return apiRequest<RiskAssessment>(
      `/api/risk/assessments/${encodeURIComponent(claimId)}`,
    );
  },

  async checkServicesHealth(): Promise<ServiceHealthStatus> {
    const [account, risk, fraudCase] = await Promise.all([
      pingHealth('/api/health/account'),
      pingHealth('/api/health/risk'),
      pingHealth('/api/health/case'),
    ]);
    return { account, risk, fraudCase };
  },
};
