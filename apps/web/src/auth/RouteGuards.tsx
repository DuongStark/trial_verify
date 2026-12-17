import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2, ShieldAlert } from 'lucide-react';
import { useAuth } from './AuthContext';

function FullScreenLoader() {
  return (
    <div className="min-h-screen bg-[#F6F9FC] flex flex-col items-center justify-center gap-3 text-[#425466]">
      <Loader2 className="h-6 w-6 animate-spin text-[#635BFF]" strokeWidth={1.75} />
      <p className="text-sm font-medium">Đang tải phiên làm việc...</p>
    </div>
  );
}

export function getDefaultRouteForUser(user: { role: string; emailVerified: boolean }): string {
  if (user.role === 'ADMIN') return '/admin';
  if (!user.emailVerified) return '/verify-email';
  return '/trial';
}

export function SmartHomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={getDefaultRouteForUser(user)} replace />;
}

export function PublicOnly() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (user) return <Navigate to={getDefaultRouteForUser(user)} replace />;
  return <Outlet />;
}

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <Outlet />;
}

export function RequireAdmin() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN') {
    return (
      <div className="min-h-screen bg-[#F6F9FC] flex items-center justify-center p-6">
        <div className="stripe-card max-w-md w-full p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#C81E1E]">
            <ShieldAlert className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <h1 className="text-lg font-semibold text-[#0A2540]">Không có quyền truy cập</h1>
          <p className="mt-2 text-sm text-[#425466]">
            Khu vực VeriTrial Radar chỉ dành cho tài khoản quản trị viên (ADMIN).
          </p>
          <Link
            to="/trial"
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#635BFF] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#5449F5]"
          >
            Quay về trang dùng thử
          </Link>
        </div>
      </div>
    );
  }
  return <Outlet />;
}
