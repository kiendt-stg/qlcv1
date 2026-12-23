import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  ImagePlus,
  Landmark,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  formatVND,
  getTodayISODate,
  isRecordLocked,
  parseRecordServices,
} from '../utils/formatters';
import { prepareFileForOcr } from '../utils/ocr';
import {
  AiPaymentMatchItem,
  requestAiReconcilePayments,
} from '../utils/aiWorkspaceTools';

interface AiBankReconcilePanelProps {
  records: ContractRecord[];
  lockedPeriods: Record<string, boolean>;
  onBulkMarkPaid: (
    updates: Array<{ recordId: string; paymentDate: string }>
  ) => Promise<void>;
  showToast: (msg: string, type?: ToastType) => void;
}

interface EditableMatchRow extends AiPaymentMatchItem {
  selected: boolean;
  chosenRecordId: string;
  chosenPaymentDate: string;
}

export const AiBankReconcilePanel: React.FC<AiBankReconcilePanelProps> = ({
  records,
  lockedPeriods,
  onBulkMarkPaid,
  showToast,
}) => {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const [statementText, setStatementText] = useState('');
  const [attachedImages, setAttachedImages] = useState<
    Array<{ dataUrl: string; mimeType: string; name: string }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [applying, setApplying] = useState(false);
  const [summaryText, setSummaryText] = useState('');
  const [rows, setRows] = useState<EditableMatchRow[]>([]);

  const unpaidRecords = useMemo(() => {
    return records
      .filter((r) => !r.paymentDate || !r.paymentDate.trim())
      .map((rec) => ({
        rec,
        metrics: computeRecordMetrics(rec, 'ALL'),
        locked: isRecordLocked(rec, lockedPeriods),
      }));
  }, [records, lockedPeriods]);

  const recordById = useMemo(() => {
    const map = new Map<string, { rec: ContractRecord; feeAfterTax: number; locked: boolean }>();
    records.forEach((rec) => {
      const m = computeRecordMetrics(rec, 'ALL');
      map.set(rec.id, {
        rec,
        feeAfterTax: m.feeAfterTax,
        locked: isRecordLocked(rec, lockedPeriods),
      });
    });
    return map;
  }, [records, lockedPeriods]);

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 5 - attachedImages.length);
    e.target.value = '';
    if (files.length === 0) return;

    try {
      const added: Array<{ dataUrl: string; mimeType: string; name: string }> = [];
      for (const file of files) {
        const prepared = await prepareFileForOcr(file);
        const match = /^data:([^;]+);/i.exec(prepared);
        added.push({
          dataUrl: prepared,
          mimeType: match?.[1] || file.type || 'image/jpeg',
          name: file.name,
        });
      }
      setAttachedImages((prev) => [...prev, ...added].slice(0, 5));
      showToast(`Đã đính kèm ${added.length} ảnh chuyển khoản / UNC.`, 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc ảnh đã chọn.', 'error');
    }
  };

  const handleExcelPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const XLSX = await import('xlsx');
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.Sheets[wb.SheetNames[0]];
      const rowsArr = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, { header: 1 });
      const lines = rowsArr
        .slice(0, 120)
        .map((row) =>
          (Array.isArray(row) ? row : [])
            .map((cell) => String(cell ?? '').trim())
            .filter(Boolean)
            .join(' | ')
        )
        .filter((line) => line.length > 3);

      if (lines.length === 0) {
        showToast('Không đọc được dòng dữ liệu nào trong file sao kê.', 'warning');
        return;
      }
      setStatementText((prev) =>
        prev.trim() ? `${prev.trim()}\n${lines.join('\n')}` : lines.join('\n')
      );
      showToast(`Đã nạp ${lines.length} dòng từ file "${file.name}".`, 'success');
    } catch {
      showToast('Không thể đọc file Excel/CSV sao kê ngân hàng.', 'error');
    }
  };

  const handleRunReconcile = async () => {
    if (loading) return;
    if (!statementText.trim() && attachedImages.length === 0) {
      showToast('Vui lòng dán nội dung sao kê/SMS hoặc tải ảnh Ủy nhiệm chi.', 'warning');
      return;
    }
    if (unpaidRecords.length === 0) {
      showToast('Tất cả công việc hiện tại đều đã ghi nhận thanh toán.', 'info');
      return;
    }

    setLoading(true);
    try {
      const res = await requestAiReconcilePayments({
        statementText,
        images: attachedImages,
        records,
      });
      const today = getTodayISODate();
      setSummaryText(res.summary);
      setRows(
        res.matches.map((m) => {
          const info = m.matchedRecordId ? recordById.get(m.matchedRecordId) : undefined;
          const canAutoSelect = Boolean(
            m.matchedRecordId && info && !info.locked && (m.confidence === 'HIGH' || m.confidence === 'MEDIUM')
          );
          return {
            ...m,
            selected: canAutoSelect,
            chosenRecordId: m.matchedRecordId,
            chosenPaymentDate: m.transferDate || today,
          };
        })
      );
      showToast(`AI đã đọc xong ${res.matches.length} giao dịch để đối soát.`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể đối soát chuyển khoản.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const selectedValidUpdates = useMemo(() => {
    const dedup = new Map<string, string>();
    rows.forEach((row) => {
      if (!row.selected || !row.chosenRecordId || !row.chosenPaymentDate) return;
      const target = recordById.get(row.chosenRecordId);
      if (!target || target.locked) return;
      dedup.set(row.chosenRecordId, row.chosenPaymentDate);
    });
    return Array.from(dedup.entries()).map(([recordId, paymentDate]) => ({
      recordId,
      paymentDate,
    }));
  }, [rows, recordById]);

  const handleConfirmMarkPaid = async () => {
    if (selectedValidUpdates.length === 0 || applying) return;
    setApplying(true);
    try {
      await onBulkMarkPaid(selectedValidUpdates);
      setRows((prev) =>
        prev.map((row) =>
          selectedValidUpdates.some((u) => u.recordId === row.chosenRecordId)
            ? { ...row, selected: false }
            : row
        )
      );
    } finally {
      setApplying(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col">
      {/* Top 3-column Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">Hồ sơ đang chờ thanh toán</div>
          <div className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
            {unpaidRecords.length}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">Tổng giá trị chưa thu (sau VAT)</div>
          <div className="text-lg font-bold text-amber-800 tabular-nums mt-0.5">
            {formatVND(unpaidRecords.reduce((acc, i) => acc + i.metrics.feeAfterTax, 0))}
          </div>
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
          <div className="text-[11px] font-medium text-slate-500">Giao dịch sẵn sàng gạch nợ</div>
          <div className="text-lg font-bold text-emerald-700 tabular-nums mt-0.5">
            {selectedValidUpdates.length}
          </div>
        </div>
      </div>

      {/* Input Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Landmark className="w-4 h-4 text-[#005aab]" />
              <span>Nạp Sao kê / SMS / Ảnh Chuyển khoản</span>
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => excelInputRef.current?.click()}
                className="h-7 px-2.5 rounded-md bg-white hover:bg-emerald-50 border border-slate-200 text-[11px] font-semibold text-emerald-700 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>File Excel</span>
              </button>
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                className="h-7 px-2.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-[11px] font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ImagePlus className="w-3.5 h-3.5" />
                <span>Ảnh CK ({attachedImages.length}/5)</span>
              </button>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleExcelPick(e)}
                className="hidden"
              />
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => void handleImagePick(e)}
                className="hidden"
              />
            </div>
          </div>

          <textarea
            rows={6}
            value={statementText}
            onChange={(e) => setStatementText(e.target.value)}
            placeholder="Dán tin nhắn biến động số dư hoặc các dòng sao kê ngân hàng tại đây (VD: 12/12/2026 +2.340.000 VND CTY TNHH MINH ANH TT HOA DON 0001245)..."
            className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs leading-relaxed"
          />

          {attachedImages.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {attachedImages.map((img, idx) => (
                <div
                  key={`${img.name}_${idx}`}
                  className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px]"
                >
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    className="w-7 h-7 rounded object-cover border border-slate-200"
                  />
                  <span className="max-w-[110px] truncate text-slate-700">{img.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedImages((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-slate-400 hover:text-rose-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleRunReconcile()}
            className="w-full h-10 rounded-xl bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI đang đọc &amp; ghép từng giao dịch...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>AI Đối soát &amp; Gợi ý gạch nợ</span>
              </>
            )}
          </button>
        </div>

        {/* Reconciliation Results */}
        <div className="lg:col-span-7 flex flex-col gap-3">
          {rows.length === 0 ? (
            <div className="flex-1 min-h-[260px] rounded-xl border border-slate-200 bg-slate-50/50 p-6 flex flex-col items-center justify-center text-center gap-2">
              <Landmark className="w-8 h-8 text-[#005aab]" />
              <div className="text-sm font-semibold text-slate-900">
                Đối soát chuyển khoản thông minh &amp; Gạch nợ 1 chạm
              </div>
              <p className="text-xs text-slate-500 max-w-md">
                Tải ảnh Ủy nhiệm chi khách gửi qua Zalo hoặc dán sao kê ngân hàng để AI tự ghép theo số tiền, tên khách hàng, số hóa đơn và mã thanh toán.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white overflow-hidden flex-1 flex flex-col">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-slate-700 font-medium">
                  {summaryText || `Tìm thấy ${rows.length} giao dịch`}
                </div>
                <button
                  type="button"
                  disabled={selectedValidUpdates.length === 0 || applying}
                  onClick={() => void handleConfirmMarkPaid()}
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {applying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  )}
                  <span>Gạch nợ {selectedValidUpdates.length} hồ sơ đã chọn</span>
                </button>
              </div>

              <div className="divide-y divide-slate-200 max-h-[420px] overflow-y-auto">
                {rows.map((row) => {
                  const chosenInfo = row.chosenRecordId
                    ? recordById.get(row.chosenRecordId)
                    : undefined;
                  return (
                    <div key={row.id} className="p-3.5 space-y-2 hover:bg-slate-50/70">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            disabled={!row.chosenRecordId || Boolean(chosenInfo?.locked)}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, selected: e.target.checked } : r
                                )
                              )
                            }
                            className="mt-0.5 rounded border-slate-300 text-emerald-600"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <div className="text-xs font-bold text-slate-900 tabular-nums flex flex-wrap items-center gap-2">
                              <span className="text-emerald-700">+{formatVND(row.amount)}</span>
                              {row.transferDate && (
                                <>
                                  <span className="text-slate-300" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-slate-600 font-medium">
                                    {formatDateVN(row.transferDate)}
                                  </span>
                                </>
                              )}
                              {row.payerName && (
                                <>
                                  <span className="text-slate-300" aria-hidden="true">
                                    ·
                                  </span>
                                  <span className="text-slate-800">{row.payerName}</span>
                                </>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-600 break-words">
                              {row.description}
                            </div>
                          </div>
                        </label>

                        <span
                          className={`text-[11px] font-semibold whitespace-nowrap ${
                            row.confidence === 'HIGH'
                              ? 'text-emerald-700'
                              : row.confidence === 'MEDIUM'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {row.confidence === 'HIGH'
                            ? 'Khớp chính xác'
                            : row.confidence === 'MEDIUM'
                            ? 'Cần kiểm tra lại'
                            : 'Chưa khớp rõ'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pl-6">
                        <div className="sm:col-span-8">
                          <select
                            value={row.chosenRecordId}
                            onChange={(e) => {
                              const nextRecId = e.target.value;
                              const nextInfo = nextRecId ? recordById.get(nextRecId) : undefined;
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id
                                    ? {
                                        ...r,
                                        chosenRecordId: nextRecId,
                                        selected: Boolean(nextRecId && !nextInfo?.locked),
                                      }
                                    : r
                                )
                              );
                            }}
                            className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="">-- Chọn hồ sơ công việc khớp --</option>
                            {unpaidRecords.map(({ rec, metrics, locked }) => (
                              <option key={rec.id} value={rec.id} disabled={locked}>
                                {rec.customerName} ({parseRecordServices(rec)[0] || rec.service}) —{' '}
                                {formatVND(metrics.feeAfterTax)}
                                {rec.invoiceNo ? ` · HĐ ${rec.invoiceNo}` : ''}
                                {locked ? ' [Đã khóa kỳ]' : ''}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="sm:col-span-4">
                          <input
                            type="date"
                            value={row.chosenPaymentDate}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((r) =>
                                  r.id === row.id ? { ...r, chosenPaymentDate: e.target.value } : r
                                )
                              )
                            }
                            className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                          />
                        </div>
                      </div>

                      {row.matchReason && (
                        <div className="pl-6 text-[11px] text-slate-500">
                          Lý do ghép: {row.matchReason}
                          {chosenInfo?.locked && (
                            <span className="text-rose-600 font-semibold ml-1.5">
                              (Kỳ của hồ sơ này đã chốt sổ)
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
