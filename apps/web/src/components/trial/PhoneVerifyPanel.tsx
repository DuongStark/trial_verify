import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Phone, RefreshCw, ShieldCheck } from 'lucide-react';
import { ApiError, extractFieldErrors } from '../../api/client';
import { trialsApi } from '../../api/endpoints';
import type { TrialClaim } from '../../types/api';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { OtpInput } from '../ui/OtpInput';

interface PhoneVerifyPanelProps {
  claimId: string;
  onClaimUpdated: (claim: TrialClaim) => void;
  onReloadClaim: () => Promise<void>;
}

export function PhoneVerifyPanel({
  claimId,
  onClaimUpdated,
  onReloadClaim,
}: PhoneVerifyPanelProps) {
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [submittedPhone, setSubmittedPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [sendingPhone, setSendingPhone] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const sendCode = async (targetPhone: string) => {
    setErrorMessage(null);
    setInfoMessage(null);
    setFieldErrors({});
    setSendingPhone(true);
    try {
      const res = await trialsApi.requestPhoneCode(claimId, targetPhone.trim());
      setSubmittedPhone(res.phoneNumber);
      setCooldown(res.resendAfterSeconds || 60);
      setStep('otp');
      setOtpCode('');
      setInfoMessage('Mã xác minh SMS 6 chữ số đã được gửi. Mã có hiệu lực trong 10 phút.');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'VALIDATION_ERROR') {
          setFieldErrors(extractFieldErrors(err));
        }
        if (err.code === 'CLAIM_NOT_AWAITING_VERIFICATION') {
          await onReloadClaim();
          return;
        }
        if (err.code === 'RESEND_TOO_SOON') {
          setCooldown(60);
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể gửi mã SMS. Vui lòng thử lại sau.');
      }
    } finally {
      setSendingPhone(false);
    }
  };

  const handlePhoneSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await sendCode(phoneNumber);
  };

  const handleVerifySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (otpCode.length !== 6) {
      setErrorMessage('Vui lòng nhập đủ 6 chữ số của mã SMS.');
      return;
    }

    setErrorMessage(null);
    setInfoMessage(null);
    setVerifyingOtp(true);
    try {
      const updatedClaim = await trialsApi.verifyPhoneCode(claimId, otpCode);
      onClaimUpdated(updatedClaim);
    } catch (err) {
      if (err instanceof ApiError) {
        if (
          err.code === 'TOO_MANY_ATTEMPTS' ||
          err.code === 'CLAIM_NOT_AWAITING_VERIFICATION'
        ) {
          await onReloadClaim();
          return;
        }
        if (err.code === 'INVALID_CODE') {
          const remaining = err.details?.[0]?.remainingAttempts;
          const suffix =
            typeof remaining === 'number' ? ` (còn ${remaining} lần thử)` : '';
          setErrorMessage(`${err.message}${suffix}`);
          return;
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể xác minh mã SMS. Vui lòng thử lại.');
      }
    } finally {
      setVerifyingOtp(false);
    }
  };

  return (
    <div className="mt-5 rounded-xl border border-[#E3E8EE] bg-[#F7FAFC] p-5 space-y-4">
      <div className="flex items-start gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[#F0EFFF] text-[#635BFF]">
          <ShieldCheck className="h-5 w-5" strokeWidth={1.75} />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-[#0A2540]">
            Bước bổ sung: Xác minh số điện thoại
          </h3>
          <p className="mt-0.5 text-xs text-[#425466]">
            Hoàn tất xác minh bằng mã OTP 6 chữ số để kích hoạt ngay gói dùng thử.
          </p>
        </div>
      </div>

      {errorMessage && <Alert variant="error">{errorMessage}</Alert>}
      {infoMessage && <Alert variant="success">{infoMessage}</Alert>}

      {step === 'phone' ? (
        <form onSubmit={handlePhoneSubmit} className="space-y-3" noValidate>
          <div>
            <label
              htmlFor="trial-phone-input"
              className="block text-xs font-semibold text-[#0A2540]"
            >
              Số điện thoại Việt Nam
            </label>
            <div className="relative mt-1.5">
              <Phone
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#697386]"
                strokeWidth={1.75}
              />
              <input
                id="trial-phone-input"
                type="tel"
                required
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                placeholder="0912345678 hoặc +84912345678"
                className={`w-full rounded-lg border bg-white py-2.5 pl-9 pr-3 text-sm text-[#0A2540] placeholder:text-[#94A3B8] shadow-2xs transition focus:outline-none focus:ring-2 ${
                  fieldErrors.phoneNumber
                    ? 'border-[#DF1B41] focus:border-[#DF1B41] focus:ring-[#DF1B41]/20'
                    : 'border-[#E3E8EE] hover:border-[#CBD5E1] focus:border-[#635BFF] focus:ring-[#635BFF]/20'
                }`}
              />
            </div>
            {fieldErrors.phoneNumber && (
              <p className="mt-1 text-xs text-[#DF1B41]">{fieldErrors.phoneNumber}</p>
            )}
          </div>

          <Button type="submit" loading={sendingPhone} className="w-full sm:w-auto">
            Gửi mã xác minh
          </Button>
        </form>
      ) : (
        <form onSubmit={handleVerifySubmit} className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#425466]">
            <span>
              Nhập mã SMS gửi tới{' '}
              <span className="font-mono font-semibold text-[#0A2540]">{submittedPhone}</span>
            </span>
            <button
              type="button"
              onClick={() => {
                setStep('phone');
                setErrorMessage(null);
              }}
              className="font-medium text-[#635BFF] hover:text-[#5449F5] cursor-pointer"
            >
              Đổi số điện thoại
            </button>
          </div>

          <OtpInput value={otpCode} onChange={setOtpCode} disabled={verifyingOtp} />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Button type="submit" loading={verifyingOtp} disabled={otpCode.length !== 6}>
              Xác nhận mã SMS
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              loading={sendingPhone}
              disabled={cooldown > 0}
              onClick={() => sendCode(submittedPhone || phoneNumber)}
              icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
            >
              {cooldown > 0 ? (
                <span className="tabular-nums">Gửi lại sau {cooldown}s</span>
              ) : (
                'Gửi lại mã'
              )}
            </Button>
          </div>

          <Alert variant="info" title="SMS giả lập trong môi trường dev">
            Xem mã trong Mailpit tại{' '}
            <a
              href="http://127.0.0.1:8025"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold underline hover:text-[#0A2540]"
            >
              127.0.0.1:8025
              <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
            </a>{' '}
            (thư có tiêu đề <span className="font-mono">[SMS giả lập]</span>).
          </Alert>
        </form>
      )}
    </div>
  );
}
