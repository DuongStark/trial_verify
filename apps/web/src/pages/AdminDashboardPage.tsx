import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  FolderOpen,
  Layers,
  Loader2,
  Percent,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ApiError } from '../api/client';
import { adminApi } from '../api/endpoints';
import { AdminLayout } from '../components/layout/AdminLayout';
import { Alert } from '../components/ui/Alert';
import { CaseStatusBadge, EnrichmentBadge, SeverityBadge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import type { DashboardOverview, FraudCase } from '../types/api';
import { formatDateTime, formatPercent, formatShortId } from '../utils/format';
import { CASE_TYPE_LABELS, translateReason } from '../utils/reasons';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [overview, setOverview] = useState<DashboardOverview | null>(null);
  const [openCases, setOpenCases] = useState<FraudCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadDashboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    setErrorMessage(null);
    try {
      const [ov, topOpen] = await Promise.all([
        adminApi.getDashboardOverview(),
        adminApi.listCases({ status: 'OPEN', limit: 5, offset: 0 }),
      ]);
      setOverview(ov);
      setOpenCases(topOpen.items);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể tải dữ liệu tổng quan Dashboard.');
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard(false);
  }, [loadDashboard]);

  const typeChartData = overview
    ? [
        {
          name: CASE_TYPE_LABELS.AUTO_REJECT,
          count: overview.byType.AUTO_REJECT ?? 0,
          color: '#DF1B41',
        },
        {
          name: CASE_TYPE_LABELS.PHONE_VERIFICATION_FAILED,
          count: overview.byType.PHONE_VERIFICATION_FAILED ?? 0,
          color: '#D97706',
        },
        {
          name: CASE_TYPE_LABELS.PHONE_VERIFIED,
          count: overview.byType.PHONE_VERIFIED ?? 0,
          color: '#635BFF',
        },
      ]
    : [];

  const conclusionChartData = overview
    ? [
        {
          name: 'Xác nhận gian lận',
          value: overview.concluded.confirmedFraud ?? 0,
          color: '#DF1B41',
        },
        {
          name: 'Từ chối oan',
          value: overview.concluded.falsePositive ?? 0,
          color: '#0E9F6E',
        },
        {
          name: 'Chưa kết luận',
          value: overview.byStatus.OPEN ?? 0,
          color: '#CBD5E1',
        },
      ]
    : [];

  const totalConcluded = overview
    ? (overview.concluded.confirmedFraud ?? 0) + (overview.concluded.falsePositive ?? 0)
    : 0;

  return (
    <AdminLayout
      title="Tổng quan"
      subtitle="Theo dõi hồ sơ gian lận, mức ưu tiên và chất lượng luật quyết định"
      actions={
        <Button
          variant="secondary"
          size="sm"
          loading={refreshing}
          onClick={() => loadDashboard(true)}
          icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
        >
          Làm mới
        </Button>
      }
    >
      <div className="space-y-6">
        {errorMessage && overview && <Alert variant="error">{errorMessage}</Alert>}

        {loading ? (
          <Card className="p-12 flex items-center justify-center gap-3 text-sm text-[#425466]">
            <Loader2 className="h-5 w-5 animate-spin text-[#635BFF]" strokeWidth={1.75} />
            Đang tải số liệu tổng quan...
          </Card>
        ) : !overview ? (
          <Card className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-[#0A2540]">
              Chưa thể hiển thị dữ liệu tổng quan
            </p>
            <p className="text-xs text-[#697386]">
              {errorMessage ?? 'Vui lòng kiểm tra dịch vụ S3 (hồ sơ gian lận) rồi thử lại.'}
            </p>
            <div>
              <Button
                variant="secondary"
                size="sm"
                loading={refreshing}
                onClick={() => loadDashboard(true)}
                icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
              >
                Thử tải lại
              </Button>
            </div>
          </Card>
        ) : (
          <>
            {/* Row 1: 4 Stripe KPI Cards */}
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
              <Card className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-[#697386]">
                  <span>Tổng hồ sơ</span>
                  <Layers className="h-4 w-4 text-[#635BFF]" strokeWidth={1.75} />
                </div>
                <p className="mt-3 text-3xl font-bold tracking-tight text-[#0A2540] tabular-nums">
                  {overview.totalCases}
                </p>
                <p className="mt-1 text-xs text-[#697386] tabular-nums">
                  Đã đóng: {overview.byStatus.CLOSED ?? 0} hồ sơ
                </p>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-[#697386]">
                  <span>Hồ sơ đang mở</span>
                  <FolderOpen className="h-4 w-4 text-[#635BFF]" strokeWidth={1.75} />
                </div>
                <p className="mt-3 text-3xl font-bold tracking-tight text-[#0A2540] tabular-nums">
                  {overview.byStatus.OPEN ?? 0}
                </p>
                <p className="mt-1 text-xs text-[#425466]">Cần quản trị viên rà soát</p>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-[#697386]">
                  <span>Chờ bổ sung đồ thị</span>
                  <Clock className="h-4 w-4 text-[#D97706]" strokeWidth={1.75} />
                </div>
                <p className="mt-3 text-3xl font-bold tracking-tight text-[#0A2540] tabular-nums">
                  {overview.pendingEnrichment}
                </p>
                <p className="mt-1 text-xs text-[#697386]">Đang lấy tài khoản liên quan từ S2</p>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between text-xs font-medium text-[#697386]">
                  <span>Tỷ lệ từ chối oan</span>
                  <Percent className="h-4 w-4 text-[#0E9F6E]" strokeWidth={1.75} />
                </div>
                <p className="mt-3 text-3xl font-bold tracking-tight text-[#0A2540] tabular-nums">
                  {totalConcluded > 0 ? formatPercent(overview.falsePositiveRate) : '—'}
                </p>
                <p className="mt-1 text-xs text-[#697386] tabular-nums">
                  {totalConcluded > 0
                    ? `${overview.concluded.falsePositive} / ${totalConcluded} hồ sơ đã kết luận`
                    : 'Chưa có hồ sơ nào được kết luận'}
                </p>
              </Card>
            </div>

            {/* Row 2: Clickable P1 / P2 / P3 Severity Priority Strip */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  sev: 'P1' as const,
                  title: 'Ưu tiên P1 — Nghiêm trọng',
                  desc: 'Từ chối tự động hoặc cụm thiết bị/IP trùng lớn',
                  count: overview.bySeverity.P1 ?? 0,
                  accent: 'border-t-[#DF1B41]',
                },
                {
                  sev: 'P2' as const,
                  title: 'Ưu tiên P2 — Trung bình',
                  desc: 'Xác minh SĐT thất bại hoặc nghi ngờ vừa',
                  count: overview.bySeverity.P2 ?? 0,
                  accent: 'border-t-[#D97706]',
                },
                {
                  sev: 'P3' as const,
                  title: 'Ưu tiên P3 — Theo dõi',
                  desc: 'Đã vượt qua xác minh SĐT, lưu vết kiểm tra',
                  count: overview.bySeverity.P3 ?? 0,
                  accent: 'border-t-[#0E9F6E]',
                },
              ].map((item) => (
                <button
                  key={item.sev}
                  type="button"
                  onClick={() => navigate(`/admin/cases?severity=${item.sev}`)}
                  className={`stripe-card border-t-2 ${item.accent} p-4 text-left transition hover:border-[#CBD5E1] hover:shadow-md cursor-pointer`}
                >
                  <div className="flex items-center justify-between">
                    <SeverityBadge severity={item.sev} />
                    <span className="text-2xl font-bold text-[#0A2540] tabular-nums">
                      {item.count}
                    </span>
                  </div>
                  <p className="mt-2.5 text-sm font-semibold text-[#0A2540]">{item.title}</p>
                  <p className="mt-0.5 text-xs text-[#697386]">{item.desc}</p>
                </button>
              ))}
            </div>

            {/* Row 3: Charts */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <Card className="lg:col-span-7">
                <CardHeader
                  title="Phân bổ theo loại hồ sơ"
                  subtitle="Số lượng hồ sơ phát sinh từ từng nhánh chính sách tự động"
                />
                {overview.totalCases === 0 ? (
                  <div className="h-64 flex items-center justify-center p-5 text-sm text-[#697386]">
                    Chưa có hồ sơ nào để thống kê.
                  </div>
                ) : (
                  <div className="p-5 h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={typeChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 20, left: 10, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E3E8EE" horizontal={false} />
                        <XAxis
                          type="number"
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: '#697386' }}
                          axisLine={{ stroke: '#E3E8EE' }}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={150}
                          tick={{ fontSize: 12, fill: '#0A2540' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: '#F6F9FC' }}
                          contentStyle={{
                            borderRadius: '8px',
                            borderColor: '#E3E8EE',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" name="Hồ sơ" radius={[0, 6, 6, 0]} barSize={24}>
                          {typeChartData.map((entry) => (
                            <Cell key={entry.name} fill={entry.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </Card>

              <Card className="lg:col-span-5">
                <CardHeader
                  title="Kết quả thẩm định"
                  subtitle="Tỷ trọng giữa gian lận thật, từ chối oan và hồ sơ đang mở"
                />
                <div className="p-5 flex flex-col sm:flex-row items-center gap-4">
                  {overview.totalCases === 0 ? (
                    <div className="h-44 w-44 shrink-0 flex items-center justify-center rounded-full border-[14px] border-[#EFF3F9] text-xs text-[#697386]">
                      Chưa có dữ liệu
                    </div>
                  ) : (
                    <div className="h-52 w-full sm:w-52 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={conclusionChartData}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={48}
                            outerRadius={76}
                            paddingAngle={2}
                          >
                            {conclusionChartData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                          </Pie>
                          <Tooltip
                            contentStyle={{
                              borderRadius: '8px',
                              borderColor: '#E3E8EE',
                              fontSize: '12px',
                            }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                  <div className="flex-1 w-full space-y-3">
                    {conclusionChartData.map((entry) => (
                      <div
                        key={entry.name}
                        className="flex items-center justify-between text-xs border-b border-[#E3E8EE] pb-2 last:border-b-0 last:pb-0"
                      >
                        <span className="flex items-center gap-2 text-[#425466]">
                          <span
                            className="h-2.5 w-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: entry.color }}
                          />
                          {entry.name}
                        </span>
                        <span className="font-semibold text-[#0A2540] tabular-nums">
                          {entry.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </Card>
            </div>

            {/* Row 4: Top 5 OPEN cases */}
            <Card>
              <CardHeader
                title="Hồ sơ đang mở ưu tiên cao nhất"
                subtitle="Tự động xếp mức P1 lên đầu để xử lý trước"
                action={
                  <Link
                    to="/admin/cases?status=OPEN"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#635BFF] hover:text-[#5449F5]"
                  >
                    Xem toàn bộ hàng đợi
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
                  </Link>
                }
              />

              {openCases.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#697386]">
                  Hiện chưa có hồ sơ nào đang mở cần xử lý.
                </div>
              ) : (
                <>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E3E8EE] bg-[#F7FAFC] text-xs font-semibold text-[#697386]">
                          <th className="px-5 py-3">Ưu tiên</th>
                          <th className="px-5 py-3">Mã hồ sơ</th>
                          <th className="px-5 py-3">Loại</th>
                          <th className="px-5 py-3">Tín hiệu rủi ro</th>
                          <th className="px-5 py-3">Bổ sung</th>
                          <th className="px-5 py-3">Trạng thái</th>
                          <th className="px-5 py-3">Tạo lúc</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E3E8EE]">
                        {openCases.map((item) => (
                          <tr
                            key={item.caseId}
                            onClick={() => navigate(`/admin/cases/${item.caseId}`)}
                            className="hover:bg-[#F7FAFC] transition cursor-pointer"
                          >
                            <td className="px-5 py-3.5">
                              <SeverityBadge severity={item.severity} />
                            </td>
                            <td className="px-5 py-3.5">
                              <Link
                                to={`/admin/cases/${item.caseId}`}
                                onClick={(e) => e.stopPropagation()}
                                aria-label={`Mở hồ sơ ${formatShortId(item.caseId)}`}
                                className="rounded font-mono text-xs font-semibold text-[#635BFF] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#635BFF]/40"
                              >
                                {formatShortId(item.caseId)}
                              </Link>
                            </td>
                            <td className="px-5 py-3.5 text-xs text-[#0A2540]">
                              {CASE_TYPE_LABELS[item.caseType]}
                            </td>
                            <td className="px-5 py-3.5 text-xs text-[#425466]">
                              {item.reasons.length > 0 ? (
                                <span className="inline-flex items-center gap-1">
                                  <AlertTriangle
                                    className="h-3.5 w-3.5 text-[#D97706] shrink-0"
                                    strokeWidth={1.75}
                                  />
                                  {translateReason(item.reasons[0])}
                                  {item.reasons.length > 1 && (
                                    <span className="text-[#697386]">
                                      +{item.reasons.length - 1}
                                    </span>
                                  )}
                                </span>
                              ) : (
                                '—'
                              )}
                            </td>
                            <td className="px-5 py-3.5">
                              <EnrichmentBadge status={item.enrichmentStatus} />
                            </td>
                            <td className="px-5 py-3.5">
                              <CaseStatusBadge status={item.status} conclusion={item.conclusion} />
                            </td>
                            <td className="px-5 py-3.5 text-xs text-[#697386] tabular-nums">
                              {formatDateTime(item.createdAt)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className="md:hidden divide-y divide-[#E3E8EE]">
                    {openCases.map((item) => (
                      <li key={item.caseId}>
                        <Link
                          to={`/admin/cases/${item.caseId}`}
                          className="block px-5 py-4 space-y-1.5 hover:bg-[#F7FAFC] focus:outline-none focus-visible:bg-[#F7FAFC]"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-2">
                              <SeverityBadge severity={item.severity} />
                              <span className="font-mono text-xs font-semibold text-[#635BFF]">
                                {formatShortId(item.caseId)}
                              </span>
                            </span>
                            <EnrichmentBadge status={item.enrichmentStatus} />
                          </div>
                          <p className="text-sm font-medium text-[#0A2540]">
                            {CASE_TYPE_LABELS[item.caseType]}
                          </p>
                          {item.reasons.length > 0 && (
                            <p className="text-xs text-[#425466]">
                              {item.reasons.map(translateReason).join(' · ')}
                            </p>
                          )}
                          <p className="text-xs text-[#697386] tabular-nums">
                            {formatDateTime(item.createdAt)}
                          </p>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
