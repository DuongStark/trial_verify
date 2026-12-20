import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Clock, Gavel, ShieldAlert, ShieldCheck } from 'lucide-react';
import { ApiError } from '../../api/client';
import { adminApi } from '../../api/endpoints';
import type { CaseConclusion, FraudCase } from '../../types/api';
import { formatDateTime } from '../../utils/format';
import { CONCLUSION_LABELS } from '../../utils/reasons';
import { Alert } from '../ui/Alert';
import { CaseStatusBadge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Card, CardHeader } from '../ui/Card';

interface ConclusionPanelProps {
  fraudCase: FraudCase;
  onCaseUpdated: (updated: FraudCase) => void;
  onRefreshCase: () => Promise<void>;
}

const MAX_NOTE_LENGTH = 1000;

export function ConclusionPanel({
  fraudCase,
  onCaseUpdated,
  onRefreshCase,
}: ConclusionPanelProps) {
  const [conclusion, setConclusion] = useState<CaseConclusion | ''>('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Đóng hồ sơ là bước không hoàn tác, nên bấm "Lưu kết luận" chỉ mở bước xác nhận.
  const [confirming, setConfirming] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    setConclusion('');
    setNote('');
    setErrorMessage(null);
    setConfirming(false);
  }, [fraudCase.caseId]);

  const isClosed = fraudCase.status === 'CLOSED';
  const isPendingEnrichment = fraudCase.enrichmentStatus !== 'DONE';
  const canConclude = !isClosed && !isPendingEnrichment;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canConclude || !conclusion) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }

    setConfirming(false);
    setErrorMessage(null);
    setSubmitting(true);
    try {
      const trimmedNote = note.trim();
      const updated = await adminApi.concludeCase(fraudCase.caseId, {
        conclusion,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      });
      onCaseUpdated(updated);
    } catch (err) {
      if (err instanceof ApiError) {
        setErrorMessage(err.message);
        if (err.code === 'CASE_NOT_READY' || err.code === 'CASE_ALREADY_CLOSED') {
          await onRefreshCase();
        }
      } else {
        setErrorMessage('Không thể lưu kết luận hồ sơ. Vui lòng thử lại.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader
        title="Kết luận thẩm định"
        subtitle="Ghi nhận kết quả phân tích để đo lường độ chính xác của hệ thống luật"
      />

      <div className="p-5 space-y-4">
        {errorMessage && <Alert variant="error">{errorMessage}</Alert>}

        {isClosed ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#E3E8EE] bg-[#F7FAFC] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0A2540]">
                  <CheckCircle2 className="h-4 w-4 text-[#059669]" strokeWidth={1.75} />
                  Hồ sơ đã được đóng
                </span>
                <CaseStatusBadge status={fraudCase.status} conclusion={fraudCase.conclusion} />
              </div>

              {fraudCase.conclusionNote && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#697386]">
                    Ghi chú
                  </p>
                  <p className="mt-1 text-xs text-[#0A2540] leading-relaxed whitespace-pre-wrap">
                    {fraudCase.conclusionNote}
                  </p>
                </div>
              )}

              <p className="text-xs text-[#697386] tabular-nums">
                Đóng lúc: {formatDateTime(fraudCase.closedAt)}
              </p>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {isPendingEnrichment && (
              <Alert variant="warning" title="Chưa sẵn sàng kết luận">
                <div className="flex flex-col gap-2">
                  <span>
                    Đang bổ sung dữ liệu đồ thị, chưa thể kết luận cho tới khi quá trình bổ sung
                    hoàn tất.
                  </span>
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => void onRefreshCase()}
                      icon={<Clock className="h-3.5 w-3.5" strokeWidth={1.75} />}
                    >
                      Kiểm tra lại trạng thái
                    </Button>
                  </div>
                </div>
              </Alert>
            )}

            <fieldset disabled={!canConclude || submitting} className="space-y-2.5">
              <legend className="text-xs font-semibold text-[#0A2540] mb-1">
                Chọn kết luận
              </legend>

              <label
                className={`flex items-start gap-3 rounded-xl border p-3.5 transition cursor-pointer ${
                  conclusion === 'CONFIRMED_FRAUD'
                    ? 'border-[#DF1B41] bg-[#FEF2F2]/60 ring-1 ring-[#DF1B41]/25'
                    : 'border-[#E3E8EE] bg-white hover:border-[#CBD5E1]'
                } ${!canConclude ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <input
                  type="radio"
                  name="case-conclusion"
                  value="CONFIRMED_FRAUD"
                  checked={conclusion === 'CONFIRMED_FRAUD'}
                  onChange={() => {
                    setConclusion('CONFIRMED_FRAUD');
                    setConfirming(false);
                  }}
                  className="mt-1 accent-[#DF1B41]"
                />
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-[#0A2540]">
                    <ShieldAlert className="h-4 w-4 text-[#DF1B41]" strokeWidth={1.75} />
                    Xác nhận gian lận
                  </span>
                  <p className="mt-0.5 text-xs text-[#425466]">
                    Có bằng chứng rõ ràng về việc lạm dụng nhiều tài khoản.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-3 rounded-xl border p-3.5 transition cursor-pointer ${
                  conclusion === 'FALSE_POSITIVE'
                    ? 'border-[#0E9F6E] bg-[#ECFDF5]/60 ring-1 ring-[#0E9F6E]/25'
                    : 'border-[#E3E8EE] bg-white hover:border-[#CBD5E1]'
                } ${!canConclude ? 'opacity-60 cursor-not-allowed' : ''}`}
              >
                <input
                  type="radio"
                  name="case-conclusion"
                  value="FALSE_POSITIVE"
                  checked={conclusion === 'FALSE_POSITIVE'}
                  onChange={() => {
                    setConclusion('FALSE_POSITIVE');
                    setConfirming(false);
                  }}
                  className="mt-1 accent-[#0E9F6E]"
                />
                <div className="min-w-0">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-[#0A2540]">
                    <ShieldCheck className="h-4 w-4 text-[#0E9F6E]" strokeWidth={1.75} />
                    Từ chối oan
                  </span>
                  <p className="mt-0.5 text-xs text-[#425466]">
                    Người dùng hợp lệ bị chặn nhầm do dùng chung mạng hoặc thiết bị.
                  </p>
                </div>
              </label>
            </fieldset>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="conclusion-note"
                  className="text-xs font-semibold text-[#0A2540]"
                >
                  Ghi chú thẩm định (tùy chọn)
                </label>
                <span className="text-[11px] text-[#697386] tabular-nums">
                  {note.length}/{MAX_NOTE_LENGTH}
                </span>
              </div>
              <textarea
                id="conclusion-note"
                rows={3}
                maxLength={MAX_NOTE_LENGTH}
                disabled={!canConclude || submitting}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ví dụ: Cùng thiết bị với 3 tài khoản khác đã nhận trial trong 24 giờ qua..."
                className="mt-1.5 w-full rounded-lg border border-[#E3E8EE] bg-white p-3 text-xs text-[#0A2540] placeholder:text-[#94A3B8] focus:border-[#635BFF] focus:outline-none focus:ring-2 focus:ring-[#635BFF]/20 disabled:bg-[#F7FAFC]"
              />
            </div>

            {confirming && conclusion ? (
              <div
                role="alertdialog"
                aria-labelledby="conclusion-confirm-title"
                className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-4 space-y-3"
              >
                <p id="conclusion-confirm-title" className="text-xs text-[#78350F] leading-relaxed">
                  Đóng hồ sơ với kết luận{' '}
                  <strong>{CONCLUSION_LABELS[conclusion]}</strong>? Sau khi lưu sẽ không sửa lại
                  được.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="submit"
                    loading={submitting}
                    icon={<Gavel className="h-4 w-4" strokeWidth={1.75} />}
                  >
                    Xác nhận đóng hồ sơ
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setConfirming(false)}>
                    Quay lại
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="submit"
                loading={submitting}
                disabled={!canConclude || !conclusion}
                className="w-full"
                icon={<Gavel className="h-4 w-4" strokeWidth={1.75} />}
              >
                Lưu kết luận
              </Button>
            )}
          </form>
        )}
      </div>
    </Card>
  );
}
