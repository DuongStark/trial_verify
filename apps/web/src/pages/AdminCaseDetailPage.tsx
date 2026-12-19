import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  Loader2,
  RefreshCw,
  Shield,
  Users,
} from 'lucide-react';
import { ApiError } from '../api/client';
import { adminApi } from '../api/endpoints';
import { CaseGraphPanel } from '../components/admin/CaseGraphPanel';
import { ConclusionPanel } from '../components/admin/ConclusionPanel';
import { AdminLayout } from '../components/layout/AdminLayout';
import { Alert } from '../components/ui/Alert';
import {
  Badge,
  CaseStatusBadge,
  EnrichmentBadge,
  SeverityBadge,
} from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card, CardHeader } from '../components/ui/Card';
import { CopyButton } from '../components/ui/CopyButton';
import type {
  CaseEvent,
  FraudCase,
  GraphResponse,
  RelatedCasesResponse,
  RiskAssessment,
} from '../types/api';
import { formatDateTime, formatShortId } from '../utils/format';
import {
  CASE_EVENT_LABELS,
  CASE_TYPE_LABELS,
  RISK_DECISION_LABELS,
  RISK_LEVEL_LABELS,
  translateReason,
} from '../utils/reasons';

export function AdminCaseDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [fraudCase, setFraudCase] = useState<FraudCase | null>(null);
  const [caseLoading, setCaseLoading] = useState(true);
  const [caseError, setCaseError] = useState<string | null>(null);

  const [graph, setGraph] = useState<GraphResponse | null>(null);
  const [graphLoading, setGraphLoading] = useState(true);
  const [graphError, setGraphError] = useState<string | null>(null);

  const [related, setRelated] = useState<RelatedCasesResponse | null>(null);
  const [events, setEvents] = useState<CaseEvent[]>([]);
  const [assessment, setAssessment] = useState<RiskAssessment | null>(null);
  const [expandedEventIds, setExpandedEventIds] = useState<Record<string, boolean>>({});
  const requestSeqRef = useRef(0);

  const loadGraph = useCallback(async (caseId: string, seq?: number) => {
    const activeSeq = seq ?? requestSeqRef.current;
    setGraphLoading(true);
    setGraphError(null);
    try {
      const data = await adminApi.getCaseGraph(caseId);
      if (activeSeq !== requestSeqRef.current) return;
      setGraph(data);
    } catch (err) {
      if (activeSeq !== requestSeqRef.current) return;
      // 404 USER_NOT_IN_GRAPH: S2 vẫn trả lời, chỉ là tài khoản chưa có trong đồ thị.
      // Đây là "không có dữ liệu", không phải lỗi, nên hiện đồ thị rỗng và không mời thử lại.
      if (err instanceof ApiError && err.code === 'USER_NOT_IN_GRAPH') {
        setGraph({ nodes: [], edges: [] });
        return;
      }
      setGraph(null);
      // 503/504 và lỗi mạng: lỗi hạ tầng, có thể hết sau ít phút nên hiện nút thử lại.
      if (err instanceof ApiError) {
        setGraphError(err.message);
      } else {
        setGraphError('Dịch vụ Risk tạm thời không phản hồi');
      }
    } finally {
      if (activeSeq === requestSeqRef.current) {
        setGraphLoading(false);
      }
    }
  }, []);

  const loadCoreCase = useCallback(async (caseId: string, seq?: number) => {
    const activeSeq = seq ?? requestSeqRef.current;
    setCaseError(null);
    try {
      const data = await adminApi.getCase(caseId);
      if (activeSeq !== requestSeqRef.current) return;
      setFraudCase(data);
      adminApi
        .getRiskAssessment(data.claimId)
        .then((res) => {
          if (activeSeq === requestSeqRef.current) setAssessment(res);
        })
        .catch(() => {
          if (activeSeq === requestSeqRef.current) setAssessment(null);
        });
    } catch (err) {
      if (activeSeq !== requestSeqRef.current) return;
      if (err instanceof ApiError) {
        setCaseError(err.message);
      } else {
        setCaseError('Không thể tải thông tin hồ sơ.');
      }
    } finally {
      if (activeSeq === requestSeqRef.current) {
        setCaseLoading(false);
      }
    }
  }, []);

  const loadSecondary = useCallback(async (caseId: string, seq?: number) => {
    const activeSeq = seq ?? requestSeqRef.current;
    const [relatedResult, eventsResult] = await Promise.allSettled([
      adminApi.listRelatedCases(caseId),
      adminApi.listCaseEvents(caseId),
    ]);
    if (activeSeq !== requestSeqRef.current) return;
    if (relatedResult.status === 'fulfilled') setRelated(relatedResult.value);
    if (eventsResult.status === 'fulfilled') setEvents(eventsResult.value);
  }, []);

  const loadAll = useCallback(async () => {
    if (!id) return;
    requestSeqRef.current += 1;
    const seq = requestSeqRef.current;
    setCaseLoading(true);
    setCaseError(null);
    setFraudCase(null);
    setGraph(null);
    setGraphError(null);
    setRelated(null);
    setEvents([]);
    setAssessment(null);
    setExpandedEventIds({});
    await Promise.all([loadCoreCase(id, seq), loadGraph(id, seq), loadSecondary(id, seq)]);
  }, [id, loadCoreCase, loadGraph, loadSecondary]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const toggleEvent = (eventId: string) => {
    setExpandedEventIds((prev) => ({ ...prev, [eventId]: !prev[eventId] }));
  };

  if (caseLoading) {
    return (
      <AdminLayout title="Đang tải hồ sơ...">
        <Card className="p-12 flex items-center justify-center gap-3 text-sm text-[#425466]">
          <Loader2 className="h-5 w-5 animate-spin text-[#635BFF]" strokeWidth={1.75} />
          Đang tải chi tiết bàn điều tra...
        </Card>
      </AdminLayout>
    );
  }

  if (caseError || !fraudCase) {
    return (
      <AdminLayout title="Không tìm thấy hồ sơ">
        <Card className="p-8 max-w-lg mx-auto text-center space-y-4">
          <Alert variant="error">{caseError ?? 'Hồ sơ không tồn tại.'}</Alert>
          <Button
            variant="secondary"
            onClick={() => navigate('/admin/cases')}
            icon={<ArrowLeft className="h-4 w-4" strokeWidth={1.75} />}
          >
            Quay lại danh sách hồ sơ
          </Button>
        </Card>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout
      title={`Hồ sơ ${formatShortId(fraudCase.caseId)}`}
      subtitle={`${CASE_TYPE_LABELS[fraudCase.caseType]} · Chiến dịch ${fraudCase.campaignId}`}
      actions={
        <div className="flex items-center gap-2">
          <Link
            to="/admin/cases"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E8EE] bg-white px-3 py-1.5 text-xs font-medium text-[#425466] hover:bg-[#F7FAFC] hover:text-[#0A2540]"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
            Hàng đợi
          </Link>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadAll()}
            icon={<RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} />}
          >
            Làm mới
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {/* Top Metadata Strip */}
        <Card className="p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <SeverityBadge severity={fraudCase.severity} />
              <CaseStatusBadge status={fraudCase.status} conclusion={fraudCase.conclusion} />
              <EnrichmentBadge status={fraudCase.enrichmentStatus} />
              {fraudCase.riskLevel && (
                <Badge
                  variant={
                    fraudCase.riskLevel === 'HIGH'
                      ? 'danger'
                      : fraudCase.riskLevel === 'MEDIUM'
                        ? 'warning'
                        : 'success'
                  }
                >
                  Rủi ro: {RISK_LEVEL_LABELS[fraudCase.riskLevel]}
                </Badge>
              )}
            </div>
            <span className="text-xs text-[#697386] tabular-nums">
              Tạo lúc: {formatDateTime(fraudCase.createdAt)}
            </span>
          </div>

          <div className="mt-4 pt-4 border-t border-[#E3E8EE] grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-[#F7FAFC] px-3 py-2 border border-[#E3E8EE]">
              <span className="text-[#697386]">Mã hồ sơ</span>
              <span className="inline-flex items-center gap-1 font-mono text-[#0A2540]">
                {formatShortId(fraudCase.caseId)}
                <CopyButton value={fraudCase.caseId} />
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#F7FAFC] px-3 py-2 border border-[#E3E8EE]">
              <span className="text-[#697386]">Mã yêu cầu</span>
              <span className="inline-flex items-center gap-1 font-mono text-[#0A2540]">
                {formatShortId(fraudCase.claimId)}
                <CopyButton value={fraudCase.claimId} />
              </span>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-[#F7FAFC] px-3 py-2 border border-[#E3E8EE]">
              <span className="text-[#697386]">Mã tài khoản</span>
              <span className="inline-flex items-center gap-1 font-mono text-[#0A2540]">
                {formatShortId(fraudCase.userId)}
                <CopyButton value={fraudCase.userId} />
              </span>
            </div>
          </div>
        </Card>

        {/* Main 2-Column Workbench Grid */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Column (Graph, Related Cases, Timeline) */}
          <div className="xl:col-span-8 space-y-6">
            <CaseGraphPanel
              focalUserId={fraudCase.userId}
              graph={graph}
              loading={graphLoading}
              error={graphError}
              onRetry={() => id && void loadGraph(id)}
            />

            {/* Related Accounts & Cases */}
            <Card>
              <CardHeader
                title="Tài khoản & Hồ sơ liên quan"
                subtitle="Các tài khoản dùng chung thiết bị hoặc địa chỉ mạng được phát hiện qua đồ thị"
              />
              <div className="p-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-[#425466] flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-[#635BFF]" strokeWidth={1.75} />
                    Tài khoản liên kết ({(related?.relatedUserIds ?? fraudCase.relatedUserIds).length})
                  </p>
                  {(related?.relatedUserIds ?? fraudCase.relatedUserIds).length === 0 ? (
                    <p className="mt-2 text-xs text-[#697386]">
                      Chưa phát hiện tài khoản nào khác dùng chung thiết bị hoặc mạng.
                    </p>
                  ) : (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(related?.relatedUserIds ?? fraudCase.relatedUserIds).map((uid) => (
                        <span
                          key={uid}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E3E8EE] bg-[#F7FAFC] px-2.5 py-1 font-mono text-xs text-[#0A2540]"
                        >
                          {formatShortId(uid)}
                          <CopyButton value={uid} />
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {related && related.relatedCases.length > 0 && (
                  <div className="pt-3 border-t border-[#E3E8EE]">
                    <p className="text-xs font-semibold text-[#425466] mb-2.5">
                      Hồ sơ liên quan ({related.relatedCases.length})
                    </p>
                    <div className="overflow-x-auto rounded-lg border border-[#E3E8EE]">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="bg-[#F7FAFC] border-b border-[#E3E8EE] text-[#697386]">
                            <th className="px-3 py-2 font-semibold">Ưu tiên</th>
                            <th className="px-3 py-2 font-semibold">Mã hồ sơ</th>
                            <th className="px-3 py-2 font-semibold">Loại</th>
                            <th className="px-3 py-2 font-semibold">Trạng thái</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E3E8EE]">
                          {related.relatedCases.map((rc) => (
                            <tr
                              key={rc.caseId}
                              onClick={() => navigate(`/admin/cases/${rc.caseId}`)}
                              className="hover:bg-[#F7FAFC] cursor-pointer transition"
                            >
                              <td className="px-3 py-2.5">
                                <SeverityBadge severity={rc.severity} />
                              </td>
                              <td className="px-3 py-2.5 font-mono font-semibold text-[#635BFF]">
                                {formatShortId(rc.caseId)}
                              </td>
                              <td className="px-3 py-2.5 text-[#0A2540]">
                                {CASE_TYPE_LABELS[rc.caseType]}
                              </td>
                              <td className="px-3 py-2.5">
                                <CaseStatusBadge status={rc.status} conclusion={rc.conclusion} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </Card>

            {/* Audit Timeline */}
            <Card>
              <CardHeader
                title="Lịch sử sự kiện hồ sơ"
                subtitle="Nhật ký bất biến từ lúc phát sinh sự kiện tới khi thẩm định xong"
              />
              <div className="p-5">
                {events.length === 0 ? (
                  <p className="text-xs text-[#697386]">Chưa có sự kiện nào được ghi nhận.</p>
                ) : (
                  <ol className="relative border-l border-[#E3E8EE] ml-2.5 space-y-5">
                    {events.map((ev) => {
                      const isExpanded = Boolean(expandedEventIds[ev.id]);
                      return (
                        <li key={ev.id} className="pl-5 relative">
                          <span className="absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full bg-[#635BFF] ring-4 ring-white" />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex flex-wrap items-baseline gap-2">
                              <span className="text-xs font-semibold text-[#0A2540]">
                                {CASE_EVENT_LABELS[ev.eventType] ?? ev.eventType}
                              </span>
                              <span className="font-mono text-[11px] text-[#697386]">
                                {ev.eventType}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-[#697386] tabular-nums">
                              <Clock className="h-3 w-3" strokeWidth={1.75} />
                              {formatDateTime(ev.createdAt)}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => toggleEvent(ev.id)}
                            className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-[#635BFF] hover:text-[#5449F5] cursor-pointer"
                          >
                            <FileText className="h-3 w-3" strokeWidth={1.75} />
                            {isExpanded ? 'Ẩn dữ liệu chi tiết' : 'Xem dữ liệu chi tiết'}
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" strokeWidth={2} />
                            ) : (
                              <ChevronDown className="h-3 w-3" strokeWidth={2} />
                            )}
                          </button>

                          {isExpanded && (
                            <pre className="mt-2 overflow-x-auto rounded-lg border border-[#E3E8EE] bg-[#F7FAFC] p-3 font-mono text-[11px] text-[#0A2540]">
                              {JSON.stringify(ev.payload, null, 2)}
                            </pre>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                )}
              </div>
            </Card>
          </div>

          {/* Right Sticky Column (Conclusion + Risk Signals) */}
          {/* Màn hẹp: cột này lên trước đồ thị để quản trị viên thấy lý do và kết luận ngay. */}
          <div className="order-first xl:order-none xl:col-span-4 space-y-6 xl:sticky xl:top-20">
            <ConclusionPanel
              key={fraudCase.caseId}
              fraudCase={fraudCase}
              onCaseUpdated={(updated) => {
                setFraudCase(updated);
                if (id) void loadSecondary(id);
              }}
              onRefreshCase={async () => {
                if (id) {
                  await Promise.all([loadCoreCase(id), loadSecondary(id)]);
                }
              }}
            />

            {/* Risk Signals & Assessment from S2 */}
            <Card>
              <CardHeader
                title="Tín hiệu rủi ro (S2)"
                subtitle="Các luật đã kích hoạt khi tài khoản gửi yêu cầu dùng thử"
              />
              <div className="p-5 space-y-4">
                {assessment && (
                  <div className="rounded-lg border border-[#E3E8EE] bg-[#F7FAFC] p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[#697386] flex items-center gap-1.5">
                        <Shield className="h-3.5 w-3.5 text-[#635BFF]" strokeWidth={1.75} />
                        Quyết định S2
                      </span>
                      <Badge
                        variant={
                          assessment.decision === 'REJECT'
                            ? 'danger'
                            : assessment.decision === 'VERIFY'
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {`${RISK_DECISION_LABELS[assessment.decision]} · rủi ro ${RISK_LEVEL_LABELS[
                          assessment.level
                        ].toLowerCase()}`}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between text-[#697386]">
                      <span>Đánh giá lúc</span>
                      <span className="tabular-nums text-[#0A2540]">
                        {formatDateTime(assessment.evaluatedAt)}
                      </span>
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-xs font-semibold text-[#0A2540] mb-2.5">
                    Lý do kích hoạt ({fraudCase.reasons.length})
                  </p>
                  {fraudCase.reasons.length === 0 ? (
                    <p className="text-xs text-[#697386]">Không có mã lý do rủi ro nào đi kèm.</p>
                  ) : (
                    <ul className="space-y-2">
                      {fraudCase.reasons.map((code) => (
                        <li
                          key={code}
                          className="rounded-lg border border-[#E3E8EE] bg-white p-3 flex items-start gap-2.5"
                        >
                          <AlertTriangle
                            className="mt-0.5 h-4 w-4 text-[#D97706] shrink-0"
                            strokeWidth={1.75}
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-[#0A2540]">
                              {translateReason(code)}
                            </p>
                            <p className="mt-0.5 font-mono text-[11px] text-[#697386] break-all">
                              {code}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
