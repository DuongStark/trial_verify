import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Lock, Mail } from 'lucide-react';
import { ApiError, extractFieldErrors } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { getDefaultRouteForUser } from '../auth/RouteGuards';
import { AuthSplitLayout } from '../components/layout/AuthSplitLayout';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';

export function LoginPage() {
  const { login, sessionExpired, clearSessionExpired } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});
    clearSessionExpired();
    setSubmitting(true);

    try {
      const profile = await login(email.trim(), password);
      navigate(getDefaultRouteForUser(profile), { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'VALIDATION_ERROR') {
          setFieldErrors(extractFieldErrors(err));
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Đã xảy ra lỗi khi đăng nhập. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Đăng nhập vào VeriTrial"
      subtitle="Đăng nhập để nhận và theo dõi gói dùng thử Premium."
      footer={
        <p className="text-center text-sm text-[#425466]">
          Chưa có tài khoản?{' '}
          <Link
            to="/register"
            className="font-semibold text-[#635BFF] hover:text-[#5449F5] transition"
          >
            Đăng ký ngay
          </Link>
        </p>
      }
    >
      <div className="space-y-4">
        {sessionExpired && (
          <Alert variant="warning" title="Phiên đăng nhập đã hết hạn">
            Vui lòng đăng nhập lại để tiếp tục sử dụng hệ thống.
          </Alert>
        )}

        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="login-email" className="block text-xs font-semibold text-[#0A2540]">
              Email
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#697386]"
                strokeWidth={1.75}
              />
              <input
                id="login-email"
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={fieldErrors.email ? 'login-email-error' : undefined}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@congty.com"
                className={`w-full rounded-lg border bg-white py-2.5 pl-9 pr-3 text-sm text-[#0A2540] placeholder:text-[#94A3B8] shadow-2xs transition focus:outline-none focus:ring-2 ${
                  fieldErrors.email
                    ? 'border-[#DF1B41] focus:border-[#DF1B41] focus:ring-[#DF1B41]/20'
                    : 'border-[#E3E8EE] hover:border-[#CBD5E1] focus:border-[#635BFF] focus:ring-[#635BFF]/20'
                }`}
              />
            </div>
            {fieldErrors.email && (
              <p id="login-email-error" className="mt-1.5 text-xs text-[#DF1B41]">
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-semibold text-[#0A2540]">
              Mật khẩu
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#697386]"
                strokeWidth={1.75}
              />
              <input
                id="login-password"
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Nhập mật khẩu của bạn"
                className={`w-full rounded-lg border bg-white py-2.5 pl-9 pr-10 text-sm text-[#0A2540] placeholder:text-[#94A3B8] shadow-2xs transition focus:outline-none focus:ring-2 ${
                  fieldErrors.password
                    ? 'border-[#DF1B41] focus:border-[#DF1B41] focus:ring-[#DF1B41]/20'
                    : 'border-[#E3E8EE] hover:border-[#CBD5E1] focus:border-[#635BFF] focus:ring-[#635BFF]/20'
                }`}
              />
              <button
                type="button"
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-[#697386] hover:text-[#0A2540] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
            {fieldErrors.password && (
              <p id="login-password-error" className="mt-1.5 text-xs text-[#DF1B41]">
                {fieldErrors.password}
              </p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            className="w-full mt-2"
            icon={<ArrowRight className="h-4 w-4" strokeWidth={1.75} />}
          >
            Đăng nhập
          </Button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
