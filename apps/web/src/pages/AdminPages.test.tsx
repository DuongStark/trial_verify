import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { adminApi } from '../api/endpoints';
import { AdminDashboardPage } from './AdminDashboardPage';
import { AdminCasesPage } from './AdminCasesPage';

const mockUseAuth = vi.fn();

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Admin Dashboard and Case Queue', () => {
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
      risk: true,
      fraudCase: true,
    });
  });

  it('AdminDashboardPage displays 4 KPI metrics, P1/P2/P3 strip, and top OPEN cases', async () => {
    vi.spyOn(adminApi, 'getDashboardOverview').mockResolvedValue({
      totalCases: 14,
      byType: {
        AUTO_REJECT: 6,
        PHONE_VERIFICATION_FAILED: 3,
        PHONE_VERIFIED: 5,
      },
      bySeverity: { P1: 5, P2: 4, P3: 5 },
      byStatus: { OPEN: 9, CLOSED: 5 },
      pendingEnrichment: 2,
      concluded: { confirmedFraud: 4, falsePositive: 1 },
      falsePositiveRate: 0.2,
    });
    vi.spyOn(adminApi, 'listCases').mockResolvedValue({
      items: [
        {
          caseId: 'case-aaaa-1111',
          claimId: 'claim-1',
          userId: 'user-1',
          campaignId: 'PREMIUM_7_DAYS',
          caseType: 'AUTO_REJECT',
          riskLevel: 'HIGH',
          reasons: ['DEVICE_ALREADY_USED_FOR_TRIAL'],
          severity: 'P1',
          relatedUserIds: ['user-2', 'user-3'],
          enrichmentStatus: 'DONE',
          status: 'OPEN',
          conclusion: null,
          conclusionNote: null,
          closedAt: null,
          createdAt: '2026-12-17T09:00:00.000Z',
        },
      ],
      total: 1,
      limit: 5,
      offset: 0,
    });

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('14')).toBeInTheDocument();
    expect(screen.getByText('20.0%')).toBeInTheDocument();
    // Bảng (màn rộng) và danh sách thẻ (điện thoại) cùng có trong DOM, CSS quyết định cái nào hiện.
    expect(screen.getAllByText('case-aaa').length).toBeGreaterThan(0);
    expect(
      screen.getAllByText('Thiết bị đã có tài khoản khác nhận trial').length,
    ).toBeGreaterThan(0);
  });

  it('AdminCasesPage syncs URL filters to listCases and renders empty-state artwork when empty', async () => {
    const listSpy = vi.spyOn(adminApi, 'listCases').mockResolvedValue({
      items: [],
      total: 0,
      limit: 20,
      offset: 0,
    });

    render(
      <MemoryRouter initialEntries={['/admin/cases?severity=P1&status=OPEN']}>
        <Routes>
          <Route path="/admin/cases" element={<AdminCasesPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          severity: 'P1',
          status: 'OPEN',
          limit: 20,
          offset: 0,
        }),
      );
    });

    const emptyImg = await screen.findByAltText(/Không có hồ sơ gian lận/i);
    expect(emptyImg).toHaveAttribute('src', '/assets/empty-cases-clear.png');
  });

  it('AdminDashboardPage replaces loading spinner with retry state when initial fetch fails', async () => {
    vi.spyOn(adminApi, 'getDashboardOverview').mockRejectedValue(
      new Error('Server unreachable'),
    );
    vi.spyOn(adminApi, 'listCases').mockRejectedValue(new Error('Server unreachable'));

    render(
      <MemoryRouter initialEntries={['/admin']}>
        <AdminDashboardPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Không thể tải dữ liệu tổng quan Dashboard.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Đang tải số liệu tổng quan/i)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Thử tải lại/i })).toBeInTheDocument();
  });
});
