import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FileSignature,
  Loader2,
  Pencil,
  Sparkles,
  Target,
  Volume2,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  formatPeriodLabel,
  formatVND,
} from '../utils/formatters';
import {
  AiKpiActionPlanResult,
  buildAiAnalyticsContext,
  requestAiKpiActionPlan,
} from '../utils/aiWorkspaceTools';
import { requestAiTtsBriefing } from '../utils/aiMultimodalApi';

interface AiExecutiveBriefPanelProps {
  records: ContractRecord[];
  selectedPeriod: string;
  monthlyTarget: number;
  senderName: string;
  onEditRecord: (record: ContractRecord) => void;
  onExportWordRecord: (record: ContractRecord) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AiExecutiveBriefPanel: React.FC<AiExecutiveBriefPanelProps> = ({
  records,
  selectedPeriod,
  monthlyTarget,
  senderName,
  onEditRecord,
  onExportWordRecord,
  showToast,
}) => {
  const [reportStyle, setReportStyle] = useState<'WEEKLY_ZALO' | 'MONTH_END' | 'RECOVERY_FOCUS'>(
    'WEEKLY_ZALO'
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiKpiActionPlanResult | null>(null);
  const [copiedReport, setCopiedReport] = useState(false);
  const [audioLoading, setAudioLoading] = useState(false);
  const [audioBriefUrl, setAudioBriefUrl] = useState('');
  const [audioBriefScript, setAudioBriefScript] = useState('');

  const liveSnapshot = useMemo(
    () => buildAiAnalyticsContext({ records, selectedPeriod, monthlyTarget }),
    [records, selectedPeriod, monthlyTarget]
  );

  const recordById = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    records.forEach((r) => map.set(r.id, r));
    return map;
  }, [records]);

