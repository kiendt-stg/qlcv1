import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, PieChart, TrendingUp, X } from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  formatPeriodLabel,
  formatVND,
  getYearMonth,
  parseRecordServices,
} from '../utils/formatters';

interface DebtStatusModalProps {
  open: boolean;
  records: ContractRecord[];
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const DebtStatusModal: React.FC<DebtStatusModalProps> = ({
  open,
  records,
  onClose,
  showToast,
}) => {
  const [monthFilter, setMonthFilter] = useState('ALL');

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    records.forEach((r) => {
      const cm = getYearMonth(r.contractDate);
      if (cm) months.add(cm);
    });
    return Array.from(months).sort().reverse();
  }, [records]);

  const summary = useMemo(() => {
    const list = records.filter(
      (r) => monthFilter === 'ALL' || getYearMonth(r.contractDate) === monthFilter
    );

    let revPreTax = 0;
    let revAfterTax = 0;
    let equipPreTax = 0;
    let equipAfterTax = 0;
    let equipQty = 0;
    let billedCount = 0;
    let paidAfterTax = 0;
    let paidPreTax = 0;
    let paidCount = 0;
    let billedUnpaidAfterTax = 0;
    let billedUnpaidPreTax = 0;
    let billedUnpaidCount = 0;
    let unbilledAfterTax = 0;
    let unbilledPreTax = 0;
    let unbilledCount = 0;

    list.forEach((r) => {
      const m = computeRecordMetrics(r, 'ALL');

      // Chỉ tính doanh thu và công nợ đối với thuê bao đã xuất hóa đơn
      if (m.hasInvoiceDate) {
        billedCount++;
        revPreTax += m.feePreTax;
        revAfterTax += m.feeAfterTax;
        equipPreTax += m.equipFeePreTax;
        equipAfterTax += m.equipAfterTax;
        equipQty += m.equipQty;

        if (m.isPaid) {
          paidAfterTax += m.feeAfterTax;
          paidPreTax += m.feePreTax + m.equipFeePreTax;
          paidCount++;
        } else {
          billedUnpaidAfterTax += m.feeAfterTax;
          billedUnpaidPreTax += m.feePreTax + m.equipFeePreTax;
          billedUnpaidCount++;
        }
      } else {
        unbilledAfterTax += m.feeAfterTax;
        unbilledPreTax += m.feePreTax + m.equipFeePreTax;
        unbilledCount++;
      }
    });

    const pctPaid = revAfterTax > 0 ? Math.round((paidAfterTax / revAfterTax) * 100) : 0;
    const pctUnpaid = revAfterTax > 0 ? Math.max(0, 100 - pctPaid) : 0;

    return {
      list,
      billedCount,
      revPreTax,
      revAfterTax,
      equipPreTax,
      equipAfterTax,
      equipQty,
      paidAfterTax,
      paidPreTax,
      paidCount,
      billedUnpaidAfterTax,
      billedUnpaidPreTax,
      billedUnpaidCount,
      unbilledAfterTax,
      unbilledPreTax,
      unbilledCount,
      pctPaid,
      pctUnpaid,
    };
  }, [records, monthFilter]);

  if (!open) return null;

  const exportDebtToExcel = async () => {
    const XLSX = await import('xlsx');
    const rows = summary.list.map((r, i) => {
      const m = computeRecordMetrics(r, 'ALL');
      return {
        STT: i + 1,
        'Ngày tạo HĐ': formatDateVN(r.contractDate),
        'Mã thanh toán': r.paymentCode,
        'Mã thuê bao': r.subscriberCode,
        'Khách hàng': r.customerName,
        'MST/CCCD': r.taxId || '',
        'Dịch vụ': parseRecordServices(r).join(', '),
        'Phí DV trước thuế': m.feePreTax,
        'Phí thiết bị': m.equipFeePreTax,
        'Thuế (%)': m.taxRatePct,
        'Tiền thuế DV': m.serviceTaxAmount,
        'Tổng sau thuế': m.feeAfterTax,
        'Trạng thái': m.statusLabel,
        'Số hóa đơn': r.invoiceNo || '',
        'Ngày thanh toán': r.paymentDate ? formatDateVN(r.paymentDate) : '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'BaoCaoCongNo');
    XLSX.writeFile(wb, `VNPT_CongNo_${monthFilter === 'ALL' ? 'TatCa' : monthFilter}.xlsx`);
    showToast('Đã xuất báo cáo công nợ ra Excel!', 'success');
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[90] flex items-end sm:items-center justify-center p-0 sm:p-4 sm:overflow-y-auto">
      <div className="mobile-touch-form bg-white rounded-none sm:rounded-2xl shadow-2xl max-w-3xl w-full h-[100dvh] sm:h-auto sm:max-h-[92vh] border-0 sm:border sm:border-slate-200 sm:my-auto flex flex-col overflow-hidden">
        {/* Sticky Header */}
        <div className="shrink-0 px-4 sm:px-6 pt-3.5 sm:pt-5 pb-3 border-b border-slate-100 bg-white space-y-2.5 sm:space-y-0 sm:flex sm:items-center sm:justify-between sm:gap-3">
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                <PieChart className="w-4 h-4 sm:w-5 sm:h-5" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                  Báo Cáo Công Nợ &amp; Doanh Thu
                </h3>
                <p className="hidden sm:block text-xs text-slate-500">
                  Tổng hợp trực quan doanh thu dịch vụ, thiết bị và tiến độ thu hồi công nợ
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="sm:hidden w-9 h-9 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full sm:w-auto h-10 sm:h-8 px-3 rounded-xl border border-amber-300 bg-amber-50 text-xs font-bold text-slate-800"
            >
              <option value="ALL">Tất cả các tháng</option>
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  Tháng {formatPeriodLabel(ym)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="hidden sm:inline-flex w-8 h-8 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-3.5 sm:py-4 space-y-3.5 sm:space-y-4">
          <div className="p-3 sm:p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-700 flex items-center gap-1.5 min-w-0">
                <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
                <span className="truncate sm:whitespace-normal">
                  Tỷ lệ thu hồi công nợ <span className="hidden sm:inline">(Chỉ tính hợp đồng đã xuất hóa đơn)</span>
                </span>
              </span>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-xs shrink-0 tabular-nums">
                {summary.pctPaid}% đã thu
              </span>
            </div>
            <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
              <div
                className="bg-emerald-500 h-full transition-all"
                style={{ width: `${summary.pctPaid}%` }}
                title="Đã thanh toán"
              />
              <div
                className="bg-amber-500 h-full transition-all"
                style={{ width: `${summary.pctUnpaid}%` }}
                title="Đã xuất HĐ - Chưa TT"
              />
            </div>
            <div className="grid grid-cols-1 sm:flex sm:flex-wrap sm:items-center sm:justify-between gap-1.5 sm:gap-2 text-[11px] text-slate-600 tabular-nums">
              <span className="inline-flex items-center justify-between sm:justify-start gap-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                  <span>Đã thu:</span>
                </span>
                <strong className="text-emerald-700">{formatVND(summary.paidAfterTax)}</strong>
              </span>
              <span className="inline-flex items-center justify-between sm:justify-start gap-1.5">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                  <span>Công nợ (Đã xuất HĐ):</span>
                </span>
                <strong className="text-amber-700">{formatVND(summary.billedUnpaidAfterTax)}</strong>
              </span>
              <span className="inline-flex items-center justify-between sm:justify-start gap-1.5 text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-red-400 shrink-0" />
                  <span>Chưa xuất HĐ:</span>
                </span>
                <strong>{formatVND(summary.unbilledAfterTax)}</strong>
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-2.5 tabular-nums">
            <div className="p-2.5 sm:p-3 rounded-xl bg-blue-50/70 border border-blue-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
                DT Dịch vụ (Trước thuế)
              </div>
              <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-1">
                {formatVND(summary.revPreTax)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Phí DV chưa VAT</div>
            </div>

            <div className="p-2.5 sm:p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                Tổng DT (Sau thuế)
              </div>
              <div className="text-sm sm:text-base font-extrabold text-indigo-700 mt-1">
                {formatVND(summary.revAfterTax)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">Gồm DV + Thiết bị</div>
            </div>

            <div className="p-2.5 sm:p-3 rounded-xl bg-purple-50/70 border border-purple-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-purple-700">
                Doanh thu thiết bị
              </div>
              <div className="text-sm sm:text-base font-extrabold text-purple-700 mt-1">
                {formatVND(summary.equipPreTax)}
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Sau thuế: {formatVND(summary.equipAfterTax)}
              </div>
            </div>

            <div className="p-2.5 sm:p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                Số lượng thiết bị
              </div>
              <div className="text-sm sm:text-base font-extrabold text-emerald-700 mt-1">
                {summary.equipQty.toLocaleString('vi-VN')} thiết bị
              </div>
              <div className="text-[10px] text-slate-500 mt-0.5">
                Trên {summary.billedCount} HĐ đã xuất HĐ
              </div>
            </div>
          </div>

          {/* Mobile Stacked Breakdown (Zero Horizontal Scroll) */}
          <div className="sm:hidden space-y-2 tabular-nums">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-0.5">
              Phân loại trạng thái công nợ
            </div>

            <div className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-700">1. Đã thanh toán hoàn tất</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {summary.paidCount} HĐ
                </span>
              </div>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                <span className="text-slate-500">Trước thuế: <strong className="text-slate-800">{formatVND(summary.paidPreTax)}</strong></span>
                <span className="font-extrabold text-emerald-700">{formatVND(summary.paidAfterTax)}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-white border border-amber-200/90 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-800">2. Đã xuất HĐ — Chưa TT</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                  {summary.billedUnpaidCount} HĐ
                </span>
              </div>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-amber-100">
                <span className="text-slate-500">Trước thuế: <strong className="text-slate-800">{formatVND(summary.billedUnpaidPreTax)}</strong></span>
                <span className="font-extrabold text-amber-700">{formatVND(summary.billedUnpaidAfterTax)}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-100 border border-slate-300 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-slate-900">TỔNG DOANH THU (ĐÃ XUẤT HĐ)</span>
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-md bg-white text-slate-800 border border-slate-300">
                  {summary.billedCount} HĐ
                </span>
              </div>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-200">
                <span className="text-slate-600">Trước thuế: <strong className="text-slate-900">{formatVND(summary.revPreTax + summary.equipPreTax)}</strong></span>
                <span className="font-extrabold text-indigo-700 text-sm">{formatVND(summary.revAfterTax)}</span>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-rose-50/60 border border-rose-200 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-red-700">Chưa xuất hóa đơn</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white text-red-700 border border-rose-200">
                  {summary.unbilledCount} HĐ
                </span>
              </div>
              <div className="flex items-center justify-between text-xs pt-1 border-t border-rose-100">
                <span className="text-slate-500">Trước thuế: <strong className="text-slate-700">{formatVND(summary.unbilledPreTax)}</strong></span>
                <span className="font-bold text-red-700">{formatVND(summary.unbilledAfterTax)}</span>
              </div>
              <div className="text-[10.5px] text-slate-500">Không tính vào doanh thu &amp; công nợ</div>
            </div>
          </div>

          {/* Desktop 4-Column Table */}
          <div className="hidden sm:block rounded-2xl border border-slate-200 overflow-hidden tabular-nums">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-800 text-white">
                <tr>
                  <th className="px-3.5 py-2.5 font-bold">Phân loại trạng thái công nợ</th>
                  <th className="px-3.5 py-2.5 font-bold text-right">Trước thuế</th>
                  <th className="px-3.5 py-2.5 font-bold text-right">Sau thuế</th>
                  <th className="px-3.5 py-2.5 font-bold text-center">Số HĐ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                <tr>
                  <td className="px-3.5 py-2.5 font-semibold text-emerald-700">
                    1. Đã thanh toán hoàn tất
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold">{formatVND(summary.paidPreTax)}</td>
                  <td className="px-3.5 py-2.5 text-right font-extrabold text-emerald-700">
                    {formatVND(summary.paidAfterTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-center font-bold">{summary.paidCount}</td>
                </tr>
                <tr>
                  <td className="px-3.5 py-2.5 font-semibold text-amber-800">
                    2. Đã xuất hóa đơn — Chưa thanh toán
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold">
                    {formatVND(summary.billedUnpaidPreTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-extrabold text-amber-700">
                    {formatVND(summary.billedUnpaidAfterTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-center font-bold">{summary.billedUnpaidCount}</td>
                </tr>
                <tr className="bg-slate-100 font-extrabold">
                  <td className="px-3.5 py-2.5">TỔNG DOANH THU (ĐÃ XUẤT HÓA ĐƠN)</td>
                  <td className="px-3.5 py-2.5 text-right">
                    {formatVND(summary.revPreTax + summary.equipPreTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right text-indigo-700">
                    {formatVND(summary.revAfterTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-center">{summary.billedCount}</td>
                </tr>
                <tr className="bg-rose-50/50 text-slate-600">
                  <td className="px-3.5 py-2.5 font-semibold text-red-700">
                    Chưa xuất hóa đơn <span className="text-[11px] font-normal text-slate-500">(Không tính doanh thu &amp; công nợ)</span>
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-semibold">
                    {formatVND(summary.unbilledPreTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold text-red-700">
                    {formatVND(summary.unbilledAfterTax)}
                  </td>
                  <td className="px-3.5 py-2.5 text-center font-bold">{summary.unbilledCount}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3 pb-safe border-t border-slate-100 bg-white flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <span className="hidden sm:inline text-[11px] text-slate-500">
            Số liệu tự động tổng hợp từ danh sách hợp đồng theo kỳ đã chọn.
          </span>
          <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
            <button
              type="button"
              onClick={exportDebtToExcel}
              className="h-10 sm:h-8 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Excel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="h-10 sm:h-8 px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold inline-flex items-center justify-center cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
