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

    expect(await screen.findByText('Hồ sơ chưa bổ sung xong')).toBeInTheDocument();
    expect(getCaseSpy).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole('button', { name: /Lưu kết luận/i }));
    await waitFor(() => {
      expect(concludeSpy).toHaveBeenCalledWith(BASE_CASE.caseId, {
        conclusion: 'CONFIRMED_FRAUD',
        note: 'Cùng thiết bị với 3 tài khoản khác',
      });
      expect(screen.getByText(/Hồ sơ đã được đóng/i)).toBeInTheDocument();
    });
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
