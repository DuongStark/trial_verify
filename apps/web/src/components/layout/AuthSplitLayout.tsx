import type { ReactNode } from 'react';
import { Network, ShieldCheck, Zap } from 'lucide-react';

interface AuthSplitLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthSplitLayout({ title, subtitle, children, footer }: AuthSplitLayoutProps) {
  return (
    <div className="min-h-screen bg-[#F6F9FC] grid lg:grid-cols-12">
      {/* Left: Crisp Stripe form pane */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-6 py-8 sm:px-12 lg:px-14 bg-white border-r border-[#E3E8EE]">
        <div className="flex items-center gap-2.5">
          <img
            src="/assets/brand-mark.png"
            alt="VeriTrial"
            className="h-8 w-8 rounded-lg object-cover border border-[#E3E8EE]"
          />
          <div className="flex items-baseline gap-1.5">
            <span className="text-base font-bold tracking-tight text-[#0A2540]">VeriTrial</span>
            <span className="text-xs font-medium text-[#635BFF]">Radar</span>
          </div>
        </div>

        <div className="mx-auto w-full max-w-sm py-10">
          <h1 className="text-2xl font-bold tracking-tight text-[#0A2540]">{title}</h1>
          <p className="mt-2 text-sm text-[#425466] leading-relaxed">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 pt-6 border-t border-[#E3E8EE]">{footer}</div>}
        </div>

        <p className="text-xs text-[#697386]">
          VeriTrial SOA Platform — Bảo vệ tài nguyên dùng thử hoàn toàn tự động
        </p>
      </div>

      {/* Right: Deep Stripe Navy visual showcase */}
      <div className="hidden lg:flex lg:col-span-6 xl:col-span-7 relative overflow-hidden bg-gradient-to-br from-[#0A2540] via-[#0F2C4C] to-[#162756] text-white flex-col justify-between p-12 xl:p-16">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #635BFF 0%, transparent 70%)' }}
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full opacity-20 blur-3xl"
          style={{ background: 'radial-gradient(circle, #00D4FF 0%, transparent 70%)' }}
        />

        <div className="relative z-10 max-w-lg">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/8 px-3 py-1 text-xs font-medium text-[#A5B4FC] backdrop-blur-xs">
            <ShieldCheck className="h-3.5 w-3.5 text-[#38BDF8]" strokeWidth={1.75} />
            Hệ thống chống lạm dụng đa tài khoản
          </span>
          <h2 className="mt-4 text-3xl font-semibold tracking-tight leading-tight text-white">
            Trải nghiệm mượt cho người dùng thật, chặn đứng gian lận theo thời gian thực.
          </h2>
          <p className="mt-3 text-sm text-slate-300 leading-relaxed">
            Kiến trúc 3 microservice tách biệt kết hợp dấu vân tay thiết bị, đồ thị Neo4j và
            xác minh đa lớp giúp ra quyết định hoàn toàn tự động trong tích tắc.
          </p>
        </div>

        <div className="relative z-10 my-6 flex justify-center">
          <div className="relative w-full max-w-sm rounded-2xl border border-white/12 bg-white/5 p-3 shadow-2xl backdrop-blur-sm">
            <img
              src="/assets/auth-hero-shield.png"
              alt="Minh họa hệ thống phòng vệ VeriTrial Radar"
              className="w-full h-72 object-cover rounded-xl"
            />
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-6">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <ShieldCheck className="h-4 w-4 text-[#38BDF8]" strokeWidth={1.75} />
              4 lớp bảo vệ
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Email thật, dấu vân tay máy, OTP điện thoại và ẩn lý do.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Network className="h-4 w-4 text-[#A5B4FC]" strokeWidth={1.75} />
              Đồ thị Neo4j
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Truy vết liên kết User–Device–IP tức thì cho quản trị viên.
            </p>
          </div>
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Zap className="h-4 w-4 text-[#34D399]" strokeWidth={1.75} />
              Tự động 100%
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Quyết định dùng thử tự động, không cần duyệt thủ công.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
