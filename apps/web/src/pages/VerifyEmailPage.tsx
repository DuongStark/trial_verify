import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ExternalLink, LogOut, MailCheck, RefreshCw } from 'lucide-react';
import { ApiError } from '../api/client';
import { authApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { OtpInput } from '../components/ui/OtpInput';
import { DEV_MAILBOX_LABEL, DEV_MAILBOX_URL, SHOW_DEV_MAILBOX } from '../utils/devMailbox';

export function VerifyEmailPage() {
  const { user, refreshMe, logout } = useAuth();
  const navigate = useNavigate();

  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (user?.emailVerified) {
    return <Navigate to={user.role === 'ADMIN' ? '/admin' : '/trial'} replace />;
  }

  const handleVerify = async (e?: FormEvent) => {
    e?.preventDefault();
    if (code.length !== 6) {
      setErrorMessage('Vui lòng nhập đủ 6 chữ số của mã xác minh.');
      return;
    }

    setErrorMessage(null);
    setInfoMessage(null);
    setSubmitting(true);
    try {
      await authApi.verifyEmail(code);
      const updated = await refreshMe();
      navigate(updated?.role === 'ADMIN' ? '/admin' : '/trial', { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_ALREADY_VERIFIED') {
          await refreshMe();
          navigate('/trial', { replace: true });
          return;
        }
        if (err.code === 'TOO_MANY_ATTEMPTS') {
          setCode('');
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể xác minh mã. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    setErrorMessage(null);
    setInfoMessage(null);
    setResending(true);
    try {
      await authApi.resendEmailCode();
      setCooldown(60);
      setCode('');
      setInfoMessage('Đã gửi lại mã xác minh 6 chữ số đến hộp thư của bạn.');
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'RESEND_TOO_SOON') {
          setCooldown(60);
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể gửi lại mã lúc này.');
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F9FC] flex flex-col">
      <header className="border-b border-[#E3E8EE] bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <img
              src="/assets/brand-mark.png"
              alt="VeriTrial"
              className="h-8 w-8 rounded-lg object-cover border border-[#E3E8EE]"
            />
            <span className="text-base font-bold tracking-tight text-[#0A2540]">VeriTrial</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={logout}
            icon={<LogOut className="h-4 w-4" strokeWidth={1.75} />}
          >
            Đăng xuất
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <Card className="w-full max-w-md p-8">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#F0EFFF] text-[#635BFF]">
            <MailCheck className="h-5 w-5" strokeWidth={1.75} />
          </div>

          <h1 className="mt-5 text-xl font-bold tracking-tight text-[#0A2540]">
            Xác minh địa chỉ email
          </h1>
          <p className="mt-2 text-sm text-[#425466] leading-relaxed">
            Nhập mã gồm 6 chữ số đã được gửi tới{' '}
            <span className="font-semibold text-[#0A2540]">{user?.email}</span>. Mã có hiệu lực
            trong 10 phút.
          </p>

          <div className="mt-5 space-y-4">
            {errorMessage && <Alert variant="error">{errorMessage}</Alert>}
            {infoMessage && <Alert variant="success">{infoMessage}</Alert>}

            <form onSubmit={handleVerify} className="space-y-5">
              <OtpInput
                value={code}
                onChange={setCode}
                disabled={submitting}
                error={undefined}
              />

              <Button
                type="submit"
                size="lg"
                loading={submitting}
                disabled={code.length !== 6}
                className="w-full"
              >
                Xác minh email
              </Button>
            </form>

            <div className="flex items-center justify-between pt-2 border-t border-[#E3E8EE]">
              <span className="text-xs text-[#697386]">Chưa nhận được mã?</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={resending}
                disabled={cooldown > 0}
                onClick={handleResend}
                icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
              >
                {cooldown > 0 ? (
                  <span className="tabular-nums">Gửi lại sau {cooldown}s</span>
                ) : (
                  'Gửi lại mã'
                )}
              </Button>
            </div>

            {SHOW_DEV_MAILBOX && (
              <Alert variant="info" title="Môi trường thử nghiệm (Mailpit)">
                Mở hộp thư nội bộ tại{' '}
                <a
                  href={DEV_MAILBOX_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-semibold underline hover:text-[#0A2540]"
                >
                  {DEV_MAILBOX_LABEL}
                  <ExternalLink className="h-3 w-3" strokeWidth={1.75} />
                </a>{' '}
                để lấy mã xác minh 6 chữ số.
              </Alert>
            )}
          </div>
        </Card>
      </main>
    </div>
  );
}
