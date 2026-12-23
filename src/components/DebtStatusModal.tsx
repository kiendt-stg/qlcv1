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
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[90] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full p-5 sm:p-6 border border-slate-200 my-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <PieChart className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Báo Cáo Tình Hình Công Nợ & Doanh Thu
              </h3>
              <p className="text-xs text-slate-500">
                Tổng hợp trực quan doanh thu dịch vụ, thiết bị và tiến độ thu hồi công nợ
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-amber-300 bg-amber-50 text-xs font-bold text-slate-800"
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
              className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/90 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-bold text-slate-700 flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>Tỷ lệ thu hồi công nợ (Chỉ tính hợp đồng đã xuất hóa đơn):</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-extrabold text-xs">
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
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              Đã thu: <strong>{formatVND(summary.paidAfterTax)}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-amber-500" />
              Công nợ (Đã xuất HĐ): <strong>{formatVND(summary.billedUnpaidAfterTax)}</strong>
            </span>
            <span className="inline-flex items-center gap-1 text-slate-500">
              <span className="w-2 h-2 rounded-full bg-red-400" />
              Chưa xuất HĐ (chưa tính DT/CN): <strong>{formatVND(summary.unbilledAfterTax)}</strong>
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200">
            <div className="text-[10px] font-bold uppercase tracking-wider text-blue-700">
              DT Dịch vụ (Trước thuế)
            </div>
            <div className="text-sm sm:text-base font-extrabold text-slate-900 mt-1">
              {formatVND(summary.revPreTax)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Phí DV chưa VAT</div>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
            <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
              Tổng DT (Sau thuế)
            </div>
            <div className="text-sm sm:text-base font-extrabold text-indigo-700 mt-1">
              {formatVND(summary.revAfterTax)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">Gồm DV + Thiết bị</div>
          </div>

          <div className="p-3 rounded-xl bg-purple-50/70 border border-purple-200">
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

          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
              Số lượng thiết bị
            </div>
            <div className="text-sm sm:text-base font-extrabold text-emerald-700 mt-1">
              {summary.equipQty.toLocaleString('vi-VN')} thiết bị
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Trên {summary.billedCount} HĐ đã xuất hóa đơn
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 overflow-hidden">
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

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            Số liệu tự động tổng hợp từ danh sách hợp đồng theo kỳ đã chọn.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={exportDebtToExcel}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất Excel Công Nợ</span>
            </button>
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
    </div>
  );
};
