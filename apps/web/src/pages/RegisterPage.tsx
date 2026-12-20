import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Mail, UserPlus } from 'lucide-react';
import { ApiError, extractFieldErrors } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { AuthSplitLayout } from '../components/layout/AuthSplitLayout';
import { Alert } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';

export function RegisterPage() {
  const { registerAndLogin } = useAuth();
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
    setSubmitting(true);

    try {
      const profile = await registerAndLogin(email.trim(), password);
      if (!profile.emailVerified) {
        navigate('/verify-email', { replace: true });
      } else {
        navigate('/trial', { replace: true });
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'VALIDATION_ERROR') {
          setFieldErrors(extractFieldErrors(err));
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể hoàn tất đăng ký. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthSplitLayout
      title="Tạo tài khoản mới"
      subtitle="Sử dụng email thật để nhận mã xác minh 6 chữ số và kích hoạt gói dùng thử 7 ngày."
      footer={
        <p className="text-center text-sm text-[#425466]">
          Đã có tài khoản?{' '}
          <Link
            to="/login"
            className="font-semibold text-[#635BFF] hover:text-[#5449F5] transition"
          >
            Đăng nhập
          </Link>
        </p>
      }
    >
      <div className="space-y-4">
        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="register-email" className="block text-xs font-semibold text-[#0A2540]">
              Email
            </label>
            <div className="relative mt-1.5">
              <Mail
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#697386]"
                strokeWidth={1.75}
              />
              <input
                id="register-email"
                aria-invalid={fieldErrors.email ? true : undefined}
                aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="an.nguyen@gmail.com"
                className={`w-full rounded-lg border bg-white py-2.5 pl-9 pr-3 text-sm text-[#0A2540] placeholder:text-[#94A3B8] shadow-2xs transition focus:outline-none focus:ring-2 ${
                  fieldErrors.email
                    ? 'border-[#DF1B41] focus:border-[#DF1B41] focus:ring-[#DF1B41]/20'
                    : 'border-[#E3E8EE] hover:border-[#CBD5E1] focus:border-[#635BFF] focus:ring-[#635BFF]/20'
                }`}
              />
            </div>
            {fieldErrors.email ? (
              <p id="register-email-error" className="mt-1.5 text-xs text-[#DF1B41]">
                {fieldErrors.email}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-[#697386]">
                Hệ thống không chấp nhận địa chỉ email tạm thời (tempmail).
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="register-password"
              className="block text-xs font-semibold text-[#0A2540]"
            >
              Mật khẩu
            </label>
            <div className="relative mt-1.5">
              <Lock
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#697386]"
                strokeWidth={1.75}
              />
              <input
                id="register-password"
                aria-invalid={fieldErrors.password ? true : undefined}
                aria-describedby={fieldErrors.password ? 'register-password-error' : undefined}
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Tối thiểu 8 ký tự"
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
            {fieldErrors.password ? (
              <p id="register-password-error" className="mt-1.5 text-xs text-[#DF1B41]">
                {fieldErrors.password}
              </p>
            ) : (
              <p className="mt-1.5 text-xs text-[#697386]">Độ dài từ 8 đến 72 ký tự.</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            loading={submitting}
            className="w-full mt-2"
            icon={<UserPlus className="h-4 w-4" strokeWidth={1.75} />}
          >
            Tạo tài khoản
          </Button>
        </form>
      </div>
    </AuthSplitLayout>
  );
}
