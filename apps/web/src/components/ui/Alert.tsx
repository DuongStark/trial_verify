import type { ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info } from 'lucide-react';

type AlertVariant = 'info' | 'success' | 'warning' | 'error';

const STYLES: Record<AlertVariant, { box: string; iconColor: string; titleColor: string }> = {
  info: {
    box: 'bg-[#F0F9FF] border-[#BAE6FD] text-[#0C4A6E]',
    iconColor: 'text-[#0284C7]',
    titleColor: 'text-[#0A2540]',
  },
  success: {
    box: 'bg-[#ECFDF5] border-[#A7F3D0] text-[#065F46]',
    iconColor: 'text-[#059669]',
    titleColor: 'text-[#064E3B]',
  },
  warning: {
    box: 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]',
    iconColor: 'text-[#D97706]',
    titleColor: 'text-[#78350F]',
  },
  error: {
    box: 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]',
    iconColor: 'text-[#DC2626]',
    titleColor: 'text-[#7F1D1D]',
  },
};

const ICONS: Record<AlertVariant, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
};

interface AlertProps {
  variant?: AlertVariant;
  title?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function Alert({
  variant = 'info',
  title,
  children,
  action,
  className = '',
}: AlertProps) {
  const Icon = ICONS[variant];
  const style = STYLES[variant];
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${style.box} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.iconColor}`} strokeWidth={1.75} />
      <div className="min-w-0 flex-1">
        {title && <p className={`font-semibold ${style.titleColor}`}>{title}</p>}
        <div className={title ? 'mt-0.5 text-xs leading-relaxed' : 'text-xs leading-relaxed'}>
          {children}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
