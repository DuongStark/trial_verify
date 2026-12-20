import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  Loader2,
  LogOut,
  RefreshCw,
  Shield,
  Sparkles,
} from 'lucide-react';
import { ApiError } from '../api/client';
import { trialsApi } from '../api/endpoints';
import { useAuth } from '../auth/AuthContext';
import { ClaimResultModal } from '../components/trial/ClaimResultModal';
import { PhoneVerifyPanel } from '../components/trial/PhoneVerifyPanel';
import { Alert } from '../components/ui/Alert';
import { Badge, ClaimStatusBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import type { Campaign, TrialClaim } from '../types/api';
import { getVisitorId } from '../utils/fingerprint';
import { calcRemainingDays, formatDateTime, formatShortId } from '../utils/format';
import { createIdempotencyManager } from '../utils/idempotency';

const MAX_POLL_ATTEMPTS = 60;

interface TrialPageProps {
  pollIntervalMs?: number;
}

export function TrialPage({ pollIntervalMs = 3000 }: TrialPageProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [claims, setClaims] = useState<TrialClaim[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [visitorId, setVisitorId] = useState<string | undefined>(undefined);

  const [claiming, setClaiming] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pollTimedOut, setPollTimedOut] = useState(false);

  const idempotencyRef = useRef(createIdempotencyManager());
  const pollCountRef = useRef(0);

  const loadData = useCallback(async () => {
    setErrorMessage(null);
    try {
      const [campaignList, claimList] = await Promise.all([
        trialsApi.listCampaigns(),
        trialsApi.listClaims(),
      ]);
      setCampaigns(campaignList);
      setClaims(claimList);
      setLoadFailed(false);
    } catch (err) {
      setLoadFailed(true);
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể tải thông tin gói dùng thử.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
    void getVisitorId().then((id) => setVisitorId(id));
  }, [loadData]);

  const activeCampaign = useMemo(
    () => campaigns.find((c) => c.active) ?? campaigns[0] ?? null,
    [campaigns],
  );

  const latestClaim = useMemo(() => {
    if (claims.length === 0) return null;
    if (activeCampaign) {
      const forCampaign = claims.find((c) => c.campaignId === activeCampaign.campaignId);
      if (forCampaign) return forCampaign;
    }
    return claims[0];
  }, [claims, activeCampaign]);

  const upsertClaim = useCallback((updated: TrialClaim) => {
    setClaims((prev) => {
      const idx = prev.findIndex((c) => c.claimId === updated.claimId);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const refreshSingleClaim = useCallback(
    async (claimId: string) => {
      try {
        const fresh = await trialsApi.getClaim(claimId);
        upsertClaim(fresh);
        if (fresh.status !== 'PENDING_RISK_CHECK') {
          setPollTimedOut(false);
        }
      } catch (err) {
        if (err instanceof ApiError) {
          setErrorMessage(err.message);
        }
      }
    },
    [upsertClaim],
  );

  useEffect(() => {
    if (!latestClaim || latestClaim.status !== 'PENDING_RISK_CHECK') {
      pollCountRef.current = 0;
      setPollTimedOut(false);
      return;
    }

    let cancelled = false;
    const timer = window.setInterval(async () => {
      if (cancelled) return;
      pollCountRef.current += 1;
      if (pollCountRef.current > MAX_POLL_ATTEMPTS) {
        setPollTimedOut(true);
        window.clearInterval(timer);
        return;
      }
      try {
        const fresh = await trialsApi.getClaim(latestClaim.claimId);
        if (!cancelled) {
          upsertClaim(fresh);
          if (fresh.status !== 'PENDING_RISK_CHECK') {
            window.clearInterval(timer);
          }
        }
      } catch {
        // Keep polling on transient failures until max attempts
      }
    }, pollIntervalMs);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [latestClaim?.claimId, latestClaim?.status, pollIntervalMs, upsertClaim]);

  const handleClaim = async () => {
    if (!activeCampaign) return;
    setErrorMessage(null);
    setClaiming(true);
    setModalOpen(true);

    const key = idempotencyRef.current.getOrCreateKey();
    try {
      const currentVisitorId = visitorId ?? (await getVisitorId());
      const body: { campaignId: string; visitorId?: string } = {
        campaignId: activeCampaign.campaignId,
      };
      if (currentVisitorId) {
        body.visitorId = currentVisitorId;
      }
      const created = await trialsApi.createClaim(body, key);
      idempotencyRef.current.clear();
      upsertClaim(created);
    } catch (err) {
      setModalOpen(false);
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_NOT_VERIFIED') {
          idempotencyRef.current.clear();
          navigate('/verify-email');
          return;
        }
        if (err.code === 'TRIAL_ALREADY_CLAIMED') {
          idempotencyRef.current.clear();
          await loadData();
        } else if (err.status >= 400 && err.status < 500) {
          idempotencyRef.current.clear();
        }
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể gửi yêu cầu dùng thử. Vui lòng thử lại.');
      }
    } finally {
      setClaiming(false);
    }
  };

  const campaignName = (campaignId: string) =>
    campaigns.find((c) => c.campaignId === campaignId)?.name ?? campaignId;

  const remainingDays = calcRemainingDays(latestClaim?.expiresAt);
  const durationDays = activeCampaign?.durationDays ?? 7;
  const progressPct = Math.min(100, Math.max(0, Math.round((remainingDays / durationDays) * 100)));

  return (
    <div className="min-h-screen bg-[#F6F9FC] flex flex-col">
      {/* Top Stripe Header */}
      <header className="sticky top-0 z-20 border-b border-[#E3E8EE] bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/assets/brand-mark.png"
              alt="VeriTrial"
              className="h-8 w-8 rounded-lg object-cover border border-[#E3E8EE]"
            />
            <div>
              <span className="text-base font-bold tracking-tight text-[#0A2540]">VeriTrial</span>
              <span className="ml-2 hidden sm:inline-block rounded-full bg-[#F0EFFF] px-2 py-0.5 text-[11px] font-medium text-[#635BFF]">
                Cổng khách hàng
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {user?.role === 'ADMIN' && (
              <Link
                to="/admin"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#D9D6FE] bg-[#F0EFFF] px-3 py-1.5 text-xs font-semibold text-[#5449F5] transition hover:bg-[#E5E2FF]"
              >
                <Shield className="h-3.5 w-3.5" strokeWidth={1.75} />
                Trang quản trị
              </Link>
            )}
            <div className="hidden md:flex items-center gap-2 rounded-lg border border-[#E3E8EE] bg-[#F7FAFC] px-3 py-1.5">
              <span className="text-xs font-medium text-[#0A2540]">{user?.email}</span>
              {user?.emailVerified && <Badge variant="success">Đã xác minh</Badge>}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              aria-label="Đăng xuất"
              icon={<LogOut className="h-4 w-4" strokeWidth={1.75} />}
            >
              <span className="hidden sm:inline">Đăng xuất</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#0A2540]">
              Gói dùng thử Premium
            </h1>
            <p className="mt-1 text-sm text-[#425466]">
              Kích hoạt trải nghiệm đầy đủ tính năng và theo dõi trạng thái ngay tại đây.
            </p>
          </div>
        </div>

        {errorMessage && !loadFailed && <Alert variant="error">{errorMessage}</Alert>}

        {loading ? (
          <Card className="p-10 flex items-center justify-center gap-3 text-sm text-[#425466]">
            <Loader2 className="h-5 w-5 animate-spin text-[#635BFF]" strokeWidth={1.75} />
            Đang tải trạng thái gói dùng thử...
          </Card>
        ) : loadFailed ? (
          <Card className="p-8 sm:p-10 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[#FECACA] bg-[#FEF2F2] text-[#C81E1E]">
              <AlertCircle className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#0A2540]">
              Chưa tải được thông tin gói dùng thử
            </h2>
            <p className="mt-1 text-sm text-[#425466]">
              {errorMessage ?? 'Vui lòng thử lại sau ít phút.'}
            </p>
            <Button
              variant="secondary"
              className="mt-5"
              onClick={() => {
                setLoading(true);
                void loadData();
              }}
              icon={<RefreshCw className="h-4 w-4" strokeWidth={1.75} />}
            >
              Thử tải lại
            </Button>
          </Card>
        ) : !latestClaim && !activeCampaign ? (
          <Card className="p-8 sm:p-10 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#F0EFFF] text-[#635BFF]">
              <Clock className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <h2 className="mt-4 text-base font-semibold text-[#0A2540]">
              Hiện chưa có chương trình dùng thử nào
            </h2>
            <p className="mt-1 text-sm text-[#425466]">
              Khi có chương trình mới, bạn sẽ nhận được ngay tại trang này.
            </p>
          </Card>
        ) : !latestClaim ? (
          /* Unclaimed Hero Campaign Card */
          <Card className="overflow-hidden">
            <div className="grid md:grid-cols-12">
              <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between">
                <div>
                  <Badge variant="indigo">
                    <Sparkles className="h-3 w-3" strokeWidth={2} />
                    Miễn phí {durationDays} ngày
                  </Badge>
                  <h2 className="mt-3 text-xl font-bold tracking-tight text-[#0A2540]">
                    {activeCampaign?.name ?? 'Gói dùng thử Premium 7 ngày'}
                  </h2>
                  <p className="mt-2 text-sm text-[#425466] leading-relaxed">
                    Mở khóa toàn bộ tính năng nâng cao trong {durationDays} ngày liên tục mà không
                    cần thẻ thanh toán. Hệ thống thẩm định tự động chỉ trong vài giây.
                  </p>

                  <ul className="mt-5 space-y-2.5 text-sm text-[#0A2540]">
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2
                        className="h-4 w-4 text-[#059669] shrink-0"
                        strokeWidth={1.75}
                      />
                      Kích hoạt tự động ngay sau khi kiểm tra hợp lệ
                    </li>
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2
                        className="h-4 w-4 text-[#059669] shrink-0"
                        strokeWidth={1.75}
                      />
                      Tự động hết hạn sau {durationDays} ngày, không phát sinh phí ẩn
                    </li>
                    <li className="flex items-center gap-2.5">
                      <CheckCircle2
                        className="h-4 w-4 text-[#059669] shrink-0"
                        strokeWidth={1.75}
                      />
                      Bảo vệ công bằng cho mọi tài khoản người dùng thật
                    </li>
                  </ul>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <Button
                    size="lg"
                    loading={claiming}
                    disabled={!activeCampaign}
                    onClick={handleClaim}
                    icon={<Sparkles className="h-4 w-4" strokeWidth={1.75} />}
                  >
                    Nhận gói dùng thử {durationDays} ngày
                  </Button>
                </div>
              </div>

              <div className="md:col-span-5 bg-[#F7FAFC] border-t md:border-t-0 md:border-l border-[#E3E8EE] p-5 flex items-center justify-center">
                <img
                  src="/assets/trial-premium-card.png"
                  alt="Gói dùng thử Premium"
                  className="w-full h-56 md:h-full max-h-72 object-cover rounded-xl border border-[#E3E8EE]"
                />
              </div>
            </div>
          </Card>
        ) : (
          /* Claim Status Card */
          <Card className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[#E3E8EE]">
              <div>
                <p className="text-xs font-medium text-[#697386]">
                  {campaignName(latestClaim.campaignId)}
                </p>
                <h2 className="mt-1 text-lg font-bold text-[#0A2540]">
                  Trạng thái gói dùng thử của bạn
                </h2>
              </div>
              <ClaimStatusBadge status={latestClaim.status} />
            </div>

            {latestClaim.status === 'PENDING_RISK_CHECK' && (
              <div className="mt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-5">
                <div className="flex items-start gap-3">
                  <Loader2
                    className="mt-0.5 h-5 w-5 animate-spin text-[#B45309] shrink-0"
                    strokeWidth={1.75}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#78350F]">
                      Đang kiểm tra điều kiện dùng thử
                    </p>
                    <p className="mt-1 text-xs text-[#92400E]">
                      {pollTimedOut
                        ? 'Việc kiểm tra lâu hơn thường lệ. Bạn có thể bấm "Kiểm tra lại" hoặc quay lại sau ít phút.'
                        : 'Trang sẽ tự cập nhật khi có kết quả, thường chỉ sau vài giây.'}
                    </p>
                  </div>
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => refreshSingleClaim(latestClaim.claimId)}
                  icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
                >
                  Kiểm tra lại
                </Button>
              </div>
            )}

            {latestClaim.status === 'VERIFY_REQUIRED' && (
              <div className="mt-1">
                {!modalOpen && (
                  <PhoneVerifyPanel
                    claimId={latestClaim.claimId}
                    onClaimUpdated={upsertClaim}
                    onReloadClaim={() => refreshSingleClaim(latestClaim.claimId)}
                  />
                )}
              </div>
            )}

            {latestClaim.status === 'ACTIVE' && (
              <div className="mt-6 space-y-5">
                <div className="rounded-xl border border-[#A7F3D0] bg-[#ECFDF5] p-5 flex items-start gap-3">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 text-[#059669] shrink-0"
                    strokeWidth={1.75}
                  />
                  <div>
                    <p className="text-sm font-semibold text-[#064E3B]">
                      Đang dùng thử đến {formatDateTime(latestClaim.expiresAt)}
                    </p>
                    <p className="mt-1 text-xs text-[#065F46]">
                      Bạn có thể dùng toàn bộ tính năng Premium đến hết thời hạn.
                    </p>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs text-[#425466] mb-1.5">
                    <span>Thời gian sử dụng còn lại</span>
                    <span className="font-semibold text-[#0A2540] tabular-nums">
                      Còn {remainingDays} / {durationDays} ngày
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[#EFF3F9] overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#635BFF] transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </div>
            )}

            {latestClaim.status === 'EXPIRED' && (
              <div className="mt-6 rounded-xl border border-[#E3E8EE] bg-[#F7FAFC] p-5 flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 text-[#697386] shrink-0" strokeWidth={1.75} />
                <div>
                  <p className="text-sm font-semibold text-[#0A2540]">Đã hết hạn</p>
                  <p className="mt-1 text-xs text-[#425466]">
                    Thời hạn dùng thử kết thúc vào {formatDateTime(latestClaim.expiresAt)}. Tài
                    khoản của bạn vẫn tiếp tục sử dụng bình thường ở gói tiêu chuẩn.
                  </p>
                </div>
              </div>
            )}

            {latestClaim.status === 'REJECTED' && (
              <div className="mt-6 rounded-xl border border-[#E3E8EE] bg-[#F7FAFC] p-5 flex items-start gap-3">
                <Info className="mt-0.5 h-5 w-5 text-[#425466] shrink-0" strokeWidth={1.75} />
                <div>
                  <p className="text-sm font-medium text-[#0A2540]">{latestClaim.message}</p>
                </div>
              </div>
            )}
          </Card>
        )}

        {/* Claim History */}
        {claims.length > 0 && (
          <Card>
            <CardHeader
              title="Lịch sử yêu cầu dùng thử"
              subtitle="Danh sách các yêu cầu đã gửi gần nhất từ tài khoản của bạn"
            />
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#E3E8EE] bg-[#F7FAFC] text-xs font-semibold text-[#697386]">
                    <th className="px-5 py-3">Mã yêu cầu</th>
                    <th className="px-5 py-3">Chiến dịch</th>
                    <th className="px-5 py-3">Thời điểm gửi</th>
                    <th className="px-5 py-3">Trạng thái</th>
                    <th className="px-5 py-3">Hết hạn</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E3E8EE]">
                  {claims.map((claim) => (
                    <tr key={claim.claimId} className="hover:bg-[#F7FAFC]/70 transition">
                      <td className="px-5 py-3.5 font-mono text-xs text-[#0A2540]">
                        {formatShortId(claim.claimId)}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-medium text-[#0A2540]">
                        {campaignName(claim.campaignId)}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#425466] tabular-nums">
                        {formatDateTime(claim.requestedAt)}
                      </td>
                      <td className="px-5 py-3.5">
                        <ClaimStatusBadge status={claim.status} />
                      </td>
                      <td className="px-5 py-3.5 text-xs text-[#425466] tabular-nums">
                        {formatDateTime(claim.expiresAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="sm:hidden divide-y divide-[#E3E8EE]">
              {claims.map((claim) => (
                <li key={claim.claimId} className="px-5 py-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-[#0A2540]">
                      {campaignName(claim.campaignId)}
                    </span>
                    <ClaimStatusBadge status={claim.status} />
                  </div>
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                    <dt className="text-[#697386]">Thời điểm gửi</dt>
                    <dd className="text-right text-[#425466] tabular-nums">
                      {formatDateTime(claim.requestedAt)}
                    </dd>
                    <dt className="text-[#697386]">Hết hạn</dt>
                    <dd className="text-right text-[#425466] tabular-nums">
                      {formatDateTime(claim.expiresAt)}
                    </dd>
                  </dl>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {/* Claim Result Popup */}
        <ClaimResultModal
          open={modalOpen}
          submitting={claiming}
          claim={latestClaim}
          durationDays={durationDays}
          campaignName={latestClaim ? campaignName(latestClaim.campaignId) : ''}
          pollTimedOut={pollTimedOut}
          onClose={() => setModalOpen(false)}
          onRefreshClaim={refreshSingleClaim}
          onClaimUpdated={upsertClaim}
        />
      </main>
    </div>
  );
}
