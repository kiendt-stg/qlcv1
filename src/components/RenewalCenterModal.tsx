import React, { useMemo, useState } from 'react';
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
  const [showTemplateEditor, setShowTemplateEditor] = useState(false);
  const [zaloTemplate, setZaloTemplate] = useState(DEFAULT_ZALO_TEMPLATE);

  const stats = useMemo(() => {
    const enriched = records
      .map((rec) => ({ rec, info: computeRenewalInfo(rec) }))
      .filter((item) => item.info.hasCycle);

    const expiredList = enriched.filter((i) => i.info.status === 'EXPIRED');
    const exp30List = enriched.filter(
      (i) => i.info.daysLeft !== null && i.info.daysLeft >= 0 && i.info.daysLeft <= 30
    );
    const needActionList = enriched.filter(
      (i) => i.info.status === 'EXPIRED' || i.info.status === 'EXPIRING_60'
    );

    let list = enriched;
    if (windowFilter === 'EXPIRED_AND_60') list = needActionList;
    else if (windowFilter === 'EXPIRED') list = expiredList;
    else if (windowFilter === 'EXPIRING_30') list = exp30List;

    const kw = search.trim().toLowerCase();
    if (kw) {
      list = list.filter(({ rec }) =>
        [rec.customerName, rec.taxId, rec.subscriberCode, parseRecordServices(rec).join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(kw)
      );
    }

    list = list.slice().sort((a, b) => (a.info.daysLeft ?? 99999) - (b.info.daysLeft ?? 99999));

    return {
      needActionCount: needActionList.length,
      expiredCount: expiredList.length,
      exp30Count: exp30List.length,
      allCount: enriched.length,
      list,
    };
  }, [records, windowFilter, search]);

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
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[90] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-5 sm:p-6 border border-slate-200 my-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Trung Tâm Nhắc Gia Hạn Dịch Vụ
              </h3>
              <p className="text-xs text-slate-500">
                Chủ động chăm sóc hợp đồng sắp hết hạn & sao chép nhanh tin nhắn Zalo 1 chạm
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 bg-slate-50 p-2.5 rounded-xl border border-slate-200/80">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWindowFilter('EXPIRED_AND_60')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                windowFilter === 'EXPIRED_AND_60'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Cần xử lý ({stats.needActionCount})
            </button>
            <button
              type="button"
              onClick={() => setWindowFilter('EXPIRED')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                windowFilter === 'EXPIRED'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-white text-red-700 border border-slate-200 hover:bg-red-50'
              }`}
            >
              Đã hết hạn ({stats.expiredCount})
            </button>
            <button
              type="button"
              onClick={() => setWindowFilter('EXPIRING_30')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                windowFilter === 'EXPIRING_30'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-white text-amber-800 border border-slate-200 hover:bg-amber-50'
              }`}
            >
              Sắp hạn 30 ngày ({stats.exp30Count})
            </button>
            <button
              type="button"
              onClick={() => setWindowFilter('ALL')}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                windowFilter === 'ALL'
                  ? 'bg-blue-600 text-white shadow-2xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả ({stats.allCount})
            </button>
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial min-w-[200px]">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm khách hàng, MST, mã TB..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setShowTemplateEditor((v) => !v)}
              title="Tùy chỉnh mẫu tin nhắn Zalo"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold shrink-0 cursor-pointer"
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
                Mẫu tin nhắn Zalo tự động (Biến hỗ trợ:{' '}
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

        <div className="rounded-2xl border border-slate-200 overflow-hidden max-h-[48vh] overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-800 text-white sticky top-0 z-10">
              <tr>
                <th className="px-3 py-2.5 font-bold w-10 text-center">STT</th>
                <th className="px-3 py-2.5 font-bold">Khách hàng / MST</th>
                <th className="px-3 py-2.5 font-bold">Dịch vụ & Mã TB</th>
                <th className="px-3 py-2.5 font-bold text-center">Hết hạn</th>
                <th className="px-3 py-2.5 font-bold text-center">Tình trạng</th>
                <th className="px-3 py-2.5 font-bold text-right">Giá trị HĐ</th>
                <th className="px-3 py-2.5 font-bold text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {stats.list.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Không có hợp đồng nào trong danh mục gia hạn này.
                  </td>
                </tr>
              ) : (
                stats.list.map(({ rec, info }, idx) => {
                  const svcs = parseRecordServices(rec).join(', ');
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
                      <td className="px-3 py-2.5 text-right font-bold">
                        {formatVND(rec.feePreTax)}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => copyZaloMessage(rec)}
                          className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy Zalo</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            Nhấn <strong>Copy Zalo</strong> để sao chép sẵn nội dung và dán trực tiếp vào Zalo khách hàng.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
