import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError, setStoredToken } from '../api/client';
import { authApi } from '../api/endpoints';
import { AuthProvider, useAuth } from './AuthContext';

function AuthProbe() {
  const { user, refreshMe } = useAuth();
  return (
    <div>
      <span data-testid="user-email">{user ? user.email : 'NO_USER'}</span>
      <button type="button" onClick={() => void refreshMe()}>
        Refresh
      </button>
    </div>
  );
}

describe('AuthContext refreshMe resilience', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('preserves authenticated user when refreshMe fails with transient 503/network error', async () => {
    const user = userEvent.setup();
    setStoredToken('valid-jwt');
    vi.spyOn(authApi, 'getMe')
      .mockResolvedValueOnce({
        userId: 'u-1',
        email: 'user@gmail.com',
        role: 'USER',
        status: 'ACTIVE',
        emailVerified: true,
        createdAt: '2026-12-17T08:00:00.000Z',
      })
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE', 'Máy chủ bận'));

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    expect(await screen.findByTestId('user-email')).toHaveTextContent('user@gmail.com');

    await user.click(screen.getByRole('button', { name: 'Refresh' }));

    await waitFor(() => {
      expect(screen.getByTestId('user-email')).toHaveTextContent('user@gmail.com');
    });
  });
});
