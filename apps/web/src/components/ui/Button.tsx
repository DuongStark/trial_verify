import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANT_STYLES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#635BFF] text-white border border-transparent shadow-xs hover:bg-[#5449F5] focus-visible:ring-[#635BFF]/30',
  secondary:
    'bg-white text-[#0A2540] border border-[#E3E8EE] shadow-2xs hover:bg-[#F7FAFC] hover:border-[#CBD5E1] focus-visible:ring-[#635BFF]/20',
  danger:
    'bg-[#DF1B41] text-white border border-transparent shadow-xs hover:bg-[#C81639] focus-visible:ring-[#DF1B41]/30',
  ghost:
    'bg-transparent text-[#425466] border border-transparent hover:bg-[#EFF3F9] hover:text-[#0A2540] focus-visible:ring-[#635BFF]/20',
};

const SIZE_STYLES: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs rounded-lg gap-1.5',
  md: 'px-4 py-2 text-sm rounded-lg gap-2',
  lg: 'px-5 py-2.5 text-sm rounded-lg gap-2',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  disabled,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-all duration-150 focus:outline-none focus-visible:ring-2 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer ${VARIANT_STYLES[variant]} ${SIZE_STYLES[size]} ${className}`}
      {...rest}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" strokeWidth={1.75} />
      ) : (
        icon && <span className="shrink-0 flex items-center">{icon}</span>
      )}
      {children}
    </button>
  );
}
