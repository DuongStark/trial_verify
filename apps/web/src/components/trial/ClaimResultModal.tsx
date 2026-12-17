import {
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { TrialClaim } from '../../types/api';
import { calcRemainingDays, formatDateTime } from '../../utils/format';
import { ClaimStatusBadge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { PhoneVerifyPanel } from './PhoneVerifyPanel';

interface ClaimResultModalProps {
  open: boolean;
  submitting: boolean;
  claim: TrialClaim | null;
  durationDays: number;
  pollTimedOut: boolean;
  onClose: () => void;
  onRefreshClaim: (claimId: string) => Promise<void>;
  onClaimUpdated: (claim: TrialClaim) => void;
}

export function ClaimResultModal({
  open,
  submitting,
  claim,
  durationDays,
  pollTimedOut,
  onClose,
  onRefreshClaim,
  onClaimUpdated,
}: ClaimResultModalProps) {
  const remainingDays = calcRemainingDays(claim?.expiresAt);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kết quả đăng ký dùng thử"
      closeDisabled={submitting && !claim}
      maxWidthClass={claim?.status === 'VERIFY_REQUIRED' ? 'max-w-xl' : 'max-w-md'}
    >
      {/* State 0: Submitting initial request */}
      {submitting && !claim && (
        <div className="p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#F0EFFF] text-[#635BFF]">
            <Loader2 className="h-7 w-7 animate-spin" strokeWidth={1.75} />
          </div>
          <h2 className="mt-5 text-lg font-bold tracking-tight text-[#0A2540]">
            Đang gửi yêu cầu dùng thử...
          </h2>
          <p className="mt-2 text-sm text-[#425466]">
            Hệ thống đang khởi tạo yêu cầu và kiểm tra điều kiện kích hoạt cho tài khoản của bạn.
          </p>
        </div>
      )}

      {/* State 1: PENDING_RISK_CHECK */}
      {claim?.status === 'PENDING_RISK_CHECK' && (
        <div className="p-7 sm:p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] text-[#B45309]">
            <Loader2 className="h-7 w-7 animate-spin" strokeWidth={1.75} />
          </div>
          <div className="mt-4 flex justify-center">
            <ClaimStatusBadge status={claim.status} />
          </div>
          <h2 className="mt-3 text-lg font-bold tracking-tight text-[#0A2540]">
            Đang kiểm tra điều kiện dùng thử
          </h2>
          <p className="mt-2 text-sm text-[#425466] leading-relaxed">{claim.message}</p>
          <p className="mt-2 text-xs text-[#697386]">
            {pollTimedOut
              ? 'Quá trình xử lý lâu hơn dự kiến. Bạn có thể bấm kiểm tra lại hoặc đóng hộp thoại để theo dõi sau.'
              : 'Kết quả sẽ tự động cập nhật ngay trong hộp thoại này sau vài giây.'}
          </p>

          <div className="mt-6 flex items-center justify-center gap-2.5">
            <Button
              variant="secondary"
              size="md"
              onClick={() => void onRefreshClaim(claim.claimId)}
              icon={<RefreshCw className="h-4 w-4" strokeWidth={1.75} />}
            >
              Kiểm tra lại
            </Button>
            <Button variant="ghost" size="md" onClick={onClose}>
              Đóng
            </Button>
          </div>
        </div>
      )}

      {/* State 2: ACTIVE (Success!) */}
      {claim?.status === 'ACTIVE' && (
        <div>
          <div className="bg-gradient-to-b from-[#ECFDF5] to-white px-7 pt-8 pb-5 text-center border-b border-[#E3E8EE]">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A7F3D0] bg-white text-[#059669] shadow-xs">
              <CheckCircle2 className="h-7 w-7" strokeWidth={1.75} />
            </div>
            <div className="mt-4 flex justify-center">
              <ClaimStatusBadge status={claim.status} />
            </div>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-[#0A2540]">
              Kích hoạt gói dùng thử thành công
            </h2>
            <p className="mt-1.5 text-sm text-[#425466] leading-relaxed">{claim.message}</p>
          </div>

          <div className="p-6 sm:p-7 space-y-5">
            <div className="rounded-xl border border-[#E3E8EE] bg-[#F7FAFC] p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#697386]">
                  <Sparkles className="h-3.5 w-3.5 text-[#635BFF]" strokeWidth={1.75} />
                  Gói áp dụng
                </span>
                <span className="font-semibold text-[#0A2540]">{claim.campaignId}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#697386]">
                  <Calendar className="h-3.5 w-3.5 text-[#635BFF]" strokeWidth={1.75} />
                  Hiệu lực đến
                </span>
                <span className="font-semibold text-[#0A2540] tabular-nums">
                  {formatDateTime(claim.expiresAt)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[#697386]">
                  <Clock className="h-3.5 w-3.5 text-[#059669]" strokeWidth={1.75} />
                  Thời lượng còn lại
                </span>
                <span className="font-semibold text-[#067647] tabular-nums">
                  {remainingDays || durationDays} / {durationDays} ngày
                </span>
              </div>
            </div>

            <Button size="lg" onClick={onClose} className="w-full">
              Bắt đầu sử dụng
            </Button>
          </div>
        </div>
      )}

      {/* State 3: VERIFY_REQUIRED */}
      {claim?.status === 'VERIFY_REQUIRED' && (
        <div className="p-6 sm:p-7">
          <div className="flex items-start gap-3 pr-6">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F0EFFF] text-[#635BFF]">
              <ShieldCheck className="h-6 w-6" strokeWidth={1.75} />
            </div>
            <div>
              <ClaimStatusBadge status={claim.status} />
              <h2 className="mt-2 text-lg font-bold tracking-tight text-[#0A2540]">
                Cần xác minh số điện thoại
              </h2>
              <p className="mt-1 text-xs text-[#425466] leading-relaxed">{claim.message}</p>
            </div>
          </div>

          <PhoneVerifyPanel
            claimId={claim.claimId}
            onClaimUpdated={onClaimUpdated}
            onReloadClaim={() => onRefreshClaim(claim.claimId)}
          />

          <div className="mt-4 flex justify-end">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Để sau
            </Button>
          </div>
        </div>
      )}

      {/* State 4: REJECTED (Strict neutral — no reason leak, no retry button) */}
      {claim?.status === 'REJECTED' && (
        <div className="p-7 sm:p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E3E8EE] bg-[#F7FAFC] text-[#425466]">
            <Info className="h-7 w-7" strokeWidth={1.75} />
          </div>
          <div className="mt-4 flex justify-center">
            <ClaimStatusBadge status={claim.status} />
          </div>
          <h2 className="mt-3 text-lg font-bold tracking-tight text-[#0A2540]">
            Thông báo trạng thái dùng thử
          </h2>
          <p className="mt-2 text-sm text-[#0A2540] leading-relaxed">{claim.message}</p>
          <p className="mt-2 text-xs text-[#697386] leading-relaxed">
            Tài khoản của bạn vẫn hoạt động bình thường với đầy đủ các tính năng tiêu chuẩn.
          </p>

          <Button variant="secondary" size="lg" onClick={onClose} className="mt-6 w-full">
            Đã hiểu
          </Button>
        </div>
      )}

      {/* State 5: EXPIRED */}
      {claim?.status === 'EXPIRED' && (
        <div className="p-7 sm:p-8 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#E3E8EE] bg-[#F7FAFC] text-[#697386]">
            <Clock className="h-7 w-7" strokeWidth={1.75} />
          </div>
          <h2 className="mt-4 text-lg font-bold tracking-tight text-[#0A2540]">
            Gói dùng thử đã hết hạn
          </h2>
          <p className="mt-2 text-xs text-[#425466]">
            Thời hạn sử dụng đã kết thúc vào {formatDateTime(claim.expiresAt)}.
          </p>
          <Button variant="secondary" size="lg" onClick={onClose} className="mt-6 w-full">
            Đóng
          </Button>
        </div>
      )}
    </Modal>
  );
}