  const handleGeneratePlan = async () => {
    if (loading) return;
    setLoading(true);
    try {
      const res = await requestAiKpiActionPlan({
        reportStyle,
        records,
        selectedPeriod,
        monthlyTarget,
        senderName,
      });
      setResult(res);
      showToast('AI đã tổng hợp xong báo cáo KPI & danh sách việc ưu tiên.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể lập báo cáo KPI AI.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyReport = async () => {
    if (!result?.zaloReportText) return;
    try {
      await navigator.clipboard.writeText(result.zaloReportText);
      setCopiedReport(true);
      setTimeout(() => setCopiedReport(false), 1800);
      showToast('Đã sao chép báo cáo kết quả gửi Zalo.', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  const handlePlayAudioBrief = async () => {
    if (audioLoading) return;
    setAudioLoading(true);
    try {
      let billedContractCount = 0;
      let unbilledContractCount = 0;
      let unpaidCount = 0;
      records.forEach((rec) => {
        const m = computeRecordMetrics(rec, selectedPeriod);
        if (m.hasInvoiceDate) {
          if (selectedPeriod === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT') {
            billedContractCount += 1;
          }
          if (!m.isPaid) unpaidCount += 1;
        } else {
          if (selectedPeriod === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT') {
            unbilledContractCount += 1;
          }
        }
      });

      const res = await requestAiTtsBriefing({
        voice: 'Kore',
        senderName,
        contextSummary: {
          periodLabel: formatPeriodLabel(liveSnapshot.currentPeriod),
          billedContractCount,
          unbilledContractCount,
          totalRevenuePreTax: liveSnapshot.currentPeriodKpi.totalFeePreTax,
          totalRevenueAfterTax: liveSnapshot.currentPeriodKpi.totalFeeAfterTax,
          unpaidDebt: liveSnapshot.allTimeKpi.unpaidAmount,
          unpaidCount,
          monthlyTarget,
          targetProgressPct: liveSnapshot.targetProgressPct,
          expiringCount: liveSnapshot.expiringRenewals.length,
        },
      });
      setAudioBriefScript(res.scriptText);
      setAudioBriefUrl(`data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`);
      showToast('Đã tạo xong bản tin giọng nói KPI & Công nợ!', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc bản tin KPI AI.', 'error');
    } finally {
      setAudioLoading(false);
    }
  };

  const categoryLabel = (cat: string) => {
    if (cat === 'RENEWAL') return 'Gia hạn';
    if (cat === 'COLLECTION') return 'Thu công nợ';
    if (cat === 'BILLING') return 'Xuất hóa đơn';
    return 'Phát triển mới';
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="inline-flex flex-wrap items-center p-1 bg-slate-100 rounded-lg gap-1">
          {[
            { id: 'WEEKLY_ZALO' as const, label: 'Báo cáo tuần gửi nhóm Zalo' },
            { id: 'MONTH_END' as const, label: 'Tổng kết tháng & Chốt KPI' },
            { id: 'RECOVERY_FOCUS' as const, label: 'Chiến dịch thu nợ & Tái ký' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setReportStyle(opt.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                reportStyle === opt.id
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={audioLoading}
            onClick={() => void handlePlayAudioBrief()}
            className="h-9 px-3.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#005aab] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {audioLoading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang đọc bản tin...</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>Nghe bản tin KPI</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGeneratePlan()}
            className="h-9 px-4 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {loading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>AI đang tổng hợp số liệu...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>Tạo Báo cáo &amp; Kế hoạch hành động</span>
              </>
            )}
          </button>
        </div>
      </div>

      {audioBriefUrl && (
        <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#005aab] inline-flex items-center gap-1.5">
              <Volume2 className="w-3.5 h-3.5" />
              <span>Bản tin giọng nói KPI &amp; Công nợ ({formatPeriodLabel(liveSnapshot.currentPeriod)})</span>
            </span>
            <audio controls autoPlay src={audioBriefUrl} className="h-8 max-w-full sm:w-80" />
          </div>
          {audioBriefScript && (
            <p className="text-[11px] text-slate-700 leading-relaxed">{audioBriefScript}</p>
          )}
        </div>
      )}

      {/* 4-column KPI Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">
            Doanh thu ({formatPeriodLabel(liveSnapshot.currentPeriod)})
          </div>
          <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
            {formatVND(liveSnapshot.currentPeriodKpi.totalFeePreTax)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">Tiến độ chỉ tiêu KPI</div>
          <div className="text-base font-bold text-[#005aab] tabular-nums mt-0.5">
            {monthlyTarget > 0 ? `${liveSnapshot.targetProgressPct}%` : 'Chưa đặt chỉ tiêu'}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">Chưa xuất hóa đơn</div>
          <div className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
            {formatVND(liveSnapshot.allTimeKpi.unbilledAmount)}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">HĐ sắp hết hạn / Quá hạn</div>
          <div className="text-base font-bold text-amber-800 tabular-nums mt-0.5">
            {liveSnapshot.expiringRenewals.length} hồ sơ
          </div>
        </div>
      </div>

      {!result ? (
        <div className="flex-1 min-h-[260px] rounded-xl border border-slate-200 bg-slate-50/50 p-6 flex flex-col items-center justify-center text-center gap-2">
          <Target className="w-8 h-8 text-[#005aab]" />
          <div className="text-sm font-semibold text-slate-900">
            Tổng hợp báo cáo kết quả kinh doanh &amp; Danh sách việc chốt KPI
          </div>
          <p className="text-xs text-slate-500 max-w-lg">
            Bấm <strong>Tạo Báo cáo &amp; Kế hoạch hành động</strong> để AI viết sẵn tin nhắn báo cáo nộp trưởng nhóm/Zalo và chỉ đích danh các hồ sơ cần xuất hóa đơn, thu nợ, gia hạn ngay.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left: Zalo Executive Report */}
          <div className="lg:col-span-5 space-y-3">
            {result.executiveSummary && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 space-y-1">
                <div className="text-xs font-bold text-[#005aab]">Đánh giá nhanh hiện trạng</div>
                <p className="text-xs text-slate-800 leading-relaxed">{result.executiveSummary}</p>
              </div>
            )}

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900">
                  Mẫu báo cáo sẵn sàng gửi Zalo / Nhóm
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyReport()}
                  className="h-7 px-2.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  {copiedReport ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700">Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white p-3 text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                {result.zaloReportText}
              </div>
            </div>
          </div>

          {/* Right: Action Plan */}
          <div className="lg:col-span-7 space-y-2.5">
            <div className="text-xs font-bold text-slate-900">
              Kế hoạch hành động ưu tiên ({result.actionItems.length} đầu việc)
            </div>
            <div className="space-y-2.5">
              {result.actionItems.map((item, idx) => {
                const matched = item.recordIds
                  .map((id) => recordById.get(id))
                  .filter((r): r is ContractRecord => Boolean(r));
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span
                          className={`font-bold ${
                            item.priority === 'HIGH'
                              ? 'text-rose-700'
                              : item.priority === 'LOW'
                              ? 'text-slate-500'
                              : 'text-amber-700'
                          }`}
                        >
                          {item.priority === 'HIGH'
                            ? '[Ưu tiên cao]'
                            : item.priority === 'LOW'
                            ? '[Bổ sung]'
                            : '[Nên làm]'}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-medium text-[#005aab]">
                          {categoryLabel(item.category)}
                        </span>
                        <span className="text-slate-300" aria-hidden="true">
                          ·
                        </span>
                        <span className="font-bold text-slate-900">{item.title}</span>
                      </div>
                      {item.targetValueText && (
                        <span className="text-xs font-semibold text-emerald-700 tabular-nums">
                          {item.targetValueText}
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>

                    {matched.length > 0 && (
                      <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 overflow-hidden">
                        {matched.map((rec) => (
                          <div
                            key={rec.id}
                            className="px-3 py-2 bg-slate-50/50 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 flex flex-wrap items-center gap-1.5 tabular-nums">
                              <span className="font-semibold text-slate-900 truncate max-w-xs">
                                {rec.customerName}
                              </span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-slate-500">{formatDateVN(rec.contractDate)}</span>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-slate-800">
                                {formatVND(rec.feePreTax)}
                              </span>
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
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
