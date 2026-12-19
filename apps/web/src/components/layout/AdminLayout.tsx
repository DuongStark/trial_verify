import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import {
  Activity,
  ExternalLink,
  FolderSearch,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  X,
} from 'lucide-react';
import { adminApi } from '../../api/endpoints';
import { useAuth } from '../../auth/AuthContext';
import type { ServiceHealthStatus } from '../../types/api';

interface AdminLayoutProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}

export function AdminLayout({ title, subtitle, actions, children }: AdminLayoutProps) {
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [health, setHealth] = useState<ServiceHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);

  const loadHealth = useCallback(async () => {
    setCheckingHealth(true);
    try {
      const status = await adminApi.checkServicesHealth();
      setHealth(status);
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

  // Menu trên điện thoại: phím Esc đóng menu.
  useEffect(() => {
    if (!mobileOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
      isActive
        ? 'bg-[#F0EFFF] text-[#5449F5]'
        : 'text-[#425466] hover:bg-[#EFF3F9] hover:text-[#0A2540]'
    }`;

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white border-r border-[#E3E8EE]">
      <div>
        <div className="flex h-16 items-center justify-between px-4 border-b border-[#E3E8EE]">
          <Link to="/admin" className="flex items-center gap-2.5">
            <img
              src="/assets/brand-mark.png"
              alt="VeriTrial"
              className="h-8 w-8 rounded-lg object-cover border border-[#E3E8EE]"
            />
            <div>
              <p className="text-sm font-bold tracking-tight text-[#0A2540] leading-none">
                VeriTrial
              </p>
              <p className="mt-0.5 text-[11px] font-semibold tracking-wide text-[#635BFF] uppercase">
                Quản trị
              </p>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Đóng thanh điều hướng"
            className="lg:hidden rounded p-1 text-[#697386] hover:bg-[#EFF3F9]"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <nav className="p-3 space-y-1">
          <p className="px-3 pt-2 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#697386]">
            Giám sát rủi ro
          </p>
          <NavLink to="/admin" end className={navLinkClass} onClick={() => setMobileOpen(false)}>
            <LayoutDashboard className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Tổng quan
          </NavLink>
          <NavLink
            to="/admin/cases"
            className={navLinkClass}
            onClick={() => setMobileOpen(false)}
          >
            <FolderSearch className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            Hồ sơ gian lận
          </NavLink>

          <p className="px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wider text-[#697386]">
            Lối tắt
          </p>
          <Link
            to="/trial"
            className="flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-[#425466] transition hover:bg-[#EFF3F9] hover:text-[#0A2540]"
          >
            <span>Cổng người dùng</span>
            <ExternalLink className="h-3.5 w-3.5 text-[#697386]" strokeWidth={1.75} />
          </Link>
        </nav>
      </div>

      <div className="p-3 space-y-3 border-t border-[#E3E8EE]">
        {/* Live S1/S2/S3 Health Strip */}
        <div className="rounded-lg border border-[#E3E8EE] bg-[#F7FAFC] p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#425466]">
              <Activity className="h-3.5 w-3.5 text-[#635BFF]" strokeWidth={1.75} />
              Trạng thái dịch vụ
            </span>
            <button
              type="button"
              onClick={loadHealth}
              disabled={checkingHealth}
              title="Kiểm tra lại trạng thái dịch vụ"
              aria-label="Kiểm tra lại trạng thái dịch vụ"
              className="rounded p-1 text-[#697386] hover:bg-[#EFF3F9] hover:text-[#0A2540] cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${checkingHealth ? 'animate-spin' : ''}`}
                strokeWidth={2}
              />
            </button>
          </div>
          <div className="space-y-1.5 text-xs">
            {[
              { key: 'account', label: 'S1 · Tài khoản & dùng thử', ok: health?.account },
              { key: 'risk', label: 'S2 · Đồ thị & rủi ro', ok: health?.risk },
              { key: 'fraudCase', label: 'S3 · Hồ sơ gian lận', ok: health?.fraudCase },
            ].map((svc) => (
              <div key={svc.key} className="flex items-center justify-between">
                <span className="text-[#425466]">{svc.label}</span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      svc.ok === undefined
                        ? 'bg-[#94A3B8]'
                        : svc.ok
                          ? 'bg-[#10B981]'
                          : 'bg-[#DF1B41]'
                    }`}
                  />
                  <span
                    className={
                      svc.ok === undefined
                        ? 'text-[#697386]'
                        : svc.ok
                          ? 'text-[#067647]'
                          : 'text-[#C81E1E]'
                    }
                  >
                    {svc.ok === undefined ? 'Đang kiểm tra' : svc.ok ? 'Hoạt động' : 'Lỗi'}
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Admin Account & Logout */}
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#0A2540]">{user?.email}</p>
            <p className="text-[11px] text-[#697386]">Quản trị viên</p>
          </div>
          <button
            type="button"
            onClick={logout}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            className="rounded-lg p-2 text-[#697386] hover:bg-[#FEF2F2] hover:text-[#C81E1E] transition cursor-pointer"
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F9FC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0A2540]/40 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-64 max-w-[80vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-20 border-b border-[#E3E8EE] bg-white/95 backdrop-blur-xs">
          <div className="flex min-h-16 flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Mở thanh điều hướng"
                className="lg:hidden rounded-lg border border-[#E3E8EE] p-2 text-[#425466] hover:bg-[#F7FAFC]"
              >
                <Menu className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-[#0A2540]">
                  {title}
                </h1>
                {subtitle && <p className="truncate text-xs text-[#697386]">{subtitle}</p>}
              </div>
            </div>
            {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
