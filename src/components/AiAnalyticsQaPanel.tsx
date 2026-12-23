import React, { useMemo, useState } from 'react';
import {
  FileSignature,
  Loader2,
  Pencil,
  Send,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import { formatDateVN, formatPeriodLabel, formatVND } from '../utils/formatters';
import {
  AiAnalyticsQaResult,
  askAiAnalyticsQuestion,
  buildAiAnalyticsContext,
} from '../utils/aiWorkspaceTools';

interface AiAnalyticsQaPanelProps {
  records: ContractRecord[];
  selectedPeriod: string;
  monthlyTarget: number;
  onEditRecord: (record: ContractRecord) => void;
  onExportWordRecord: (record: ContractRecord) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

interface QaTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  highlightMetrics?: Array<{ label: string; value: string }>;
  matchedRecordIds?: string[];
  followUpQuestions?: string[];
}

const STARTER_QUESTIONS = [
  'Tháng này còn thiếu bao nhiêu doanh thu nữa là đạt chỉ tiêu KPI?',
  'Tóm tắt báo cáo kết quả KPI kỳ này ngắn gọn để gửi Zalo cho sếp',
  'Những khách hàng nào sắp hết hạn hợp đồng trong 60 ngày tới?',
  'Hồ sơ nào đã xuất hóa đơn nhưng chưa thanh toán?',
  'Thống kê doanh thu và số lượng theo từng dịch vụ VNPT',
];

export const AiAnalyticsQaPanel: React.FC<AiAnalyticsQaPanelProps> = ({
  records,
  selectedPeriod,
  monthlyTarget,
  onEditRecord,
  onExportWordRecord,
  showToast,
}) => {
  const [questionInput, setQuestionInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [turns, setTurns] = useState<QaTurn[]>([]);

  const liveSummary = useMemo(
    () => buildAiAnalyticsContext({ records, selectedPeriod, monthlyTarget }),
    [records, selectedPeriod, monthlyTarget]
  );

  const recordById = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    records.forEach((r) => map.set(r.id, r));
    return map;
  }, [records]);

  const handleAsk = async (rawQuestion?: string) => {
    const q = (rawQuestion ?? questionInput).trim();
    if (!q || loading) return;

    const userTurn: QaTurn = {
      id: `q_${Date.now()}`,
      role: 'user',
      text: q,
    };
    const nextTurns = [...turns, userTurn];
    setTurns(nextTurns);
    if (!rawQuestion) setQuestionInput('');
    setLoading(true);

    try {
      const result: AiAnalyticsQaResult = await askAiAnalyticsQuestion({
        question: q,
        history: turns.map((t) => ({ role: t.role, text: t.text })),
        records,
        selectedPeriod,
        monthlyTarget,
      });

      setTurns((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: result.answer,
          highlightMetrics: result.highlightMetrics,
          matchedRecordIds: result.matchedRecordIds,
          followUpQuestions: result.followUpQuestions,
        },
      ]);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể truy vấn số liệu AI.', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col">
      {/* Live Snapshot Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">
            Doanh thu trước thuế ({formatPeriodLabel(liveSummary.currentPeriod)})
          </div>
          <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
            {formatVND(liveSummary.currentPeriodKpi.totalFeePreTax)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">
            Còn thiếu đạt chỉ tiêu ({liveSummary.targetProgressPct}%)
          </div>
          <div className="text-base font-bold text-[#005aab] tabular-nums mt-0.5">
            {monthlyTarget > 0
              ? formatVND(liveSummary.remainingToTargetPreTax)
              : 'Chưa đặt chỉ tiêu'}
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-amber-800">
            Đã xuất HĐ chưa thanh toán
          </div>
          <div className="text-base font-bold text-amber-800 tabular-nums mt-0.5">
            {formatVND(liveSummary.allTimeKpi.unpaidAmount)}
          </div>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-rose-700">
            Hợp đồng hết hạn / sắp hạn 60 ngày
          </div>
          <div className="text-base font-bold text-rose-700 tabular-nums mt-0.5">
            {liveSummary.expiringRenewals.length}
          </div>
        </div>
      </div>

      {/* Starter Questions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {STARTER_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => void handleAsk(q)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs font-medium text-slate-700 hover:text-[#005aab] transition cursor-pointer disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
        {turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-600 inline-flex items-center gap-1 cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Xóa hội thoại</span>
          </button>
        )}
      </div>

      {/* Conversation Stream */}
      <div className="flex-1 min-h-[260px] rounded-xl border border-slate-200 bg-slate-50/50 p-4 space-y-4 overflow-y-auto">
        {turns.length === 0 ? (
          <div className="h-full min-h-[210px] flex flex-col items-center justify-center text-center gap-2 text-slate-500">
            <Sparkles className="w-7 h-7 text-[#005aab]" />
            <div className="text-sm font-semibold text-slate-800">
              Hỏi trực tiếp bằng tiếng Việt về doanh thu, KPI và khách hàng
            </div>
            <p className="text-xs max-w-lg">
              Trợ lý chỉ tính toán dựa trên {records.length} công việc thực tế đang có trong bảng làm việc và trả kèm danh sách hợp đồng bấm vào xem ngay.
            </p>
          </div>
        ) : (
          turns.map((turn) => {
            if (turn.role === 'user') {
              return (
                <div key={turn.id} className="flex justify-end">
                  <div className="max-w-2xl rounded-xl bg-[#005aab] text-white px-3.5 py-2.5 text-xs leading-relaxed">
                    {turn.text}
                  </div>
                </div>
              );
            }

            const matchedRecords = (turn.matchedRecordIds || [])
              .map((id) => recordById.get(id))
              .filter((r): r is ContractRecord => Boolean(r));

            return (
              <div
                key={turn.id}
                className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3"
              >
                <div className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                  {turn.text}
                </div>

                {turn.highlightMetrics && turn.highlightMetrics.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {turn.highlightMetrics.map((m, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2"
                      >
                        <div className="text-[11px] text-slate-500">{m.label}</div>
                        <div className="text-xs font-bold text-slate-900 tabular-nums mt-0.5">
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {matchedRecords.length > 0 && (
                  <div className="border-t border-slate-200 pt-2.5 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Hợp đồng liên quan ({matchedRecords.length})
                    </div>
                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 overflow-hidden">
                      {matchedRecords.map((rec) => (
                        <div
                          key={rec.id}
                          className="px-3 py-2 bg-white hover:bg-slate-50 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold text-slate-900 truncate max-w-md">
                              {rec.customerName}
                            </div>
                            <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 tabular-nums">
                              <span>{formatDateVN(rec.contractDate)}</span>
                              <span aria-hidden="true">·</span>
                              <span>{rec.service}</span>
                              <span aria-hidden="true">·</span>
                              <span className="font-semibold text-slate-800">
                                {formatVND(rec.feePreTax)}
                              </span>
                              {rec.contractNumber && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="font-mono">{rec.contractNumber}</span>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onEditRecord(rec)}
                              className="h-7 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Mở sửa</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onExportWordRecord(rec)}
                              className="h-7 px-2 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileSignature className="w-3 h-3" />
                              <span>Xuất HĐ</span>
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {turn.followUpQuestions && turn.followUpQuestions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {turn.followUpQuestions.map((fq) => (
                      <button
                        key={fq}
                        type="button"
                        disabled={loading}
                        onClick={() => void handleAsk(fq)}
                        className="px-2.5 py-1 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 text-[11px] font-medium text-[#005aab] cursor-pointer"
                      >
                        {fq}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}

        {loading && (
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-3 inline-flex items-center gap-2 text-xs text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-[#005aab]" />
            <span>AI đang tổng hợp số liệu từ hồ sơ công việc...</span>
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleAsk();
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={questionInput}
          onChange={(e) => setQuestionInput(e.target.value)}
          placeholder="Hỏi bất kỳ về doanh thu, chỉ tiêu KPI, hóa đơn chưa thu tiền, hợp đồng sắp hết hạn..."
          className="flex-1 h-10 px-3.5 rounded-xl border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#005aab]/30 focus:border-[#005aab]"
        />
        <button
          type="submit"
          disabled={loading || !questionInput.trim()}
          className="h-10 px-4 rounded-xl bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Hỏi AI</span>
        </button>
      </form>
    </div>
  );
};
