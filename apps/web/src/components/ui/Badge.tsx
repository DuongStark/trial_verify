import type { ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  CaseConclusion,
  CaseSeverity,
  CaseStatus,
  ClaimStatus,
  EnrichmentStatus,
} from '../../types/api';
import { CLAIM_STATUS_LABELS, CONCLUSION_LABELS } from '../../utils/reasons';

export type BadgeVariant = 'neutral' | 'indigo' | 'success' | 'warning' | 'danger' | 'info';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
  indigo: 'bg-[#F0EFFF] text-[#5449F5] border-[#D9D6FE]',
  success: 'bg-[#ECFDF5] text-[#067647] border-[#A7F3D0]',
  warning: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  danger: 'bg-[#FEF2F2] text-[#C81E1E] border-[#FECACA]',
  info: 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]',
};

interface BadgeProps {
  variant?: BadgeVariant;
  children: ReactNode;
  className?: string;
  /** Chữ hiện khi rê chuột, dùng khi nội dung nhãn bị cắt bớt. */
  title?: string;
}

export function Badge({ variant = 'neutral', children, className = '', title }: BadgeProps) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium leading-4 whitespace-nowrap ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: CaseSeverity }) {
  const variant: BadgeVariant =
    severity === 'P1' ? 'danger' : severity === 'P2' ? 'warning' : 'success';
  const dotColor =
    severity === 'P1'
      ? 'bg-[#DC2626]'
      : severity === 'P2'
        ? 'bg-[#D97706]'
        : 'bg-[#059669]';
  return (
    <Badge variant={variant} className="font-mono font-semibold">
      <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
      {severity}
    </Badge>
  );
}

export function ClaimStatusBadge({ status }: { status: ClaimStatus }) {
  const map: Record<ClaimStatus, BadgeVariant> = {
    PENDING_RISK_CHECK: 'warning',
    VERIFY_REQUIRED: 'indigo',
    ACTIVE: 'success',
    EXPIRED: 'neutral',
    REJECTED: 'neutral',
  };
  return (
    <Badge variant={map[status]}>
      {status === 'PENDING_RISK_CHECK' && (
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
      )}
      {CLAIM_STATUS_LABELS[status]}
    </Badge>
  );
}

export function CaseStatusBadge({
  status,
  conclusion,
}: {
  status: CaseStatus;
  conclusion?: CaseConclusion | null;
}) {
  if (status === 'OPEN') {
    return <Badge variant="indigo">Đang mở</Badge>;
  }
  if (conclusion === 'CONFIRMED_FRAUD') {
    return <Badge variant="danger">{CONCLUSION_LABELS.CONFIRMED_FRAUD}</Badge>;
  }
  if (conclusion === 'FALSE_POSITIVE') {
    return <Badge variant="success">{CONCLUSION_LABELS.FALSE_POSITIVE}</Badge>;
  }
  return <Badge variant="neutral">Đã đóng</Badge>;
}

export function EnrichmentBadge({ status }: { status: EnrichmentStatus }) {
  if (status === 'PENDING') {
    return (
      <Badge variant="warning">
        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
        Đang bổ sung
      </Badge>
    );
  }
  return <Badge variant="success">Sẵn sàng</Badge>;
}
