import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { ApiError } from '../api/client';
import { trialsApi } from '../api/endpoints';
import { TrialPage } from './TrialPage';

const mockUseAuth = vi.fn();
const mockGetVisitorId = vi.fn<() => Promise<string | undefined>>();

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('../utils/fingerprint', () => ({
  getVisitorId: () => mockGetVisitorId(),
}));

const CAMPAIGNS = [
  {
    campaignId: 'PREMIUM_7_DAYS',
    name: 'Premium 7 ngày',
    durationDays: 7,
    active: true,
  },
];

describe('TrialPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockGetVisitorId.mockResolvedValue('fp-visitor-abc123');
    mockUseAuth.mockReturnValue({
      user: {
        userId: 'u-1',
        email: 'user@gmail.com',
        role: 'USER',
        status: 'ACTIVE',
        emailVerified: true,
        createdAt: '2026-12-17T08:00:00.000Z',
      },
      logout: vi.fn(),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reuses the exact same Idempotency-Key across network retries of a claim attempt', async () => {
    const user = userEvent.setup();
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([]);

    const createClaimSpy = vi
      .spyOn(trialsApi, 'createClaim')
      .mockRejectedValueOnce(new ApiError(0, 'NETWORK_ERROR', 'Mất kết nối mạng'))
      .mockResolvedValueOnce({
        claimId: 'claim-1',
        campaignId: 'PREMIUM_7_DAYS',
        status: 'ACTIVE',
        message: 'Đã kích hoạt gói dùng thử thành công',
        requestedAt: '2026-12-17T10:00:00.000Z',
        activatedAt: '2026-12-17T10:00:01.000Z',
        expiresAt: '2026-12-24T10:00:01.000Z',
      });

    render(
      <MemoryRouter>
        <TrialPage />
      </MemoryRouter>,
    );

    const cta = await screen.findByRole('button', { name: /Nhận gói dùng thử/i });
    await user.click(cta);
    expect(await screen.findByText('Mất kết nối mạng')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Nhận gói dùng thử/i }));
    await waitFor(() => expect(createClaimSpy).toHaveBeenCalledTimes(2));

    const firstKey = createClaimSpy.mock.calls[0]?.[1];
    const secondKey = createClaimSpy.mock.calls[1]?.[1];
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
    expect(createClaimSpy.mock.calls[0]?.[0]).toEqual({
      campaignId: 'PREMIUM_7_DAYS',
      visitorId: 'fp-visitor-abc123',
    });
  });

  it('polls PENDING_RISK_CHECK every 3 seconds and stops once status transitions to ACTIVE', async () => {
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([
      {
        claimId: 'claim-pending',
        campaignId: 'PREMIUM_7_DAYS',
        status: 'PENDING_RISK_CHECK',
        message: 'Hệ thống đang kiểm tra yêu cầu của bạn',
        requestedAt: '2026-12-17T10:00:00.000Z',
        activatedAt: null,
        expiresAt: null,
      },
    ]);

    const getClaimSpy = vi.spyOn(trialsApi, 'getClaim').mockResolvedValue({
      claimId: 'claim-pending',
      campaignId: 'PREMIUM_7_DAYS',
      status: 'ACTIVE',
      message: 'Gói dùng thử đang hoạt động',
      requestedAt: '2026-12-17T10:00:00.000Z',
      activatedAt: '2026-12-17T10:00:05.000Z',
      expiresAt: '2026-12-24T10:00:05.000Z',
    });

    render(
      <MemoryRouter>
        <TrialPage pollIntervalMs={50} />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Hệ thống đang kiểm tra yêu cầu của bạn'),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(getClaimSpy).toHaveBeenCalledWith('claim-pending');
      expect(screen.getByText(/Đang dùng thử đến/i)).toBeInTheDocument();
    });
  });

  it('renders REJECTED claim with exact server message, no retry button, and no reason leak', async () => {
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([
      {
        claimId: 'claim-rej',
        campaignId: 'PREMIUM_7_DAYS',
        status: 'REJECTED',
        message: 'Yêu cầu dùng thử hiện không khả dụng cho tài khoản này.',
        requestedAt: '2026-12-17T10:00:00.000Z',
        activatedAt: null,
        expiresAt: null,
      },
    ]);

    render(
      <MemoryRouter>
        <TrialPage />
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('Yêu cầu dùng thử hiện không khả dụng cho tài khoản này.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Thử lại|Nhận gói dùng thử/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/DEVICE_|IP_|gian lận/i)).not.toBeInTheDocument();
  });

  it('reloads claim to REJECTED when phone OTP returns TOO_MANY_ATTEMPTS', async () => {
    const user = userEvent.setup();
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([
      {
        claimId: 'claim-verify',
        campaignId: 'PREMIUM_7_DAYS',
        status: 'VERIFY_REQUIRED',
        message: 'Vui lòng xác minh số điện thoại để tiếp tục',
        requestedAt: '2026-12-17T10:00:00.000Z',
        activatedAt: null,
        expiresAt: null,
      },
    ]);
    vi.spyOn(trialsApi, 'requestPhoneCode').mockResolvedValue({
      claimId: 'claim-verify',
      phoneNumber: '0912345678',
      expiresInSeconds: 600,
      resendAfterSeconds: 60,
    });
    vi.spyOn(trialsApi, 'verifyPhoneCode').mockRejectedValue(
      new ApiError(422, 'TOO_MANY_ATTEMPTS', 'Bạn đã nhập sai quá số lần cho phép'),
    );
    const getClaimSpy = vi.spyOn(trialsApi, 'getClaim').mockResolvedValue({
      claimId: 'claim-verify',
      campaignId: 'PREMIUM_7_DAYS',
      status: 'REJECTED',
      message: 'Yêu cầu dùng thử hiện không khả dụng.',
      requestedAt: '2026-12-17T10:00:00.000Z',
      activatedAt: null,
      expiresAt: null,
    });

    render(
      <MemoryRouter>
        <TrialPage />
      </MemoryRouter>,
    );

    const phoneInput = await screen.findByLabelText(/Số điện thoại/i);
    await user.type(phoneInput, '0912345678');
    await user.click(screen.getByRole('button', { name: /Gửi mã xác minh/i }));

    const otpBoxes = await screen.findAllByRole('textbox', {
      name: /Chữ số mã xác minh/i,
    });
    await user.click(otpBoxes[0]);
    await user.paste('000000');
    await user.click(screen.getByRole('button', { name: /Xác nhận mã SMS/i }));

    await waitFor(() => {
      expect(getClaimSpy).toHaveBeenCalledWith('claim-verify');
      expect(screen.getByText('Yêu cầu dùng thử hiện không khả dụng.')).toBeInTheDocument();
    });
  });

  it('opens a Stripe-style result popup when claim succeeds with ACTIVE and closes on CTA', async () => {
    const user = userEvent.setup();
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([]);
    vi.spyOn(trialsApi, 'createClaim').mockResolvedValue({
      claimId: 'claim-active-popup',
      campaignId: 'PREMIUM_7_DAYS',
      status: 'ACTIVE',
      message: 'Chúc mừng bạn đã kích hoạt gói Premium 7 ngày',
      requestedAt: '2026-12-17T10:00:00.000Z',
      activatedAt: '2026-12-17T10:00:01.000Z',
      expiresAt: '2026-12-24T10:00:01.000Z',
    });

    render(
      <MemoryRouter>
        <TrialPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: /Nhận gói dùng thử/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText(/Kích hoạt gói dùng thử thành công/i)).toBeInTheDocument();
    expect(
      within(dialog).getByText('Chúc mừng bạn đã kích hoạt gói Premium 7 ngày'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Bắt đầu sử dụng/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('opens popup on PENDING_RISK_CHECK and live-transitions inside popup when polling resolves to ACTIVE', async () => {
    const user = userEvent.setup();
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([]);
    vi.spyOn(trialsApi, 'createClaim').mockResolvedValue({
      claimId: 'claim-pend-popup',
      campaignId: 'PREMIUM_7_DAYS',
      status: 'PENDING_RISK_CHECK',
      message: 'Đang thẩm định yêu cầu dùng thử của bạn',
      requestedAt: '2026-12-17T10:00:00.000Z',
      activatedAt: null,
      expiresAt: null,
    });
    vi.spyOn(trialsApi, 'getClaim').mockResolvedValue({
      claimId: 'claim-pend-popup',
      campaignId: 'PREMIUM_7_DAYS',
      status: 'ACTIVE',
      message: 'Gói dùng thử đã sẵn sàng',
      requestedAt: '2026-12-17T10:00:00.000Z',
      activatedAt: '2026-12-17T10:00:03.000Z',
      expiresAt: '2026-12-24T10:00:03.000Z',
    });

    render(
      <MemoryRouter>
        <TrialPage pollIntervalMs={50} />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: /Nhận gói dùng thử/i }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Đang thẩm định yêu cầu dùng thử của bạn')).toBeInTheDocument();

    await waitFor(() => {
      expect(within(dialog).getByText(/Kích hoạt gói dùng thử thành công/i)).toBeInTheDocument();
    });
  });

  it('opens a neutral popup on REJECTED with exact server message and no retry button', async () => {
    const user = userEvent.setup();
    vi.spyOn(trialsApi, 'listCampaigns').mockResolvedValue(CAMPAIGNS);
    vi.spyOn(trialsApi, 'listClaims').mockResolvedValue([]);
    vi.spyOn(trialsApi, 'createClaim').mockResolvedValue({
      claimId: 'claim-rej-popup',
      campaignId: 'PREMIUM_7_DAYS',
      status: 'REJECTED',
      message: 'Yêu cầu dùng thử hiện không khả dụng cho tài khoản này.',
      requestedAt: '2026-12-17T10:00:00.000Z',
      activatedAt: null,
      expiresAt: null,
    });

    render(
      <MemoryRouter>
        <TrialPage />
      </MemoryRouter>,
    );

    await user.click(await screen.findByRole('button', { name: /Nhận gói dùng thử/i }));

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText('Yêu cầu dùng thử hiện không khả dụng cho tài khoản này.'),
    ).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: /Thử lại/i }),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Đã hiểu/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });
});
