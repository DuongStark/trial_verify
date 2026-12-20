import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '../api/client';
import { adminApi } from '../api/endpoints';
import type { FraudCase } from '../types/api';
import { AdminCaseDetailPage } from './AdminCaseDetailPage';

const mockUseAuth = vi.fn();

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

const BASE_CASE: FraudCase = {
  caseId: 'case-9999-aaaa',
  claimId: 'claim-1111-bbbb',
  userId: 'user-1111-cccc',
  campaignId: 'PREMIUM_7_DAYS',
  caseType: 'AUTO_REJECT',
  riskLevel: 'HIGH',
  reasons: ['DEVICE_ALREADY_USED_FOR_TRIAL', 'IP_RECENT_TRIAL'],
  severity: 'P1',
  relatedUserIds: ['user-2222-dddd'],
  enrichmentStatus: 'DONE',
  status: 'OPEN',
  conclusion: null,
  conclusionNote: null,
  closedAt: null,
  createdAt: '2026-12-17T09:00:00.000Z',
};

function renderCaseDetail() {
  return render(
    <MemoryRouter initialEntries={['/admin/cases/case-9999-aaaa']}>
      <Routes>
        <Route path="/admin/cases/:id" element={<AdminCaseDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AdminCaseDetailPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUseAuth.mockReturnValue({
      user: {
        userId: 'admin-1',
        email: 'admin@trial.local',
        role: 'ADMIN',
        status: 'ACTIVE',
        emailVerified: true,
        createdAt: '2026-12-17T08:00:00.000Z',
      },
      logout: vi.fn(),
    });
    vi.spyOn(adminApi, 'checkServicesHealth').mockResolvedValue({
      account: true,
      risk: false,
      fraudCase: true,
    });
    vi.spyOn(adminApi, 'listRelatedCases').mockResolvedValue({
      caseId: BASE_CASE.caseId,
      relatedUserIds: ['user-2222-dddd'],
      relatedCases: [],
    });
    vi.spyOn(adminApi, 'listCaseEvents').mockResolvedValue([
      {
        id: 'ev-1',
        caseId: BASE_CASE.caseId,
        eventType: 'CASE_CREATED',
        payload: { source: 'trial.rejected.v1' },
        createdAt: '2026-12-17T09:00:00.000Z',
      },
    ]);
    vi.spyOn(adminApi, 'getRiskAssessment').mockResolvedValue({
      assessmentId: 'asm-1',
      claimId: BASE_CASE.claimId,
      userId: BASE_CASE.userId,
      campaignId: BASE_CASE.campaignId,
      level: 'HIGH',
      decision: 'REJECT',
      reasons: BASE_CASE.reasons,
      evaluatedAt: '2026-12-17T09:00:00.000Z',
    });
  });

  it('degrades gracefully when graph returns 503 while rest of case workbench still works', async () => {
    vi.spyOn(adminApi, 'getCase').mockResolvedValue(BASE_CASE);
    vi.spyOn(adminApi, 'getCaseGraph').mockRejectedValue(
      new ApiError(503, 'RISK_SERVICE_UNAVAILABLE', 'Dịch vụ Risk tạm thời không khả dụng'),
    );

    renderCaseDetail();

    expect(await screen.findByText(/Không tải được đồ thị/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử tải lại đồ thị/i })).toBeInTheDocument();
    expect(
      screen.getByText('Thiết bị đã có tài khoản khác nhận trial'),
    ).toBeInTheDocument();
    expect(screen.getByText('CASE_CREATED')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lưu kết luận/i })).toBeInTheDocument();
  });

  it('shows an empty graph without retry when S2 has no data for the user (404 USER_NOT_IN_GRAPH)', async () => {
    vi.spyOn(adminApi, 'getCase').mockResolvedValue(BASE_CASE);
    vi.spyOn(adminApi, 'getCaseGraph').mockRejectedValue(
      new ApiError(404, 'USER_NOT_IN_GRAPH', 'Người dùng chưa có trong đồ thị'),
    );

    renderCaseDetail();

    expect(await screen.findByText(/Chưa có dữ liệu đồ thị/i)).toBeInTheDocument();
    expect(screen.queryByText(/Không tải được đồ thị/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử tải lại đồ thị/i })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lưu kết luận/i })).toBeInTheDocument();
  });

  it('shows a retry for 504 RISK_SERVICE_TIMEOUT like other infrastructure errors', async () => {
    vi.spyOn(adminApi, 'getCase').mockResolvedValue(BASE_CASE);
    vi.spyOn(adminApi, 'getCaseGraph').mockRejectedValue(
      new ApiError(504, 'RISK_SERVICE_TIMEOUT', 'Dịch vụ Risk phản hồi quá chậm'),
    );

    renderCaseDetail();

    expect(await screen.findByText(/Không tải được đồ thị/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử tải lại đồ thị/i })).toBeInTheDocument();
  });

  it('disables conclusion submit while enrichmentStatus is PENDING', async () => {
    vi.spyOn(adminApi, 'getCase').mockResolvedValue({
      ...BASE_CASE,
      enrichmentStatus: 'PENDING',
    });
    vi.spyOn(adminApi, 'getCaseGraph').mockResolvedValue({ nodes: [], edges: [] });

    renderCaseDetail();

    expect(
      await screen.findByText(/Đang bổ sung dữ liệu đồ thị, chưa thể kết luận/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Lưu kết luận/i })).toBeDisabled();
  });

  it('submits conclusion when DONE + OPEN and handles 409 CASE_NOT_READY cleanly', async () => {
    const user = userEvent.setup();
    const getCaseSpy = vi.spyOn(adminApi, 'getCase').mockResolvedValue(BASE_CASE);
    vi.spyOn(adminApi, 'getCaseGraph').mockResolvedValue({ nodes: [], edges: [] });
    const concludeSpy = vi
      .spyOn(adminApi, 'concludeCase')
      .mockRejectedValueOnce(new ApiError(409, 'CASE_NOT_READY', 'Hồ sơ chưa bổ sung xong'))
      .mockResolvedValueOnce({
        ...BASE_CASE,
        status: 'CLOSED',
        conclusion: 'CONFIRMED_FRAUD',
        conclusionNote: 'Cùng thiết bị với 3 tài khoản khác',
        closedAt: '2026-12-17T10:00:00.000Z',
      });

    renderCaseDetail();

    const fraudOption = await screen.findByLabelText(/Xác nhận gian lận/i);
    await user.click(fraudOption);
    await user.type(
      screen.getByLabelText(/Ghi chú thẩm định/i),
      'Cùng thiết bị với 3 tài khoản khác',
    );
    await user.click(screen.getByRole('button', { name: /Lưu kết luận/i }));
    await user.click(screen.getByRole('button', { name: /Xác nhận đóng hồ sơ/i }));

    expect(await screen.findByText('Hồ sơ chưa bổ sung xong')).toBeInTheDocument();
    expect(getCaseSpy).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: /Lưu kết luận/i }));
    await user.click(screen.getByRole('button', { name: /Xác nhận đóng hồ sơ/i }));
    await waitFor(() => {
      expect(concludeSpy).toHaveBeenCalledWith(BASE_CASE.caseId, {
        conclusion: 'CONFIRMED_FRAUD',
        note: 'Cùng thiết bị với 3 tài khoản khác',
      });
      expect(screen.getByText(/Hồ sơ đã được đóng/i)).toBeInTheDocument();
    });
  });

  it('keeps 409 CASE_ALREADY_CLOSED error banner visible after case refreshes to CLOSED', async () => {
    const user = userEvent.setup();
    vi.spyOn(adminApi, 'getCase')
      .mockResolvedValueOnce(BASE_CASE)
      .mockResolvedValueOnce({
        ...BASE_CASE,
        status: 'CLOSED',
        conclusion: 'FALSE_POSITIVE',
        closedAt: '2026-12-17T09:59:00.000Z',
      });
    vi.spyOn(adminApi, 'getCaseGraph').mockResolvedValue({ nodes: [], edges: [] });
    vi.spyOn(adminApi, 'concludeCase').mockRejectedValue(
      new ApiError(409, 'CASE_ALREADY_CLOSED', 'Hồ sơ này đã được đóng trước đó'),
    );

    renderCaseDetail();

    await user.click(await screen.findByLabelText(/Xác nhận gian lận/i));
    await user.click(screen.getByRole('button', { name: /Lưu kết luận/i }));
    await user.click(screen.getByRole('button', { name: /Xác nhận đóng hồ sơ/i }));

    expect(await screen.findByText(/Hồ sơ đã được đóng/i)).toBeInTheDocument();
    expect(screen.getByText('Hồ sơ này đã được đóng trước đó')).toBeInTheDocument();
  });

  it('clears stale case state and ignores late responses when navigating to a related case', async () => {
    const user = userEvent.setup();
    const caseB: FraudCase = {
      ...BASE_CASE,
      caseId: 'case-bbbb-2222',
      claimId: 'claim-2222-zzzz',
      userId: 'user-2222-dddd',
      reasons: ['CLAIM_BURST'],
      relatedUserIds: [],
    };

    const deferredA: {
      resolve: ((val: Awaited<ReturnType<typeof adminApi.getRiskAssessment>>) => void) | null;
    } = { resolve: null };

    vi.spyOn(adminApi, 'getCase').mockImplementation(async (caseId) =>
      caseId === caseB.caseId ? caseB : BASE_CASE,
    );
    vi.spyOn(adminApi, 'getCaseGraph').mockResolvedValue({ nodes: [], edges: [] });
    vi.spyOn(adminApi, 'listRelatedCases').mockImplementation(async (caseId) =>
      caseId === BASE_CASE.caseId
        ? { caseId: BASE_CASE.caseId, relatedUserIds: ['user-2222-dddd'], relatedCases: [caseB] }
        : { caseId: caseB.caseId, relatedUserIds: [], relatedCases: [] },
    );
    vi.spyOn(adminApi, 'listCaseEvents').mockImplementation(async (caseId) => [
      {
        id: `ev-${caseId}`,
        caseId,
        eventType: caseId === caseB.caseId ? 'CASE_ENRICHED' : 'CASE_CREATED',
        payload: {},
        createdAt: '2026-12-17T09:00:00.000Z',
      },
    ]);
    vi.spyOn(adminApi, 'getRiskAssessment').mockImplementation((claimId) => {
      if (claimId === BASE_CASE.claimId) {
        return new Promise((resolve) => {
          deferredA.resolve = resolve;
        });
      }
      return Promise.resolve({
        assessmentId: 'asm-b',
        claimId: caseB.claimId,
        userId: caseB.userId,
        campaignId: caseB.campaignId,
        level: 'MEDIUM',
        decision: 'VERIFY',
        reasons: ['CLAIM_BURST'],
        evaluatedAt: '2026-12-17T10:00:00.000Z',
      });
    });

    renderCaseDetail();

    const relatedRow = await screen.findByText('case-bbb');
    await user.click(relatedRow);

    expect(
      await screen.findByText('Nhiều tài khoản xin trial dồn dập từ cùng mạng'),
    ).toBeInTheDocument();
    expect(await screen.findByText('Cần xác minh SĐT · rủi ro trung bình')).toBeInTheDocument();

    // Resolve stale Case A assessment AFTER navigating to Case B
    deferredA.resolve?.({
      assessmentId: 'asm-a-late',
      claimId: BASE_CASE.claimId,
      userId: BASE_CASE.userId,
      campaignId: BASE_CASE.campaignId,
      level: 'HIGH',
      decision: 'REJECT',
      reasons: BASE_CASE.reasons,
      evaluatedAt: '2026-12-17T09:00:00.000Z',
    });

    await new Promise((r) => setTimeout(r, 20));

    expect(screen.getByText('Cần xác minh SĐT · rủi ro trung bình')).toBeInTheDocument();
    expect(screen.queryByText('Từ chối · rủi ro cao')).not.toBeInTheDocument();
  });

  it('contains zero Unicode emojis across all apps/web/src source files', () => {
    const srcRoot = path.resolve(process.cwd(), 'src');
    const emojiRegex = /\p{Extended_Pictographic}/u;
    const violations: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
          const content = fs.readFileSync(full, 'utf8');
          if (emojiRegex.test(content)) {
            violations.push(path.relative(srcRoot, full));
          }
        }
      }
    };

    walk(srcRoot);
    expect(violations).toEqual([]);
  });
});
