import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSignature,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { ContractRecord, CustomerDirectoryItem, SavedCustomerEntry, ToastType } from '../types';
import { formatDateVN, formatPeriodLabel } from '../utils/formatters';
import { GeneratedContractMeta } from '../utils/generatedContractStore';
import {
  AiAuditReviewResult,
  WorkspaceAuditFinding,
  auditWorkspaceRecords,
  requestAiAuditReview,
} from '../utils/aiWorkspaceTools';

interface AiAuditPanelProps {
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  generatedContracts: GeneratedContractMeta[];
  lockedPeriods: Record<string, boolean>;
  selectedPeriod: string;
  onEditRecord: (record: ContractRecord) => void;
  onExportWordRecord: (record: ContractRecord) => void;
  onSyncRecordFromDirectory: (
    record: ContractRecord,
    dir: CustomerDirectoryItem
  ) => Promise<void>;
  onBulkSyncFromDirectory: (
    items: Array<{ record: ContractRecord; dir: CustomerDirectoryItem }>
  ) => Promise<void>;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AiAuditPanel: React.FC<AiAuditPanelProps> = ({
  records,
  savedCustomers,
  generatedContracts,
  lockedPeriods,
  selectedPeriod,
  onEditRecord,
  onExportWordRecord,
  onSyncRecordFromDirectory,
  onBulkSyncFromDirectory,
  showToast,
}) => {
  const [scopePeriod, setScopePeriod] = useState<'CURRENT' | 'ALL'>(
    selectedPeriod && selectedPeriod !== 'ALL' ? 'CURRENT' : 'ALL'
  );
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'ERROR' | 'WARNING' | 'SYNCABLE'>('ALL');
  const [aiLoading, setAiLoading] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [aiReview, setAiReview] = useState<AiAuditReviewResult | null>(null);

  const effectivePeriod =
    scopePeriod === 'CURRENT' && selectedPeriod && selectedPeriod !== 'ALL'
      ? selectedPeriod
      : 'ALL';

  const report = useMemo(
    () =>
      auditWorkspaceRecords({
        records,
        savedCustomers,
        generatedContracts,
        lockedPeriods,
        periodFilter: effectivePeriod,
      }),
    [records, savedCustomers, generatedContracts, lockedPeriods, effectivePeriod]
  );

  const recordById = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    records.forEach((r) => map.set(r.id, r));
    return map;
  }, [records]);

  const filteredFindings = useMemo(() => {
    if (severityFilter === 'ERROR') {
      return report.findings.filter((f) => f.severity === 'ERROR');
    }
    if (severityFilter === 'WARNING') {
      return report.findings.filter((f) => f.severity === 'WARNING');
    }
    if (severityFilter === 'SYNCABLE') {
      return report.findings.filter((f) => f.canSyncFromDirectory);
    }
    return report.findings;
  }, [report.findings, severityFilter]);

  const syncablePairs = useMemo(() => {
    const seen = new Set<string>();
    const pairs: Array<{ record: ContractRecord; dir: CustomerDirectoryItem }> = [];
    report.findings.forEach((f) => {
      if (!f.canSyncFromDirectory || !f.directoryMatch || seen.has(f.recordId)) return;
      const rec = recordById.get(f.recordId);
      if (!rec) return;
      seen.add(f.recordId);
      pairs.push({ record: rec, dir: f.directoryMatch });
    });
    return pairs;
  }, [report.findings, recordById]);

  const handleRunAiReview = async () => {
    setAiLoading(true);
    try {
      const result = await requestAiAuditReview({
        periodLabel:
          effectivePeriod === 'ALL' ? 'Toàn bộ dữ liệu' : `Kỳ ${formatPeriodLabel(effectivePeriod)}`,
        report,
      });
      setAiReview(result);
      showToast('AI đã hoàn tất rà soát và lập danh sách ưu tiên xử lý.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể chạy kiểm tra AI.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleBulkSync = async () => {
    if (syncablePairs.length === 0) return;
    setSyncingAll(true);
    try {
      await onBulkSyncFromDirectory(syncablePairs);
    } finally {
      setSyncingAll(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col">
      {/* Scope & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {selectedPeriod && selectedPeriod !== 'ALL' && (
              <button
                type="button"
                onClick={() => {
                  setScopePeriod('CURRENT');
                  setAiReview(null);
                }}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap cursor-pointer ${
                  scopePeriod === 'CURRENT'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kỳ {formatPeriodLabel(selectedPeriod)}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setScopePeriod('ALL');
                setAiReview(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition whitespace-nowrap cursor-pointer ${
                scopePeriod === 'ALL'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Toàn bộ công việc
            </button>
          </div>

          <div className="inline-flex items-center p-1 bg-slate-100 rounded-lg">
            {[
              { id: 'ALL' as const, label: `Tất cả (${report.findings.length})` },
              { id: 'ERROR' as const, label: `Lỗi (${report.errorCount})` },
              { id: 'WARNING' as const, label: `Cảnh báo (${report.warningCount})` },
              { id: 'SYNCABLE' as const, label: `Đồng bộ được (${report.syncableCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSeverityFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap cursor-pointer tabular-nums ${
                  severityFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {syncablePairs.length > 0 && (
            <button
              type="button"
              disabled={syncingAll}
              onClick={() => void handleBulkSync()}
              className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {syncingAll ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              <span>Đồng bộ {syncablePairs.length} hồ sơ từ Danh bạ</span>
            </button>
          )}
          <button
            type="button"
            disabled={aiLoading}
            onClick={() => void handleRunAiReview()}
            className="h-9 px-3.5 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {aiLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            <span>AI Đánh giá &amp; Chốt sổ</span>
          </button>
        </div>
      </div>

      {/* 4-column Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">Hợp đồng đã kiểm tra</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
            {report.checkedCount}
          </div>
        </div>
        <div className="rounded-lg border border-rose-200 bg-rose-50/60 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-rose-700">Lỗi cần sửa ngay</div>
          <div className="text-lg font-bold text-rose-700 tabular-nums mt-0.5">
            {report.errorCount}
          </div>
        </div>
        <div className="rounded-lg border border-amber-200 bg-amber-50/60 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-amber-800">Cảnh báo thiếu mã / lưu ý</div>
          <div className="text-lg font-bold text-amber-800 tabular-nums mt-0.5">
            {report.warningCount}
          </div>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-emerald-800">Có thể tự đồng bộ</div>
          <div className="text-lg font-bold text-emerald-800 tabular-nums mt-0.5">
            {syncablePairs.length}
          </div>
        </div>
      </div>

      {/* AI Deep Review Box */}
      {aiReview && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {aiReview.overallReadiness === 'READY' ? (
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
              ) : aiReview.overallReadiness === 'BLOCKED' ? (
                <ShieldAlert className="w-5 h-5 text-rose-600" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-amber-600" />
              )}
              <h3 className="text-sm font-bold text-slate-900">
                {aiReview.overallReadiness === 'READY'
                  ? 'Hồ sơ sẵn sàng xuất hợp đồng & chốt sổ'
                  : aiReview.overallReadiness === 'BLOCKED'
                  ? 'Cần khắc phục lỗi nghiêm trọng trước khi chốt sổ'
                  : 'Cần rà soát bổ sung một số thông tin'}
              </h3>
            </div>
            <span className="text-xs text-slate-500">Đề xuất kiểm soát hồ sơ</span>
          </div>

          {aiReview.executiveSummary && (
            <p className="text-xs text-slate-700 leading-relaxed">{aiReview.executiveSummary}</p>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            {aiReview.priorityActions.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  Việc nên xử lý theo thứ tự ưu tiên
                </div>
                <div className="space-y-1.5">
                  {aiReview.priorityActions.map((act, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-0.5"
                    >
                      <div className="font-semibold text-slate-900 flex items-center gap-2">
                        <span
                          className={
                            act.priority === 'HIGH'
                              ? 'text-rose-600'
                              : act.priority === 'LOW'
                              ? 'text-slate-500'
                              : 'text-amber-700'
                          }
                        >
                          {act.priority === 'HIGH'
                            ? '[Ưu tiên cao]'
                            : act.priority === 'LOW'
                            ? '[Lưu ý]'
                            : '[Nên sửa]'}
                        </span>
                        <span>{act.title}</span>
                      </div>
                      <p className="text-slate-600 leading-relaxed">{act.actionStep}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {aiReview.closingChecklist.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-800">
                  Checklist trước khi in hợp đồng / chốt sổ
                </div>
                <ul className="rounded-lg border border-slate-200 bg-white p-3 space-y-1.5 text-xs text-slate-700">
                  {aiReview.closingChecklist.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Findings List */}
      {filteredFindings.length === 0 ? (
        <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 py-10 px-4 text-center flex flex-col items-center justify-center gap-2">
          <ShieldCheck className="w-8 h-8 text-emerald-600" />
          <div className="text-sm font-semibold text-slate-900">
            Không phát hiện sai sót nào trong phạm vi đang chọn
          </div>
          <p className="text-xs text-slate-500 max-w-md">
            Dữ liệu khách hàng, mã hợp đồng, hóa đơn và thanh toán đang đồng bộ ổn định. Bạn vẫn có thể bấm "AI Đánh giá &amp; Chốt sổ" để xác nhận lần cuối.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
          <div className="divide-y divide-slate-200">
            {filteredFindings.map((f: WorkspaceAuditFinding) => {
              const targetRec = recordById.get(f.recordId);
              return (
                <div
                  key={f.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/80 transition"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`font-semibold inline-flex items-center gap-1 ${
                          f.severity === 'ERROR' ? 'text-rose-700' : 'text-amber-700'
                        }`}
                      >
                        {f.severity === 'ERROR' ? (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>{f.title}</span>
                      </span>
                      <span className="text-slate-300" aria-hidden="true">
                        ·
                      </span>
                      <span className="font-semibold text-slate-900 truncate max-w-xs">
                        {f.customerName}
                      </span>
                      {f.taxId && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono text-[11px] text-slate-600 tabular-nums">
                            MST {f.taxId}
                          </span>
                        </>
                      )}
                      {f.contractDate && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] text-slate-500 tabular-nums">
                            {formatDateVN(f.contractDate)}
                          </span>
                        </>
                      )}
                      {f.locked && (
                        <>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">Đã chốt sổ</span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 leading-relaxed">
                      <span className="text-slate-500">{f.service}: </span>
                      {f.detail}
                    </div>
                  </div>

                  {targetRec && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {f.canSyncFromDirectory && f.directoryMatch && (
                        <button
                          type="button"
                          onClick={() => void onSyncRecordFromDirectory(targetRec, f.directoryMatch!)}
                          className="h-8 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Đồng bộ Danh bạ</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onEditRecord(targetRec)}
                        className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Mở sửa</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onExportWordRecord(targetRec)}
                        className="h-8 px-2.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <FileSignature className="w-3 h-3" />
                        <span>Xuất HĐ</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
