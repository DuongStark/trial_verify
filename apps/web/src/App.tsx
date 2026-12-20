import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { DemoBar } from './demo/DemoBar';
import { AuthProvider } from './auth/AuthContext';
import {
  PublicOnly,
  RequireAdmin,
  RequireAuth,
  SmartHomeRedirect,
} from './auth/RouteGuards';
import { AdminCaseDetailPage } from './pages/AdminCaseDetailPage';
import { AdminCasesPage } from './pages/AdminCasesPage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { TrialPage } from './pages/TrialPage';
import { VerifyEmailPage } from './pages/VerifyEmailPage';

function NotFoundPage() {
  return (
    <div className="min-h-screen bg-[#F6F9FC] flex items-center justify-center p-6">
      <div className="stripe-card max-w-md w-full p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#F0EFFF] text-[#635BFF]">
          <Compass className="h-6 w-6" strokeWidth={1.75} />
        </div>
        <h1 className="text-lg font-semibold text-[#0A2540]">Không tìm thấy trang</h1>
        <p className="mt-2 text-sm text-[#425466]">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được thay đổi.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#635BFF] px-4 py-2.5 text-sm font-medium text-white transition hover:bg-[#5449F5]"
        >
          Về trang chủ
        </Link>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <DemoBar />
        <Routes>
          <Route path="/" element={<SmartHomeRedirect />} />

          <Route element={<PublicOnly />}>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
          </Route>

          <Route element={<RequireAuth />}>
            <Route path="/verify-email" element={<VerifyEmailPage />} />
            <Route path="/trial" element={<TrialPage />} />
          </Route>

          <Route element={<RequireAdmin />}>
            <Route path="/admin" element={<AdminDashboardPage />} />
            <Route path="/admin/cases" element={<AdminCasesPage />} />
            <Route path="/admin/cases/:id" element={<AdminCaseDetailPage />} />
          </Route>

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
