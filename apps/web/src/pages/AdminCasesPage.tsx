import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Filter, Loader2, RefreshCw, RotateCcw, Users } from 'lucide-react';
import { ApiError } from '../api/client';
import { adminApi, type CaseFilters } from '../api/endpoints';
import { AdminLayout } from '../components/layout/AdminLayout';
import { Alert } from '../components/ui/Alert';
import {
  Badge,
  CaseStatusBadge,
  EnrichmentBadge,
  SeverityBadge,
} from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { CopyButton } from '../components/ui/CopyButton';
import type { CaseSeverity, CaseStatus, CaseType, FraudCase } from '../types/api';
import { formatDateTime, formatShortId } from '../utils/format';
import { CASE_TYPE_LABELS, translateReason } from '../utils/reasons';

const PAGE_LIMIT = 20;

const VALID_SEVERITIES: CaseSeverity[] = ['P1', 'P2', 'P3'];
const VALID_STATUSES: CaseStatus[] = ['OPEN', 'CLOSED'];
const VALID_TYPES: CaseType[] = [
  'AUTO_REJECT',
  'PHONE_VERIFICATION_FAILED',
  'PHONE_VERIFIED',
];

export function AdminCasesPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawSeverity = searchParams.get('severity') as CaseSeverity | null;
  const rawStatus = searchParams.get('status') as CaseStatus | null;
  const rawType = searchParams.get('type') as CaseType | null;
  const rawOffset = Number.parseInt(searchParams.get('offset') ?? '0', 10);

  const severity = rawSeverity && VALID_SEVERITIES.includes(rawSeverity) ? rawSeverity : undefined;
  const status = rawStatus && VALID_STATUSES.includes(rawStatus) ? rawStatus : undefined;
  const type = rawType && VALID_TYPES.includes(rawType) ? rawType : undefined;
  const offset = Number.isFinite(rawOffset) && rawOffset >= 0 ? rawOffset : 0;

  const [items, setItems] = useState<FraudCase[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fetchCases = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    const filters: CaseFilters = {
      limit: PAGE_LIMIT,
      offset,
      ...(severity ? { severity } : {}),
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
    };
    try {
      const res = await adminApi.listCases(filters);
      setItems(res.items);
      setTotal(res.total);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể tải danh sách hồ sơ gian lận.');
      }
    } finally {
      setLoading(false);
    }
  }, [severity, status, type, offset]);

  useEffect(() => {
    void fetchCases();
  }, [fetchCases]);

  const updateFilter = (patch: Partial<Record<'status' | 'severity' | 'type' | 'offset', string | undefined>>) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, val] of Object.entries(patch)) {
      if (val) next.set(key, val);
      else next.delete(key);
    }
    if (!('offset' in patch)) {
      next.delete('offset');
    }
    setSearchParams(next);
  };

  const resetFilters = () => {
    setSearchParams({});
  };

  const hasFilters = Boolean(status || severity || type);
  const rangeStart = total === 0 ? 0 : offset + 1;
  const rangeEnd = Math.min(offset + items.length, total);

  return (
    <AdminLayout
      title="Hồ sơ gian lận"
      subtitle="Hàng đợi ưu tiên P1 trước — bấm vào bất kỳ hồ sơ nào để mở bàn điều tra và đồ thị"
      actions={
        <Button
          variant="secondary"
          size="sm"
          loading={loading}
          onClick={fetchCases}
          icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
        >
          Làm mới
        </Button>
      }
    >
      <div className="space-y-5">
        {/* Stripe Radar Filter Toolbar */}
        <Card className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            {/* Status Segmented Tabs */}
            <div className="inline-flex rounded-lg border border-[#E3E8EE] bg-[#F7FAFC] p-1">
              {[
                { value: undefined, label: 'Tất cả' },
                { value: 'OPEN', label: 'Đang mở' },
                { value: 'CLOSED', label: 'Đã đóng' },
              ].map((tab) => {
                const active = status === tab.value;
                return (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={() => updateFilter({ status: tab.value })}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                      active
                        ? 'bg-white text-[#0A2540] shadow-2xs border border-[#E3E8EE]'
                        : 'text-[#425466] hover:text-[#0A2540]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Severity Pills + Case Type Select */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-[#697386]" strokeWidth={1.75} />
                {VALID_SEVERITIES.map((sev) => {
                  const active = severity === sev;
                  return (
                    <button
                      key={sev}
                      type="button"
                      onClick={() => updateFilter({ severity: active ? undefined : sev })}
                      className={`rounded-full border px-2.5 py-1 font-mono text-xs font-semibold transition cursor-pointer ${
                        active
                          ? 'border-[#635BFF] bg-[#F0EFFF] text-[#5449F5]'
                          : 'border-[#E3E8EE] bg-white text-[#425466] hover:border-[#CBD5E1]'
                      }`}
                    >
                      {sev}
                    </button>
                  );
                })}
              </div>

              <select
                aria-label="Lọc theo loại hồ sơ"
                value={type ?? ''}
                onChange={(e) => updateFilter({ type: e.target.value || undefined })}
                className="rounded-lg border border-[#E3E8EE] bg-white px-3 py-1.5 text-xs font-medium text-[#0A2540] focus:border-[#635BFF] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/20"
              >
                <option value="">Mọi loại hồ sơ</option>
                {VALID_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {CASE_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>

              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={resetFilters}
                  icon={<RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />}
                >
                  Đặt lại
                </Button>
              )}
            </div>
          </div>
        </Card>

        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}

        {/* Case Queue Table */}
        <Card className="overflow-hidden">
          {loading ? (
            <div className="p-12 flex items-center justify-center gap-3 text-sm text-[#425466]">
              <Loader2 className="h-5 w-5 animate-spin text-[#635BFF]" strokeWidth={1.75} />
              Đang tải danh sách hồ sơ...
            </div>
          ) : items.length === 0 ? (
            <div className="py-12 px-6 text-center">
              <img
                src="/assets/empty-cases-clear.png"
                alt="Không có hồ sơ gian lận nào khớp bộ lọc"
                className="mx-auto h-40 w-52 object-contain rounded-xl"
              />
              <h2 className="mt-4 text-base font-semibold text-[#0A2540]">
                Không tìm thấy hồ sơ nào
              </h2>
              <p className="mt-1 text-xs text-[#697386]">
                {hasFilters
                  ? 'Thử bỏ bớt bộ lọc để xem toàn bộ hồ sơ trong hệ thống.'
                  : 'Hệ thống hiện chưa ghi nhận hồ sơ gian lận nào.'}
              </p>
              {hasFilters && (
                <Button variant="secondary" size="sm" onClick={resetFilters} className="mt-4">
                  Xóa bộ lọc
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E3E8EE] bg-[#F7FAFC] text-xs font-semibold text-[#697386]">
                      <th className="px-4 py-3">Ưu tiên</th>
                      <th className="px-4 py-3">Mã hồ sơ</th>
                      <th className="px-4 py-3">Loại</th>
                      <th className="px-4 py-3">Tín hiệu rủi ro</th>
                      <th className="px-4 py-3">Liên quan</th>
                      <th className="px-4 py-3">Bổ sung</th>
                      <th className="px-4 py-3">Trạng thái</th>
                      <th className="px-4 py-3">Tạo lúc</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E3E8EE]">
                    {items.map((item) => (
                      <tr
                        key={item.caseId}
                        onClick={() => navigate(`/admin/cases/${item.caseId}`)}
                        className="hover:bg-[#F7FAFC] transition cursor-pointer"
                      >
                        <td className="px-4 py-3.5">
                          <SeverityBadge severity={item.severity} />
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex items-center gap-1">
                            <Link
                              to={`/admin/cases/${item.caseId}`}
                              onClick={(e) => e.stopPropagation()}
                              aria-label={`Mở hồ sơ ${formatShortId(item.caseId)}`}
                              className="rounded font-mono text-xs font-semibold text-[#635BFF] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40"
                            >
                              {formatShortId(item.caseId)}
                            </Link>
                            <CopyButton value={item.caseId} />
                          </div>
                        </td>
                        <td className="px-4 py-3.5 text-xs font-medium text-[#0A2540] whitespace-nowrap">
                          {CASE_TYPE_LABELS[item.caseType]}
                        </td>
                        <td className="px-4 py-3.5">
                          <div className="flex flex-wrap items-center gap-1.5 max-w-xs">
                            {item.reasons.slice(0, 2).map((code) => (
                              <Badge
                                key={code}
                                variant="neutral"
                                className="max-w-[210px]"
                                title={translateReason(code)}
                              >
                                <span className="truncate">{translateReason(code)}</span>
                              </Badge>
                            ))}
                            {item.reasons.length > 2 && (
                              <span className="text-xs text-[#697386]">
                                +{item.reasons.length - 2}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#425466] tabular-nums">
                            <Users className="h-3.5 w-3.5 text-[#697386]" strokeWidth={1.75} />
                            {item.relatedUserIds.length}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <EnrichmentBadge status={item.enrichmentStatus} />
                        </td>
                        <td className="px-4 py-3.5">
                          <CaseStatusBadge status={item.status} conclusion={item.conclusion} />
                        </td>
                        <td className="px-4 py-3.5 text-xs text-[#697386] whitespace-nowrap tabular-nums">
                          {formatDateTime(item.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden divide-y divide-[#E3E8EE]">
                {items.map((item) => (
                  <li key={item.caseId}>
                    <Link
                      to={`/admin/cases/${item.caseId}`}
                      className="block px-4 py-4 space-y-2 hover:bg-[#F7FAFC] focus:outline-none focus-visible:bg-[#F7FAFC]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <SeverityBadge severity={item.severity} />
                          <span className="font-mono text-xs font-semibold text-[#635BFF]">
                            {formatShortId(item.caseId)}
                          </span>
                        </span>
                        <CaseStatusBadge status={item.status} conclusion={item.conclusion} />
                      </div>
                      <p className="text-sm font-medium text-[#0A2540]">
                        {CASE_TYPE_LABELS[item.caseType]}
                      </p>
                      {item.reasons.length > 0 && (
                        <p className="text-xs text-[#425466]">
                          {item.reasons.map(translateReason).join(' · ')}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#697386]">
                        <span className="inline-flex items-center gap-1">
                          <Users className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {item.relatedUserIds.length} liên quan
                        </span>
                        <EnrichmentBadge status={item.enrichmentStatus} />
                        <span className="tabular-nums">{formatDateTime(item.createdAt)}</span>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>

              {/* Pagination Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E3E8EE] bg-[#F7FAFC] px-4 py-3 text-xs text-[#425466]">
                <span className="tabular-nums">
                  Hiển thị <strong>{rangeStart}</strong>–<strong>{rangeEnd}</strong> trong tổng số{' '}
                  <strong>{total}</strong> hồ sơ
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={offset === 0}
                    onClick={() =>
                      updateFilter({ offset: String(Math.max(0, offset - PAGE_LIMIT)) })
                    }
                    icon={<ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  >
                    Trang trước
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={offset + PAGE_LIMIT >= total}
                    onClick={() => updateFilter({ offset: String(offset + PAGE_LIMIT) })}
                    icon={<ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  >
                    Trang sau
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </AdminLayout>
  );
}
