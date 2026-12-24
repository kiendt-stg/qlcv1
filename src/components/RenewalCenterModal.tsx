import React, { useDeferredValue, useMemo, useState } from 'react';
import { BellRing, Copy, Search, SquarePen, X } from 'lucide-react';
import { DEFAULT_ZALO_TEMPLATE } from '../constants';
import { ContractRecord, ToastType } from '../types';
import { computeRenewalInfo, formatVND, parseRecordServices } from '../utils/formatters';

interface RenewalCenterModalProps {
  open: boolean;
  records: ContractRecord[];
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type RenewalFilterKey = 'EXPIRED_AND_60' | 'EXPIRED' | 'EXPIRING_30' | 'ALL';

export const RenewalCenterModal: React.FC<RenewalCenterModalProps> = ({
  open,
  records,
  onClose,
  showToast,
}) => {
  const [windowFilter, setWindowFilter] = useState<RenewalFilterKey>('EXPIRED_AND_60');
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [zaloTemplate, setZaloTemplate] = useState(DEFAULT_ZALO_TEMPLATE);

  // Precompute renewal metadata once per records change (not on every search keystroke)
  const baseBuckets = useMemo(() => {
    const enriched = records
      .map((rec) => ({
        rec,
        info: computeRenewalInfo(rec),
        svcs: parseRecordServices(rec).join(', '),
      }))
      .filter((item) => item.info.hasCycle)
      .sort((a, b) => (a.info.daysLeft ?? 99999) - (b.info.daysLeft ?? 99999));

    const expiredList = enriched.filter((i) => i.info.status === 'EXPIRED');
    const exp30List = enriched.filter(
      (i) => i.info.daysLeft !== null && i.info.daysLeft >= 0 && i.info.daysLeft <= 30
    );
    const needActionList = enriched.filter(
      (i) => i.info.status === 'EXPIRED' || i.info.status === 'EXPIRING_60'
    );

    return {
      enriched,
      expiredList,
      exp30List,
      needActionList,
      needActionCount: needActionList.length,
      expiredCount: expiredList.length,
      exp30Count: exp30List.length,
      allCount: enriched.length,
    };
  }, [records]);

  const filteredList = useMemo(() => {
    let list = baseBuckets.enriched;
    if (windowFilter === 'EXPIRED_AND_60') list = baseBuckets.needActionList;
    else if (windowFilter === 'EXPIRED') list = baseBuckets.expiredList;
    else if (windowFilter === 'EXPIRING_30') list = baseBuckets.exp30List;

    const kw = deferredSearch.trim().toLowerCase();
    if (!kw) return list;

    return list.filter(({ rec, svcs }) =>
      [rec.customerName, rec.taxId, rec.subscriberCode, svcs]
        .join(' ')
        .toLowerCase()
        .includes(kw)
    );
  }, [baseBuckets, windowFilter, deferredSearch]);

  if (!open) return null;

  const copyZaloMessage = async (rec: ContractRecord) => {
    const info = computeRenewalInfo(rec);
    const msg = (zaloTemplate || DEFAULT_ZALO_TEMPLATE)
      .replace(/\{TEN_KH\}/g, rec.customerName || 'Quý khách')
      .replace(/\{MST\}/g, rec.taxId || 'Đang cập nhật')
      .replace(/\{DICH_VU\}/g, parseRecordServices(rec).join(', ') || 'VNPT')
      .replace(/\{MA_TB\}/g, rec.subscriberCode || '')
      .replace(/\{NGAY_HET_HAN\}/g, info.expiryVN || '');

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(msg);
      } else {
        const ta = document.createElement('textarea');
        ta.value = msg;
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      showToast(`Đã sao chép tin nhắn nhắc gia hạn cho ${rec.customerName}!`, 'success');
    } catch {
      showToast('Không thể sao chép tự động, vui lòng thử lại.', 'error');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 sm:overflow-y-auto">
      <div className="mobile-touch-form bg-white rounded-none sm:rounded-2xl shadow-2xl max-w-4xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] border-0 sm:border sm:border-slate-200 sm:my-auto flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <div className="shrink-0 px-4 sm:px-6 pt-3.5 sm:pt-5 pb-3 border-b border-slate-100 bg-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <BellRing className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                Trung Tâm Nhắc Gia Hạn
              </h3>
              <p className="hidden sm:block text-xs text-slate-500">
                Chủ động chăm sóc hợp đồng sắp hết hạn &amp; sao chép nhanh tin nhắn Zalo 1 chạm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sticky Filter & Search Controls */}
        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-2.5 bg-slate-50/80 border-b border-slate-200/80 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap pb-0.5 sm:pb-0">
              <button
                type="button"
                onClick={() => setWindowFilter('EXPIRED_AND_60')}
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  windowFilter === 'EXPIRED_AND_60'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Cần xử lý ({baseBuckets.needActionCount})
              </button>
              <button
                type="button"
                onClick={() => setWindowFilter('EXPIRED')}
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  windowFilter === 'EXPIRED'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white text-red-700 border border-slate-200 hover:bg-red-50'
                }`}
              >
                Đã hết hạn ({baseBuckets.expiredCount})
              </button>
              <button
                type="button"
                onClick={() => setWindowFilter('EXPIRING_30')}
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  windowFilter === 'EXPIRING_30'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white text-amber-800 border border-slate-200 hover:bg-amber-50'
                }`}
              >
                Sắp hạn 30 ngày ({baseBuckets.exp30Count})
              </button>
              <button
                type="button"
                onClick={() => setWindowFilter('ALL')}
                className={`shrink-0 h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-bold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  windowFilter === 'ALL'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Tất cả ({baseBuckets.allCount})
              </button>
            </div>

            <div className="flex items-center gap-2 sm:min-w-[240px]">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm khách hàng, MST, mã TB..."
                  className="w-full h-10 sm:h-8 pl-8 pr-8 rounded-lg border border-slate-300 bg-white text-xs"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Xóa tìm kiếm"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowTemplateEditor((v) => !v)}
                title="Tùy chỉnh mẫu tin nhắn Zalo"
                className="h-10 sm:h-8 inline-flex items-center gap-1 px-3 sm:px-2.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold shrink-0 cursor-pointer"
              >
                <SquarePen className="w-3.5 h-3.5" />
                <span>Mẫu Zalo</span>
              </button>
            </div>
          </div>

          {showTemplateEditor && (
            <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-blue-900">
                  Mẫu tin nhắn Zalo (Biến:{' '}
                  <code className="font-mono bg-white px-1 rounded">{'{TEN_KH}'}</code>,{' '}
                  <code className="font-mono bg-white px-1 rounded">{'{MST}'}</code>,{' '}
                  <code className="font-mono bg-white px-1 rounded">{'{DICH_VU}'}</code>,{' '}
                  <code className="font-mono bg-white px-1 rounded">{'{MA_TB}'}</code>,{' '}
                  <code className="font-mono bg-white px-1 rounded">{'{NGAY_HET_HAN}'}</code>):
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setZaloTemplate(DEFAULT_ZALO_TEMPLATE);
                    showToast('Đã khôi phục mẫu tin nhắn Zalo chuẩn.', 'info');
                  }}
                  className="text-[11px] font-bold text-blue-700 hover:underline cursor-pointer"
                >
                  Khôi phục mẫu chuẩn
                </button>
              </div>
              <textarea
                rows={2}
                value={zaloTemplate}
                onChange={(e) => setZaloTemplate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-blue-200 bg-white text-xs leading-relaxed"
              />
            </div>
          )}
        </div>

        {/* Scrollable Content: Mobile Cards + Desktop Table */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3">
          {filteredList.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              Không có hợp đồng nào trong danh mục gia hạn này.
            </div>
          ) : (
            <>
              {/* Mobile Card List (Zero Horizontal Scroll) */}
              <div className="md:hidden space-y-2.5 tabular-nums">
                {filteredList.map(({ rec, info, svcs }) => {
                  const days = info.daysLeft ?? 0;
                  const statusTone =
                    info.status === 'EXPIRED'
                      ? 'bg-red-100 text-red-700'
                      : days <= 30
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-emerald-100 text-emerald-700';
                  const statusText =
                    info.status === 'EXPIRED'
                      ? `Quá hạn ${Math.abs(days)} ngày`
                      : `Còn ${days} ngày`;

                  return (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 shadow-2xs space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-extrabold text-slate-900 leading-snug">
                            {rec.customerName}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            MST: <span className="font-semibold text-slate-700">{rec.taxId || '—'}</span>
                            {rec.subscriberCode ? (
                              <>
                                {' · '}Mã TB: <span className="font-semibold text-slate-700">{rec.subscriberCode}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-md font-bold text-[10.5px] shrink-0 ${statusTone}`}>
                          {statusText}
                        </span>
                      </div>

                      <div className="text-[11.5px] font-semibold text-blue-700 leading-snug">
                        {svcs || 'VNPT'}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                        <div className="text-[11px] text-slate-600 space-y-0.5">
                          <div>
                            Hết hạn: <strong className="text-slate-900">{info.expiryVN}</strong>
                          </div>
                          <div>
                            Giá trị: <strong className="text-slate-900">{formatVND(rec.feePreTax)}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyZaloMessage(rec)}
                          className="h-9 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Copy Zalo</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop 7-Column Table */}
              <div className="hidden md:block rounded-2xl border border-slate-200 overflow-hidden">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-800 text-white sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 font-bold w-10 text-center">STT</th>
                      <th className="px-3 py-2.5 font-bold">Khách hàng / MST</th>
                      <th className="px-3 py-2.5 font-bold">Dịch vụ &amp; Mã TB</th>
                      <th className="px-3 py-2.5 font-bold text-center">Hết hạn</th>
                      <th className="px-3 py-2.5 font-bold text-center">Tình trạng</th>
                      <th className="px-3 py-2.5 font-bold text-right">Giá trị HĐ</th>
                      <th className="px-3 py-2.5 font-bold text-center">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {filteredList.map(({ rec, info, svcs }, idx) => {
                      const days = info.daysLeft ?? 0;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900">{rec.customerName}</div>
                            <div className="text-xs tabular-nums text-slate-500">
                              MST: {rec.taxId || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-semibold text-blue-700">{svcs}</div>
                            <div className="text-xs tabular-nums text-slate-500">
                              Mã TB: {rec.subscriberCode}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center tabular-nums font-bold">
                            {info.expiryVN}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            {info.status === 'EXPIRED' ? (
                              <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-bold text-[11px]">
                                Quá hạn {Math.abs(days)} ngày
                              </span>
                            ) : days <= 30 ? (
                              <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-[11px]">
                                Còn {days} ngày
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-bold text-[11px]">
                                Còn {days} ngày
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                            {formatVND(rec.feePreTax)}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => void copyZaloMessage(rec)}
                              className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Copy className="w-3 h-3" />
                              <span>Copy Zalo</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3 pb-safe border-t border-slate-100 bg-white flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500 hidden sm:inline">
            Nhấn <strong>Copy Zalo</strong> để sao chép sẵn nội dung và dán trực tiếp vào Zalo khách hàng.
          </span>
          <span className="text-[11px] font-semibold text-slate-600 sm:hidden tabular-nums">
            {filteredList.length} hợp đồng hiển thị
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-10 sm:h-8 px-5 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
