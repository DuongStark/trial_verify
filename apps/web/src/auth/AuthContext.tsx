import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getStoredToken, setStoredToken, setUnauthorizedHandler } from '../api/client';
import { authApi } from '../api/endpoints';
import type { UserProfile } from '../types/api';

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  login: (email: string, password: string) => Promise<UserProfile>;
  registerAndLogin: (email: string, password: string) => Promise<UserProfile>;
  refreshMe: () => Promise<UserProfile | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [sessionExpired, setSessionExpired] = useState(false);

  const handleUnauthorized = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setSessionExpired(true);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized);
    return () => setUnauthorizedHandler(null);
  }, [handleUnauthorized]);

  const refreshMe = useCallback(async (): Promise<UserProfile | null> => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      return null;
    }
    try {
      const profile = await authApi.getMe();
      setUser(profile);
      return profile;
    } catch {
      // 401 is already cleared by unauthorizedHandler; keep existing user on transient errors
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }
    authApi
      .getMe()
      .then((profile) => {
        if (active) setUser(profile);
      })
      .catch(() => {
        if (active) setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string): Promise<UserProfile> => {
    setSessionExpired(false);
    const res = await authApi.login({ email, password });
    setStoredToken(res.accessToken);
    const profile = await authApi.getMe();
    setUser(profile);
    return profile;
  }, []);

  const registerAndLogin = useCallback(
    async (email: string, password: string): Promise<UserProfile> => {
      setSessionExpired(false);
      await authApi.register({ email, password });
      const res = await authApi.login({ email, password });
      setStoredToken(res.accessToken);
      const profile = await authApi.getMe();
      setUser(profile);
      return profile;
    },
    [],
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setSessionExpired(false);
  }, []);

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      sessionExpired,
      clearSessionExpired,
      login,
      registerAndLogin,
      refreshMe,
      logout,
    }),
    [user, loading, sessionExpired, clearSessionExpired, login, registerAndLogin, refreshMe, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
