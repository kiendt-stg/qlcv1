import React, { useEffect, useMemo, useState } from 'react';
import { Clock, Lock, RotateCcw, Trash2, X } from 'lucide-react';
import { TRASH_RECORD_TTL_MS } from '../constants';
import { TrashedContractRecord } from '../types';
import { formatDateVN, formatVND, isRecordLocked, parseRecordServices } from '../utils/formatters';

interface TrashModalProps {
  open: boolean;
  items: TrashedContractRecord[];
  lockedPeriods: Record<string, boolean>;
  onClose: () => void;
  onRestore: (recordId: string) => Promise<void> | void;
  onRestoreAll: () => Promise<void> | void;
  onPermanentDelete: (recordId: string) => void;
  onEmptyTrash: () => void;
  onPruneExpired?: () => void;
}

function formatRemainingTime(deletedAt: string, nowMs: number): string {
  const deletedMs = new Date(deletedAt).getTime();
  if (!Number.isFinite(deletedMs)) return 'Còn 24g';
  const remainingMs = Math.max(0, deletedMs + TRASH_RECORD_TTL_MS - nowMs);
  const totalMinutes = Math.ceil(remainingMs / 60000);
  if (totalMinutes <= 1) return 'Sắp hết hạn (< 1 phút)';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0 && mins > 0) return `Còn ${hours}g ${mins}p`;
  if (hours > 0) return `Còn ${hours} giờ`;
  return `Còn ${mins} phút`;
}

function formatDeletedAtLabel(deletedAt: string): string {
  const d = new Date(deletedAt);
  if (Number.isNaN(d.getTime())) return deletedAt;
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  return `${hh}:${mm} (${dd}/${mo})`;
}

export const TrashModal: React.FC<TrashModalProps> = ({
  open,
  items,
  lockedPeriods,
  onClose,
  onRestore,
  onRestoreAll,
  onPermanentDelete,
  onEmptyTrash,
  onPruneExpired,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open) return;
    setNowMs(Date.now());
    onPruneExpired?.();
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 30000);
    return () => clearInterval(timer);
  }, [open, onPruneExpired]);

  const activeItems = useMemo(() => {
    return items
      .filter((item) => {
        const ms = new Date(item.deletedAt).getTime();
        return Number.isFinite(ms) && nowMs - ms < TRASH_RECORD_TTL_MS;
      })
      .slice()
      .sort((a, b) => new Date(b.deletedAt).getTime() - new Date(a.deletedAt).getTime());
  }, [items, nowMs]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-600 shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                <span>Thùng rác hợp đồng</span>
                <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-xs font-bold tabular-nums">
                  {activeItems.length}
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hợp đồng đã xóa được giữ lại trong <strong>24 giờ</strong> để khôi phục trước khi tự động xóa vĩnh viễn.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-slate-200/70 text-slate-500 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {activeItems.length > 0 && (
          <div className="px-5 py-2.5 border-b border-slate-100 bg-white flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-slate-600">
              Đang lưu giữ <strong>{activeItems.length}</strong> hợp đồng có thể khôi phục.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRestoreAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer shadow-2xs"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Khôi phục tất cả</span>
              </button>
              <button
                type="button"
                onClick={onEmptyTrash}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 text-xs font-bold transition cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Dọn sạch thùng rác</span>
              </button>
            </div>
          </div>
        )}

        <div className="p-4 sm:p-5 overflow-y-auto flex-1 space-y-2.5">
          {activeItems.length === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-center">
              <div className="w-14 h-14 rounded-2xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400 mb-3">
                <Trash2 className="w-7 h-7" />
              </div>
              <div className="text-sm font-bold text-slate-700">Thùng rác đang trống</div>
              <p className="text-xs text-slate-500 max-w-sm mt-1">
                Khi bạn xóa một hợp đồng, bản ghi sẽ được tạm giữ tại đây trong 24 giờ để bạn có thể khôi phục lại bất cứ lúc nào.
              </p>
            </div>
          ) : (
            activeItems.map((item) => {
              const rec = item.record;
              const recServices = parseRecordServices(rec);
              const remainingLabel = formatRemainingTime(item.deletedAt, nowMs);
              const deletedLabel = formatDeletedAtLabel(item.deletedAt);
              const periodLocked = isRecordLocked(rec, lockedPeriods);

              return (
                <div
                  key={`${rec.id}_${item.deletedAt}`}
                  className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 hover:bg-slate-50 transition flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-extrabold text-slate-900 truncate">
                        {rec.customerName || '(Không tên khách hàng)'}
                      </span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                        <Clock className="w-3 h-3" />
                        <span>{remainingLabel}</span>
                      </span>
                      {periodLocked && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 text-[10px] font-bold">
                          <Lock className="w-3 h-3 text-amber-600" />
                          <span>Kỳ đã chốt</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <span>
                        Ngày HĐ: <strong>{formatDateVN(rec.contractDate)}</strong>
                      </span>
                      {rec.subscriberCode && (
                        <span>
                          Mã TB: <strong className="font-mono">{rec.subscriberCode}</strong>
                        </span>
                      )}
                      {rec.paymentCode && (
                        <span>
                          Mã TT: <strong className="font-mono">{rec.paymentCode}</strong>
                        </span>
                      )}
                      <span>
                        Phí DV:{' '}
                        <strong className="text-blue-700 tabular-nums">
                          {formatVND(rec.feePreTax)}
                        </strong>
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      {recServices.length > 0 && (
                        <span className="truncate max-w-md">
                          Dịch vụ: <strong className="text-slate-700">{recServices.join(', ')}</strong>
                        </span>
                      )}
                      <span>•</span>
                      <span>Đã xóa lúc {deletedLabel}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onRestore(rec.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition cursor-pointer shadow-2xs"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Khôi phục</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onPermanentDelete(rec.id)}
                      title="Xóa vĩnh viễn khỏi thùng rác"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white hover:bg-red-50 text-red-600 border border-red-200 text-xs font-semibold transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa hẳn</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold transition cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
