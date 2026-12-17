import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ApiError } from '../api/client';
import { authApi } from '../api/endpoints';
import { LoginPage } from './LoginPage';
import { RegisterPage } from './RegisterPage';
import { VerifyEmailPage } from './VerifyEmailPage';

const mockUseAuth = vi.fn();

vi.mock('../auth/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Auth pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUseAuth.mockReturnValue({
      user: null,
      loading: false,
      sessionExpired: false,
      clearSessionExpired: vi.fn(),
      login: vi.fn(),
      registerAndLogin: vi.fn(),
      refreshMe: vi.fn(),
      logout: vi.fn(),
    });
  });

  it('RegisterPage calls registerAndLogin and redirects to /verify-email', async () => {
    const user = userEvent.setup();
    const registerAndLogin = vi.fn().mockResolvedValue({
      userId: 'u1',
      email: 'an.nguyen@gmail.com',
      role: 'USER',
      status: 'ACTIVE',
      emailVerified: false,
      createdAt: '2026-12-17T10:00:00.000Z',
    });
    mockUseAuth.mockReturnValue({
      ...mockUseAuth(),
      registerAndLogin,
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <Routes>
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/verify-email" element={<div>VERIFY_EMAIL_SCREEN</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Email/i), 'an.nguyen@gmail.com');
    await user.type(screen.getByLabelText(/^Mật khẩu$/i), 'Matkhau@123');
    await user.click(screen.getByRole('button', { name: /Tạo tài khoản/i }));

    await waitFor(() => {
      expect(registerAndLogin).toHaveBeenCalledWith('an.nguyen@gmail.com', 'Matkhau@123');
      expect(screen.getByText('VERIFY_EMAIL_SCREEN')).toBeInTheDocument();
    });
  });

  it('RegisterPage shows DISPOSABLE_EMAIL_NOT_ALLOWED banner and field-level VALIDATION_ERROR', async () => {
    const user = userEvent.setup();
    const registerAndLogin = vi
      .fn()
      .mockRejectedValueOnce(
        new ApiError(422, 'DISPOSABLE_EMAIL_NOT_ALLOWED', 'Không hỗ trợ email dùng một lần'),
      )
      .mockRejectedValueOnce(
        new ApiError(400, 'VALIDATION_ERROR', 'Dữ liệu không hợp lệ', [
          { field: 'password', errors: ['Mật khẩu phải từ 8 ký tự'] },
        ]),
      );
    mockUseAuth.mockReturnValue({
      ...mockUseAuth(),
      registerAndLogin,
    });

    render(
      <MemoryRouter initialEntries={['/register']}>
        <RegisterPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Email/i), 'temp@mailinator.com');
    await user.type(screen.getByLabelText(/^Mật khẩu$/i), 'Matkhau@123');
    await user.click(screen.getByRole('button', { name: /Tạo tài khoản/i }));

    expect(await screen.findByText('Không hỗ trợ email dùng một lần')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Tạo tài khoản/i }));
    expect(await screen.findByText('Mật khẩu phải từ 8 ký tự')).toBeInTheDocument();
  });

  it('LoginPage displays INVALID_CREDENTIALS error cleanly', async () => {
    const user = userEvent.setup();
    const login = vi
      .fn()
      .mockRejectedValue(new ApiError(401, 'INVALID_CREDENTIALS', 'Email hoặc mật khẩu không đúng'));
    mockUseAuth.mockReturnValue({
      ...mockUseAuth(),
      login,
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>,
    );

    await user.type(screen.getByLabelText(/Email/i), 'wrong@gmail.com');
    await user.type(screen.getByLabelText(/^Mật khẩu$/i), 'wrongpass123');
    await user.click(screen.getByRole('button', { name: /Đăng nhập/i }));

    expect(await screen.findByText('Email hoặc mật khẩu không đúng')).toBeInTheDocument();
  });

  it('VerifyEmailPage verifies 6-digit code, refreshes profile, and navigates to /trial', async () => {
    const user = userEvent.setup();
    const refreshMe = vi.fn().mockResolvedValue({
      userId: 'u1',
      email: 'an.nguyen@gmail.com',
      role: 'USER',
      status: 'ACTIVE',
      emailVerified: true,
      createdAt: '2026-12-17T10:00:00.000Z',
    });
    mockUseAuth.mockReturnValue({
      ...mockUseAuth(),
      user: {
        userId: 'u1',
        email: 'an.nguyen@gmail.com',
        role: 'USER',
        status: 'ACTIVE',
        emailVerified: false,
        createdAt: '2026-12-17T10:00:00.000Z',
      },
      refreshMe,
    });

    vi.spyOn(authApi, 'verifyEmail').mockResolvedValue({ emailVerified: true });
    vi.spyOn(authApi, 'resendEmailCode').mockResolvedValue({ sent: true });

    render(
      <MemoryRouter initialEntries={['/verify-email']}>
        <Routes>
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route path="/trial" element={<div>TRIAL_HUB_SCREEN</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Gửi lại mã/i }));
    expect(await screen.findByText(/Gửi lại sau 60s/i)).toBeInTheDocument();

    const inputs = screen.getAllByRole('textbox');
    await user.click(inputs[0]);
    await user.paste('654321');
    await user.click(screen.getByRole('button', { name: /Xác minh email/i }));

    await waitFor(() => {
      expect(authApi.verifyEmail).toHaveBeenCalledWith('654321');
      expect(refreshMe).toHaveBeenCalledTimes(1);
      expect(screen.getByText('TRIAL_HUB_SCREEN')).toBeInTheDocument();
    });
  });
});
