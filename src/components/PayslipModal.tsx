import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  FileCheck2,
  FileSpreadsheet,
  Lock,
  Pencil,
  Printer,
  Unlock,
  UserCog,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { DEFAULT_UNIT_HEADER } from '../constants';
import { ContractRecord, ToastType, UserProfile } from '../types';
import {
  compareRecordsByContractDateAsc,
  computeRecordMetrics,
  formatDateVN,
  formatPeriodLabel,
  formatVND,
  getTodayISODate,
  getYearMonth,
  isPeriodLocked,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from '../utils/formatters';
import { VnptLogo } from './VnptLogo';

interface PayslipModalProps {
  open: boolean;
  initialPeriod: string;
  records: ContractRecord[];
  lockedPeriods: Record<string, boolean>;
  targetUsername: string;
  targetProfile: UserProfile;
  onClose: () => void;
  onToggleLockPeriod: (ym: string) => Promise<void>;
  onSaveInlineUnitHeader: (unitHeader: string) => Promise<void>;
  onOpenProfileModal: (focusSection?: 'personal' | 'approver') => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const PayslipModal: React.FC<PayslipModalProps> = ({
  open,
  initialPeriod,
  records,
  lockedPeriods,
  targetUsername,
  targetProfile,
  onClose,
  onToggleLockPeriod,
  onSaveInlineUnitHeader,
  onOpenProfileModal,
  showToast,
}) => {
  const availablePeriods = useMemo(() => {
    const periodsSet = new Set<string>([getTodayISODate().slice(0, 7)]);
    records.forEach((r) => {
      const cm = getYearMonth(r.contractDate);
      const im = getYearMonth(r.invoiceDate);
      const pm = getYearMonth(r.paymentDate);
      if (cm) periodsSet.add(cm);
      if (im) periodsSet.add(im);
      if (pm) periodsSet.add(pm);
    });
    Object.keys(lockedPeriods || {}).forEach((ym) => {
      if (ym && lockedPeriods[ym]) periodsSet.add(ym);
    });
    return Array.from(periodsSet).sort().reverse();
  }, [records, lockedPeriods]);

  const [selectedYm, setSelectedYm] = useState(getTodayISODate().slice(0, 7));
  const [unitEditorOpen, setUnitEditorOpen] = useState(false);
  const [unitDraft, setUnitDraft] = useState('');
  const unitInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setUnitEditorOpen(false);
    if (initialPeriod !== 'ALL' && availablePeriods.includes(initialPeriod)) {
      setSelectedYm(initialPeriod);
    } else if (availablePeriods.length > 0) {
      setSelectedYm(availablePeriods[0]);
    }
  }, [open, initialPeriod, availablePeriods]);

  const { newInPeriod, priorPaidInPeriod, t1Fee, t1Unit, t1Comm, t2Fee, t2Comm, totalUnit, totalComm, netTotal } =
    useMemo(() => {
      const sorted = records.slice().sort(compareRecordsByContractDateAsc);
      const list1: Array<{ rec: ContractRecord; m: ReturnType<typeof computeRecordMetrics> }> = [];
      const list2: Array<{ rec: ContractRecord; m: ReturnType<typeof computeRecordMetrics> }> = [];

      sorted.forEach((rec) => {
        const m = computeRecordMetrics(rec, selectedYm);
        if (m.periodRole === 'CURRENT_MONTH_CONTRACT') {
          list1.push({ rec, m });
        } else if (m.periodRole === 'PRIOR_MONTH_PAID_NOW') {
          list2.push({ rec, m });
        }
      });

      let s1Fee = 0;
      let s1Unit = 0;
      let s1Comm = 0;
      list1.forEach(({ m }) => {
        s1Fee += m.feePreTax;
        s1Unit += m.unitSalaryAmount;
        s1Comm += m.commissionAmount;
      });

      let s2Fee = 0;
      let s2Comm = 0;
      list2.forEach(({ m }) => {
        s2Fee += m.feePreTax;
        s2Comm += m.commissionAmount;
      });

      const u = s1Unit;
      const c = s1Comm + s2Comm;
      return {
        newInPeriod: list1,
        priorPaidInPeriod: list2,
        t1Fee: s1Fee,
        t1Unit: s1Unit,
        t1Comm: s1Comm,
        t2Fee: s2Fee,
        t2Comm: s2Comm,
        totalUnit: u,
        totalComm: c,
        netTotal: u + c,
      };
    }, [records, selectedYm]);

  if (!open) return null;

  const locked = isPeriodLocked(selectedYm, lockedPeriods);

  const openUnitEditor = () => {
    setUnitDraft(normalizeUnitHeader(targetProfile.unitHeader));
    setUnitEditorOpen(true);
    setTimeout(() => {
      unitInputRef.current?.focus();
      unitInputRef.current?.select();
    }, 10);
  };

  const handleSaveUnit = async () => {
    const clean = unitDraft.trim() || DEFAULT_UNIT_HEADER;
    await onSaveInlineUnitHeader(clean);
    setUnitEditorOpen(false);
  };

  const exportPayslipToExcel = () => {
    const rows: Array<Record<string, string | number>> = [];
    records
      .slice()
      .sort(compareRecordsByContractDateAsc)
      .forEach((rec) => {
        const m = computeRecordMetrics(rec, selectedYm);
        if (m.periodRole === 'CURRENT_MONTH_CONTRACT' || m.periodRole === 'PRIOR_MONTH_PAID_NOW') {
          rows.push({
            'Phân loại kỳ':
              m.periodRole === 'CURRENT_MONTH_CONTRACT'
                ? 'Xuất hóa đơn trong kỳ'
                : 'Kỳ trước TT trong kỳ',
            'Ngày tạo HĐ': formatDateVN(rec.contractDate),
            'Ngày xuất HĐ': rec.invoiceDate ? formatDateVN(rec.invoiceDate) : '',
            'Mã thanh toán': rec.paymentCode,
            'Mã thuê bao': rec.subscriberCode,
            'Khách hàng': rec.customerName,
            'Dịch vụ': parseRecordServices(rec).join(', '),
            'Phí DV trước thuế': m.feePreTax,
            '% Lương ĐG': m.unitSalaryPct,
            'Lương đơn giá': m.unitSalaryAmount,
            'Ngày thanh toán': rec.paymentDate ? formatDateVN(rec.paymentDate) : '',
            '% Hoa hồng': m.commissionPct,
            'Hoa hồng': m.commissionAmount,
            'Tổng nhận': m.netIncomeAmount,
          });
        }
      });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `PhieuLuong_${selectedYm}`);
    XLSX.writeFile(wb, `PhieuLuong_VNPT_${selectedYm}.xlsx`);
    showToast(`Đã xuất file Excel Phiếu lương tháng ${formatPeriodLabel(selectedYm)}.`, 'success');
  };

  return (
    <div
      id="payslipModal"
      className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[94] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div
        id="payslipModalDialog"
        className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-5 sm:p-6 border border-slate-200 my-auto"
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <FileCheck2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Phiếu Lương & Đối Soát Cuối Tháng
              </h3>
              <p className="text-xs text-slate-500">
                Chốt số liệu kỳ lương, bảo vệ dữ liệu đã đối soát và xuất Phiếu lương chuẩn A4
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="no-print mt-3.5 p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
              <Calendar className="w-4 h-4 text-indigo-600" />
              <span>Chọn kỳ lương:</span>
            </label>
            <select
              value={selectedYm}
              onChange={(e) => setSelectedYm(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-indigo-300 bg-white text-xs font-extrabold text-slate-900"
            >
              {availablePeriods.map((ym) => (
                <option key={ym} value={ym}>
                  Tháng {formatPeriodLabel(ym)}
                  {isPeriodLocked(ym, lockedPeriods) ? ' (Đã chốt)' : ''}
                </option>
              ))}
            </select>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border ${
                locked
                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                  : 'bg-blue-50 text-blue-700 border-blue-200'
              }`}
            >
              {locked ? 'Đã chốt sổ (Khóa sửa)' : 'Chưa chốt sổ'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenProfileModal()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-xs font-bold shadow-2xs transition cursor-pointer"
            >
              <UserCog className="w-3.5 h-3.5 text-emerald-600" />
              <span>Sửa thông tin cá nhân & người ký duyệt</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleLockPeriod(selectedYm)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-white text-xs font-bold shadow-xs transition cursor-pointer ${
                locked ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
              }`}
            >
              {locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
              <span>{locked ? 'Mở khóa kỳ này' : 'Chốt sổ kỳ này'}</span>
            </button>
            <button
              type="button"
              onClick={exportPayslipToExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span>Xuất Excel Phiếu Lương</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>In / Lưu PDF</span>
            </button>
          </div>
        </div>

        {/* A4 PAYSLIP PRINTABLE PREVIEW AREA */}
        <div
          id="payslipPrintArea"
          className="mt-4 bg-white border border-slate-300 rounded-xl p-5 sm:p-7 text-slate-900 space-y-5"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start pb-4 border-b-2 border-slate-800">
            <div className="lg:col-span-7 flex items-start gap-3 min-w-0">
              <div className="w-12 h-12 rounded-xl bg-white border border-blue-200 flex items-center justify-center shrink-0 p-1.5 mt-0.5">
                <VnptLogo />
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-blue-700 break-words">
                    {normalizeUnitHeader(targetProfile.unitHeader)}
                  </span>
                  {!unitEditorOpen && (
                    <button
                      type="button"
                      onClick={openUnitEditor}
                      title="Sửa nhanh tên đơn vị trên phiếu lương"
                      className="no-print inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-[10px] font-bold transition cursor-pointer shrink-0"
                    >
                      <Pencil className="w-2.5 h-2.5" />
                      <span>Sửa đơn vị</span>
                    </button>
                  )}
                </div>

                {unitEditorOpen && (
                  <div className="no-print flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5 pt-1">
                    <input
                      ref={unitInputRef}
                      type="text"
                      value={unitDraft}
                      onChange={(e) => setUnitDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveUnit();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setUnitEditorOpen(false);
                        }
                      }}
                      placeholder="VIỄN THÔNG CẦN THƠ - VNPT NGÃ NĂM"
                      className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-blue-400 bg-white text-xs font-bold text-slate-900"
                    />
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={handleSaveUnit}
                        className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        Lưu tên
                      </button>
                      <button
                        type="button"
                        onClick={() => setUnitEditorOpen(false)}
                        className="px-2 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                )}

                <h2 className="text-base sm:text-lg font-extrabold text-slate-950 uppercase leading-snug pt-0.5">
                  BẢNG KÊ ĐỐI SOÁT LƯƠNG ĐƠN GIÁ & HOA HỒNG THÁNG {formatPeriodLabel(selectedYm)}
                </h2>
              </div>
            </div>

            <div className="lg:col-span-5 text-xs bg-slate-50/90 px-3.5 py-2.5 rounded-xl border border-slate-200/80 space-y-1.5">
              <div className="no-print flex items-center justify-between gap-2 pb-1 mb-1 border-b border-slate-200/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Thông tin nhân sự
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProfileModal('personal')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold transition cursor-pointer"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Sửa TT cá nhân</span>
                </button>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Nhân viên:</span>
                <strong className="text-slate-950 text-right">
                  {targetProfile.displayName || targetUsername}
                </strong>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Mã nhân viên:</span>
                <strong className="font-mono text-slate-900 text-right">
                  {targetProfile.employeeCode || '—'}
                </strong>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Chức danh:</span>
                <strong className="text-slate-800 text-right">
                  {targetProfile.jobTitle || '—'}
                </strong>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Nơi làm việc:</span>
                <strong className="text-slate-800 text-right">
                  {targetProfile.workplace || '—'}
                </strong>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Tài khoản:</span>
                <span className="font-mono font-semibold text-blue-700 text-right">
                  @{targetUsername}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Ngày lập phiếu:</span>
                <strong className="text-slate-800 text-right">
                  {formatDateVN(getTodayISODate())}
                </strong>
              </div>
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Trạng thái kỳ:</span>
                <strong className={`${locked ? 'text-emerald-700' : 'text-blue-700'} text-right`}>
                  {locked ? 'Đã chốt sổ đối soát' : 'Đang mở (Tạm tính)'}
                </strong>
              </div>
            </div>
          </div>

          {/* 3 Summary Boxes + Vietnamese Words */}
          <div className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                  1. Tổng lương đơn giá
                </div>
                <div className="text-base sm:text-lg font-extrabold text-indigo-900 mt-0.5">
                  {formatVND(totalUnit)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Tính trên Phí DV trước thuế (HĐ xuất hóa đơn trong kỳ, không tính thiết bị)
                </div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  2. Tổng hoa hồng thực nhận
                </div>
                <div className="text-base sm:text-lg font-extrabold text-emerald-800 mt-0.5">
                  {formatVND(totalComm)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Tính trên Phí DV trước thuế (HĐ thanh toán trong kỳ, không tính thiết bị)
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-900 text-white">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
                  3. Tổng thu nhập thực lãnh
                </div>
                <div className="text-base sm:text-lg font-extrabold text-amber-400 mt-0.5">
                  {formatVND(netTotal)}
                </div>
                <div className="text-[10px] text-emerald-300 font-semibold">(Mục 1 + Mục 2)</div>
              </div>
            </div>
            <div className="px-3.5 py-2 rounded-lg bg-amber-50/80 border border-amber-200 text-xs">
              <span className="font-semibold text-slate-700">Số tiền bằng chữ: </span>
              <strong className="italic text-slate-950">
                {numberToVietnameseCurrencyWords(netTotal)}
              </strong>
            </div>
          </div>

          {/* Table 1 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                I. Hợp đồng xuất hóa đơn trong kỳ ({formatPeriodLabel(selectedYm)})
              </h4>
              <span className="text-[11px] font-bold text-indigo-700">
                {newInPeriod.length} hợp đồng
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-100 text-slate-900 border-b border-slate-300">
                  <tr>
                    <th className="px-2 py-2 font-bold text-center border-r border-slate-300 w-8">
                      STT
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Ngày xuất / Tạo HĐ
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300">Mã TT / Mã TB</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300">Khách hàng</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300">Dịch vụ</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-right whitespace-nowrap">
                      Phí DV trước thuế
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-center">% ĐG</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-right whitespace-nowrap">
                      Lương ĐG
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      Ngày TT
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-center">% HH</th>
                    <th className="px-2 py-2 font-bold text-right whitespace-nowrap">Hoa hồng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {newInPeriod.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-4 text-center text-slate-400 italic">
                        Không có hợp đồng xuất hóa đơn trong kỳ này.
                      </td>
                    </tr>
                  ) : (
                    newInPeriod.map(({ rec, m }, i) => (
                      <tr key={rec.id}>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300">
                          {i + 1}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300 whitespace-nowrap">
                          {formatDateVN(rec.invoiceDate)}
                          <br />
                          <span className="text-[10px] text-slate-500">
                            Tạo: {formatDateVN(rec.contractDate)}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 font-mono border-r border-slate-300">
                          {rec.paymentCode}
                          <br />
                          <span className="text-slate-500">{rec.subscriberCode}</span>
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300 font-semibold">
                          {rec.customerName}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300">
                          {parseRecordServices(rec).join(', ')}
                        </td>
                        <td className="px-2 py-1.5 text-right border-r border-slate-300 whitespace-nowrap">
                          {formatVND(m.feePreTax)}
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300">
                          {m.unitSalaryPct}%
                        </td>
                        <td className="px-2 py-1.5 text-right font-bold border-r border-slate-300 whitespace-nowrap">
                          {formatVND(m.unitSalaryAmount)}
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {rec.paymentDate ? formatDateVN(rec.paymentDate) : 'Chưa TT'}
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300">
                          {m.commissionPct}%
                        </td>
                        <td className="px-2 py-1.5 text-right font-bold whitespace-nowrap">
                          {formatVND(m.commissionAmount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-300">
                  <tr>
                    <td colSpan={5} className="px-2 py-2 text-right border-r border-slate-300">
                      Cộng mục I:
                    </td>
                    <td className="px-2 py-2 text-right border-r border-slate-300 whitespace-nowrap">
                      {formatVND(t1Fee)}
                    </td>
                    <td className="px-2 py-2 border-r border-slate-300" />
                    <td className="px-2 py-2 text-right text-indigo-800 border-r border-slate-300 whitespace-nowrap">
                      {formatVND(t1Unit)}
                    </td>
                    <td colSpan={2} className="px-2 py-2 border-r border-slate-300" />
                    <td className="px-2 py-2 text-right text-emerald-800 whitespace-nowrap">
                      {formatVND(t1Comm)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Table 2 */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                II. Hợp đồng kỳ trước khách thanh toán trong kỳ ({formatPeriodLabel(selectedYm)})
              </h4>
              <span className="text-[11px] font-bold text-emerald-700">
                {priorPaidInPeriod.length} hợp đồng
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-300 rounded-lg">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead className="bg-slate-100 text-slate-900 border-b border-slate-300">
                  <tr>
                    <th className="px-2 py-2 font-bold text-center border-r border-slate-300 w-8">
                      STT
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Ngày tạo / Kỳ cũ
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300">Mã TT / Mã TB</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300">Khách hàng</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300">Dịch vụ</th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-right whitespace-nowrap">
                      Phí DV trước thuế
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      Ngày TT
                    </th>
                    <th className="px-2 py-2 font-bold border-r border-slate-300 text-center">% HH</th>
                    <th className="px-2 py-2 font-bold text-right whitespace-nowrap">
                      Hoa hồng thực nhận
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {priorPaidInPeriod.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-4 text-center text-slate-400 italic">
                        Không có hợp đồng kỳ trước thanh toán trong kỳ này.
                      </td>
                    </tr>
                  ) : (
                    priorPaidInPeriod.map(({ rec, m }, i) => (
                      <tr key={rec.id}>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300">
                          {i + 1}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300 whitespace-nowrap">
                          {formatDateVN(rec.invoiceDate || rec.contractDate)}
                          <br />
                          <span className="text-slate-500">
                            Kỳ {formatPeriodLabel(m.invoiceMonth || m.contractMonth)}
                          </span>
                        </td>
                        <td className="px-2 py-1.5 font-mono border-r border-slate-300">
                          {rec.paymentCode}
                          <br />
                          <span className="text-slate-500">{rec.subscriberCode}</span>
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300 font-semibold">
                          {rec.customerName}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300">
                          {parseRecordServices(rec).join(', ')}
                        </td>
                        <td className="px-2 py-1.5 text-right border-r border-slate-300 whitespace-nowrap">
                          {formatVND(m.feePreTax)}
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {formatDateVN(rec.paymentDate)}
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-slate-300">
                          {m.commissionPct}%
                        </td>
                        <td className="px-2 py-1.5 text-right font-bold whitespace-nowrap">
                          {formatVND(m.commissionAmount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-300">
                  <tr>
                    <td colSpan={5} className="px-2 py-2 text-right border-r border-slate-300">
                      Cộng mục II:
                    </td>
                    <td className="px-2 py-2 text-right border-r border-slate-300 whitespace-nowrap">
                      {formatVND(t2Fee)}
                    </td>
                    <td colSpan={2} className="px-2 py-2 border-r border-slate-300" />
                    <td className="px-2 py-2 text-right text-emerald-800 whitespace-nowrap">
                      {formatVND(t2Comm)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Signature Block */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 text-center text-xs">
            <div className="space-y-1 relative">
              <div className="no-print mb-1">
                <button
                  type="button"
                  onClick={() => onOpenProfileModal('personal')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Sửa người lập phiếu</span>
                </button>
              </div>
              <div className="font-bold uppercase text-slate-800">Người lập phiếu</div>
              <div className="text-[11px] font-semibold text-slate-600">
                {targetProfile.jobTitle || ''}
              </div>
              <div className="text-[11px] italic text-slate-500">(Ký và ghi rõ họ tên)</div>
              <div className="h-14" />
              <div className="font-bold text-slate-900">
                {targetProfile.displayName || targetUsername}
              </div>
            </div>
            <div className="space-y-1 relative">
              <div className="no-print mb-1">
                <button
                  type="button"
                  onClick={() => onOpenProfileModal('approver')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Sửa người ký duyệt</span>
                </button>
              </div>
              <div className="font-bold uppercase text-slate-800">
                {targetProfile.approverTitle || 'Xác nhận của Quản lý / Kế toán'}
              </div>
              <div className="text-[11px] font-semibold text-slate-600">
                {targetProfile.approverJobTitle || ''}
              </div>
              <div className="text-[11px] italic text-slate-500">
                (Ký, đóng dấu xác nhận đối soát)
              </div>
              <div className="h-14" />
              <div
                className={
                  targetProfile.approverName
                    ? 'font-bold text-slate-900'
                    : 'font-semibold text-slate-400'
                }
              >
                {targetProfile.approverName || '....................................................'}
              </div>
            </div>
          </div>
        </div>

        <div className="no-print flex items-center justify-between pt-4 mt-4 border-t border-slate-100">
          <span className="text-[11px] text-slate-500">
            Khi kỳ lương đã <strong>Chốt sổ</strong>, hệ thống sẽ khóa chỉnh sửa các hợp đồng thuộc kỳ đó để bảo toàn số liệu.
          </span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
