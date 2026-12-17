import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  Lock,
  Pencil,
  Printer,
  Unlock,
  UserCog,
  X,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import { DEFAULT_UNIT_HEADER } from '../constants';
import { ContractRecord, ToastType, UserProfile } from '../types';
import {
  compareRecordsByContractDateAsc,
  computeRecordMetrics,
  formatDateVN,
  formatPeriodLabel,
  formatQtyVN,
  formatVND,
  getTodayISODate,
  getYearMonth,
  isPeriodLocked,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from '../utils/formatters';
import { VnptLogo } from './VnptLogo';
import { IllustratedEmblem } from './VisualEmblems';

const COPYRIGHT_WATERMARK_CANONICAL = 'Đoàn Trung Kiên - kiendt.stg - VNPT Ngã Năm';

function extractUnitShortLabel(profile: UserProfile): string {
  const workplace = (profile.workplace || '').trim();
  const unitHeader = (profile.unitHeader || '').trim();
  const combined = workplace || unitHeader;
  if (!combined) return 'VNPT Ngã Năm';
  const ngaNamMatch = combined.match(/VNPT\s*Ngã\s*Năm/i);
  if (ngaNamMatch) return 'VNPT Ngã Năm';
  const parts = combined
    .split(/[-–|·]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const vnptPart = parts.find((p) => /vnpt/i.test(p));
  return vnptPart || parts[0] || 'VNPT Ngã Năm';
}

function buildPayslipWatermarkInfo(profile: UserProfile, username: string) {
  const cleanUser = (username || 'kiendt.stg').trim() || 'kiendt.stg';
  const cleanName =
    (profile.displayName || '').trim() ||
    (cleanUser.toLowerCase() === 'kiendt.stg' ? 'Đoàn Trung Kiên' : cleanUser);
  const unitShort = extractUnitShortLabel(profile);
  const userWatermark = `${cleanName} - ${cleanUser} - ${unitShort}`;
  const isCanonicalAuthor =
    cleanUser.toLowerCase() === 'kiendt.stg' ||
    cleanName.toLowerCase() === 'đoàn trung kiên';
  return {
    primaryText: isCanonicalAuthor ? COPYRIGHT_WATERMARK_CANONICAL : userWatermark,
    copyrightText: COPYRIGHT_WATERMARK_CANONICAL,
    isCanonicalAuthor,
  };
}

function paintPayslipCanvasWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  info: { primaryText: string; copyrightText: string; isCanonicalAuthor: boolean },
  pageIndex: number,
  totalPages: number,
  periodLabel: string
) {
  ctx.save();
  const angleRad = (-24 * Math.PI) / 180;
  const fontSize = Math.max(22, Math.round(width * 0.0155));
  const subFontSize = Math.max(15, Math.round(fontSize * 0.7));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cols = 3;
  const stepX = Math.max(460, Math.round(width / 2.2));
  const stepY = Math.max(250, Math.round(height / 2.8));

  for (let row = -1; row * stepY <= height + stepY; row += 1) {
    for (let col = -1; col <= cols; col += 1) {
      const cx = col * stepX + (row % 2 === 0 ? 120 : stepX * 0.52);
      const cy = row * stepY + 120;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(angleRad);

      ctx.font = `800 ${fontSize}px "Be Vietnam Pro", Arial, sans-serif`;
      ctx.fillStyle = 'rgba(0, 90, 171, 0.085)';
      ctx.fillText(`© ${info.copyrightText}`, 0, 0);

      if (!info.isCanonicalAuthor) {
        ctx.font = `700 ${subFontSize}px "Be Vietnam Pro", Arial, sans-serif`;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.065)';
        ctx.fillText(info.primaryText, 0, Math.round(fontSize * 1.18));
      }
      ctx.restore();
    }
  }

  // Crisp subtle copyright footer on every PDF page
  const footerFontSize = Math.max(15, Math.round(width * 0.0088));
  const padX = Math.round(width * 0.015);
  const footerY = height - Math.max(16, Math.round(footerFontSize * 1.15));
  ctx.font = `600 ${footerFontSize}px "Be Vietnam Pro", Arial, sans-serif`;
  ctx.fillStyle = 'rgba(51, 65, 85, 0.72)';
  ctx.textAlign = 'left';
  const footerLeft = info.isCanonicalAuthor
    ? `© Bản quyền: ${info.copyrightText} · Phiếu lương kỳ ${periodLabel}`
    : `© Bản quyền: ${info.copyrightText} | Nhân sự: ${info.primaryText} · Kỳ ${periodLabel}`;
  ctx.fillText(footerLeft, padX, footerY);

  ctx.textAlign = 'right';
  ctx.fillText(`Trang ${pageIndex + 1}/${Math.max(1, totalPages)}`, width - padX, footerY);
  ctx.restore();
}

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
  const [isExportingPdf, setIsExportingPdf] = useState(false);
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
            'Phí DV trước thuế': m.unitFeePreTax,
            'SL dịch vụ': m.serviceQty,
            'Đơn giá trước thuế': m.feePreTax,
            'Thuế (%)': m.taxRatePct,
            'Tiền thuế': m.serviceTaxAmount,
            'Tổng tiền sau thuế': m.serviceAfterTax,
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
    ws['!cols'] = [
      { wch: 22 },
      { wch: 13 },
      { wch: 13 },
      { wch: 16 },
      { wch: 16 },
      { wch: 28 },
      { wch: 24 },
      { wch: 18 },
      { wch: 11 },
      { wch: 18 },
      { wch: 10 },
      { wch: 14 },
      { wch: 20 },
      { wch: 10 },
      { wch: 16 },
      { wch: 14 },
      { wch: 10 },
      { wch: 16 },
      { wch: 16 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `PhieuLuong_${selectedYm}`);
    XLSX.writeFile(wb, `PhieuLuong_VNPT_${selectedYm}.xlsx`);
    showToast(`Đã xuất file Excel Phiếu lương tháng ${formatPeriodLabel(selectedYm)}.`, 'success');
  };

  const exportPayslipToPdf = async (fromPrintFallback = false) => {
    const printEl = document.getElementById('payslipPrintArea');
    if (!printEl || isExportingPdf) return;

    setIsExportingPdf(true);
    try {
      const watermarkInfo = buildPayslipWatermarkInfo(targetProfile, targetUsername);
      const periodText = formatPeriodLabel(selectedYm);

      const canvas = await html2canvas(printEl, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        ignoreElements: (node) => node.classList?.contains('no-print'),
        onclone: (clonedDoc) => {
          clonedDoc.documentElement.classList.remove('dark-theme');
          clonedDoc.body.classList.remove('dark-theme');
          const clonedPrintArea = clonedDoc.getElementById('payslipPrintArea');
          if (clonedPrintArea) {
            clonedPrintArea.style.width = '1180px';
            clonedPrintArea.style.maxWidth = 'none';
            clonedPrintArea.style.border = 'none';
            clonedPrintArea.style.borderRadius = '0';
            clonedPrintArea.style.padding = '12px 16px';
            clonedPrintArea.style.boxShadow = 'none';
            clonedPrintArea.querySelectorAll<HTMLElement>('.payslip-dom-watermark').forEach((wm) => {
              wm.style.display = 'none';
            });
            clonedPrintArea.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach((wrap) => {
              wrap.style.overflow = 'visible';
            });
            clonedPrintArea.querySelectorAll<HTMLElement>('.truncate').forEach((node) => {
              node.classList.remove('truncate');
              node.style.whiteSpace = 'normal';
            });
          }
        },
      });

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const marginX = 8;
      const marginY = 8;
      const contentWidth = pageWidth - marginX * 2;
      const contentHeight = pageHeight - marginY * 2;
      const pxPerMm = canvas.width / contentWidth;
      const maxSliceHeightPx = Math.floor(contentHeight * pxPerMm);
      const totalPages = Math.max(1, Math.ceil(canvas.height / Math.max(1, maxSliceHeightPx)));

      let offsetY = 0;
      let pageIndex = 0;

      while (offsetY < canvas.height) {
        const sliceHeightPx = Math.min(maxSliceHeightPx, canvas.height - offsetY);
        const sliceCanvas = document.createElement('canvas');
        sliceCanvas.width = canvas.width;
        sliceCanvas.height = sliceHeightPx;
        const ctx = sliceCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            offsetY,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            canvas.width,
            sliceHeightPx
          );
          paintPayslipCanvasWatermark(
            ctx,
            sliceCanvas.width,
            sliceCanvas.height,
            watermarkInfo,
            pageIndex,
            totalPages,
            periodText
          );
        }

        const imgData = sliceCanvas.toDataURL('image/png');
        const sliceHeightMm = sliceHeightPx / pxPerMm;
        if (pageIndex > 0) pdf.addPage();
        pdf.addImage(imgData, 'PNG', marginX, marginY, contentWidth, sliceHeightMm);

        offsetY += sliceHeightPx;
        pageIndex += 1;
      }

      const fileName = `PhieuLuong_VNPT_${selectedYm}.pdf`;
      pdf.save(fileName);
      showToast(
        fromPrintFallback
          ? `Khung xem trước đang chặn lệnh In — đã tự động tải file ${fileName} (A4 ngang).`
          : `Đã tải file PDF khổ A4 ngang: ${fileName}`,
        'success'
      );
    } catch {
      showToast('Không thể tạo file PDF. Vui lòng thử lại.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintPayslip = () => {
    let printDialogOpened = false;
    const markOpened = () => {
      printDialogOpened = true;
    };
    window.addEventListener('beforeprint', markOpened, { once: true });
    try {
      window.print();
    } catch {
      // Blocked in sandboxed iframe
    }
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', markOpened);
      if (!printDialogOpened) {
        void exportPayslipToPdf(true);
      }
    }, 250);
  };

  return (
    <div
      id="payslipModal"
      className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[94] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
    >
      <div
        id="payslipModalDialog"
        className="bg-white rounded-2xl shadow-2xl max-w-[1260px] w-full p-4 sm:p-6 border border-slate-200 my-auto"
      >
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <IllustratedEmblem kind="finance" size={40} rounded="xl" />
            <div>
              <h3 className="text-base font-extrabold text-slate-900">
                Phiếu Lương & Đối Soát Cuối Tháng
              </h3>
              <p className="text-xs text-slate-500">
                Chốt số liệu kỳ lương, bảo vệ dữ liệu đã đối soát và xuất Phiếu lương A4 khổ ngang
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
              disabled={isExportingPdf}
              onClick={handlePrintPayslip}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Printer className="w-3.5 h-3.5" />
              )}
              <span>{isExportingPdf ? 'Đang tạo PDF...' : 'In / Lưu PDF (Khổ ngang)'}</span>
            </button>
          </div>
        </div>

        {/* A4 LANDSCAPE PAYSLIP PRINTABLE PREVIEW AREA */}
        <div
          id="payslipPrintArea"
          className="relative overflow-hidden mt-4 bg-white border border-slate-300 rounded-xl p-4 sm:p-6 text-slate-900 space-y-4 font-sans tabular-nums"
        >
          {/* Repeating Diagonal Copyright Watermark (Screen + Window.Print) */}
          {(() => {
            const wm = buildPayslipWatermarkInfo(targetProfile, targetUsername);
            return (
              <div className="payslip-dom-watermark" aria-hidden="true">
                {Array.from({ length: 6 }).map((_, idx) => (
                  <div key={idx} className="payslip-dom-watermark-text">
                    <div>© {wm.copyrightText}</div>
                    {!wm.isCanonicalAuthor && (
                      <div className="text-[11px] font-semibold opacity-80 mt-0.5">
                        {wm.primaryText}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })()}

          {/* Document Header, Title & Compact Landscape Staff Strip */}
          <div className="relative z-[5] space-y-3 pb-3.5 border-b-2 border-slate-800">
            <div className="flex flex-col sm:flex-row print:flex-row sm:items-start print:items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-white border border-blue-200 flex items-center justify-center shrink-0 p-1">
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
                </div>
              </div>

              <div className="flex sm:flex-col print:flex-col items-center sm:items-end print:items-end justify-between gap-0.5 text-[11px] shrink-0 sm:text-right print:text-right">
                <div className="text-slate-600">
                  Ngày lập phiếu:{' '}
                  <strong className="text-slate-900">{formatDateVN(getTodayISODate())}</strong>
                </div>
                <div className="text-slate-600">
                  Trạng thái kỳ:{' '}
                  <strong className={locked ? 'text-emerald-700' : 'text-blue-700'}>
                    {locked ? 'Đã chốt sổ đối soát' : 'Đang mở (Tạm tính)'}
                  </strong>
                </div>
              </div>
            </div>

            <div className="text-center">
              <h2 className="text-base sm:text-lg font-extrabold text-slate-950 uppercase tracking-tight leading-snug">
                BẢNG KÊ ĐỐI SOÁT LƯƠNG ĐƠN GIÁ & HOA HỒNG THÁNG {formatPeriodLabel(selectedYm)}
              </h2>
            </div>

            {/* Clean 1-Row Landscape Staff Info Strip */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 space-y-2">
              <div className="no-print flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                  Thông tin nhân sự
                </span>
                <button
                  type="button"
                  onClick={() => onOpenProfileModal('personal')}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10px] font-bold transition cursor-pointer"
                >
                  <Pencil className="w-2.5 h-2.5" />
                  <span>Sửa thông tin</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-12 print:grid-cols-12 gap-x-5 gap-y-2 text-[11px]">
                <div className="min-w-0 sm:col-span-3 print:col-span-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Họ và tên
                  </div>
                  <div className="font-bold text-slate-950 truncate mt-0.5">
                    {targetProfile.displayName || targetUsername}
                  </div>
                </div>

                <div className="min-w-0 sm:col-span-2 print:col-span-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Mã nhân viên
                  </div>
                  <div className="font-bold text-slate-900 mt-0.5">
                    {targetProfile.employeeCode || '—'}
                  </div>
                </div>

                <div className="min-w-0 sm:col-span-2 print:col-span-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Chức danh
                  </div>
                  <div className="font-semibold text-slate-800 truncate mt-0.5">
                    {targetProfile.jobTitle || '—'}
                  </div>
                </div>

                <div className="min-w-0 col-span-2 sm:col-span-3 print:col-span-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Nơi làm việc
                  </div>
                  <div className="font-semibold text-slate-800 truncate mt-0.5">
                    {targetProfile.workplace || '—'}
                  </div>
                </div>

                <div className="min-w-0 sm:col-span-2 print:col-span-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Tài khoản
                  </div>
                  <div className="font-semibold text-blue-700 truncate mt-0.5">
                    @{targetUsername}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 3 Summary Boxes + Vietnamese Words */}
          <div className="space-y-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 print:grid-cols-3 gap-3">
              <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                  1. Tổng lương đơn giá
                </div>
                <div className="text-base sm:text-lg font-extrabold text-indigo-900 mt-0.5">
                  {formatVND(totalUnit)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Tính trên Phí DV trước thuế (HĐ xuất hóa đơn trong kỳ, trừ phí thiết bị)
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  2. Tổng hoa hồng thực nhận
                </div>
                <div className="text-base sm:text-lg font-extrabold text-emerald-800 mt-0.5">
                  {formatVND(totalComm)}
                </div>
                <div className="text-[10px] text-slate-500">
                  Tính trên Phí DV trước thuế (HĐ thanh toán trong kỳ, trừ phí thiết bị)
                </div>
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-slate-900 text-white print:bg-slate-100 print:text-slate-950 print:border-2 print:border-slate-800">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-300 print:text-slate-600">
                  3. Tổng thu nhập thực lãnh
                </div>
                <div className="text-base sm:text-lg font-extrabold text-amber-400 print:text-slate-950 mt-0.5">
                  {formatVND(netTotal)}
                </div>
                <div className="text-[10px] text-emerald-300 print:text-emerald-700 font-semibold">
                  Tổng thực nhận kỳ {formatPeriodLabel(selectedYm)} (Mục 1 + Mục 2)
                </div>
              </div>
            </div>
            <div className="px-3.5 py-1.5 rounded-lg bg-amber-50/80 border border-amber-200 text-xs">
              <span className="font-semibold text-slate-700">Số tiền bằng chữ: </span>
              <strong className="italic text-slate-950">
                {numberToVietnameseCurrencyWords(netTotal)}
              </strong>
            </div>
          </div>

          {/* Table 1 — Landscape Wide Columns */}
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
              <table className="w-full text-left border-collapse text-[10.5px] print:text-[10px]">
                <thead className="bg-slate-100 text-slate-900 border-b border-slate-300">
                  <tr>
                    <th className="px-1.5 py-2 font-bold text-center border-r border-slate-300 w-8">
                      STT
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Ngày tạo HĐ
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Ngày xuất HĐ
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Mã thanh toán
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Mã thuê bao
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 min-w-[230px] w-[26%]">
                      Khách hàng
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 min-w-[115px]">
                      Dịch vụ
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      SL DV
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-right whitespace-nowrap">
                      Đơn giá trước thuế
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      % ĐG
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-right whitespace-nowrap">
                      Lương ĐG
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      Ngày TT
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      % HH
                    </th>
                    <th className="px-1.5 py-2 font-bold text-right whitespace-nowrap">Hoa hồng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {newInPeriod.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="py-4 text-center text-slate-400 italic">
                        Không có hợp đồng xuất hóa đơn trong kỳ này.
                      </td>
                    </tr>
                  ) : (
                    newInPeriod.map(({ rec, m }, i) => (
                      <tr key={rec.id}>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300">
                          {i + 1}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap">
                          {formatDateVN(rec.contractDate)}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap font-medium">
                          {formatDateVN(rec.invoiceDate)}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap">
                          {rec.paymentCode}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap text-slate-700">
                          {rec.subscriberCode}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300 font-semibold min-w-[230px] leading-snug">
                          {rec.customerName}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 min-w-[115px]">
                          {parseRecordServices(rec).join(', ')}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap font-semibold">
                          {formatQtyVN(m.serviceQty)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right border-r border-slate-300 whitespace-nowrap">
                          {formatVND(m.feePreTax)}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {m.unitSalaryPct}%
                        </td>
                        <td className="px-1.5 py-1.5 text-right font-bold border-r border-slate-300 whitespace-nowrap">
                          {formatVND(m.unitSalaryAmount)}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {rec.paymentDate ? formatDateVN(rec.paymentDate) : 'Chưa TT'}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {m.commissionPct}%
                        </td>
                        <td className="px-1.5 py-1.5 text-right font-bold whitespace-nowrap">
                          {formatVND(m.commissionAmount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-300">
                  <tr>
                    <td colSpan={8} className="px-2 py-2 text-right border-r border-slate-300">
                      Cộng mục I ({newInPeriod.length} HĐ):
                    </td>
                    <td className="px-1.5 py-2 text-right border-r border-slate-300 whitespace-nowrap">
                      {formatVND(t1Fee)}
                    </td>
                    <td className="px-1.5 py-2 border-r border-slate-300" />
                    <td className="px-1.5 py-2 text-right text-indigo-800 border-r border-slate-300 whitespace-nowrap">
                      {formatVND(t1Unit)}
                    </td>
                    <td colSpan={2} className="px-1.5 py-2 border-r border-slate-300" />
                    <td className="px-1.5 py-2 text-right text-emerald-800 whitespace-nowrap">
                      {formatVND(t1Comm)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Table 2 — Landscape Wide Columns */}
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
              <table className="w-full text-left border-collapse text-[10.5px] print:text-[10px]">
                <thead className="bg-slate-100 text-slate-900 border-b border-slate-300">
                  <tr>
                    <th className="px-1.5 py-2 font-bold text-center border-r border-slate-300 w-8">
                      STT
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Kỳ gốc
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Ngày xuất HĐ
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Mã thanh toán
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 whitespace-nowrap">
                      Mã thuê bao
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 min-w-[240px] w-[28%]">
                      Khách hàng
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 min-w-[120px]">
                      Dịch vụ
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      SL DV
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-right whitespace-nowrap">
                      Đơn giá trước thuế
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      Ngày TT
                    </th>
                    <th className="px-1.5 py-2 font-bold border-r border-slate-300 text-center whitespace-nowrap">
                      % HH
                    </th>
                    <th className="px-1.5 py-2 font-bold text-right whitespace-nowrap">
                      Hoa hồng thực nhận
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {priorPaidInPeriod.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="py-4 text-center text-slate-400 italic">
                        Không có hợp đồng kỳ trước thanh toán trong kỳ này.
                      </td>
                    </tr>
                  ) : (
                    priorPaidInPeriod.map(({ rec, m }, i) => (
                      <tr key={rec.id}>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300">
                          {i + 1}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap text-slate-600 font-medium">
                          Kỳ {formatPeriodLabel(m.invoiceMonth || m.contractMonth)}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap">
                          {formatDateVN(rec.invoiceDate || rec.contractDate)}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap">
                          {rec.paymentCode}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 whitespace-nowrap text-slate-700">
                          {rec.subscriberCode}
                        </td>
                        <td className="px-2 py-1.5 border-r border-slate-300 font-semibold min-w-[240px] leading-snug">
                          {rec.customerName}
                        </td>
                        <td className="px-1.5 py-1.5 border-r border-slate-300 min-w-[120px]">
                          {parseRecordServices(rec).join(', ')}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap font-semibold">
                          {formatQtyVN(m.serviceQty)}
                        </td>
                        <td className="px-1.5 py-1.5 text-right border-r border-slate-300 whitespace-nowrap">
                          {formatVND(m.feePreTax)}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {formatDateVN(rec.paymentDate)}
                        </td>
                        <td className="px-1.5 py-1.5 text-center border-r border-slate-300 whitespace-nowrap">
                          {m.commissionPct}%
                        </td>
                        <td className="px-1.5 py-1.5 text-right font-bold whitespace-nowrap">
                          {formatVND(m.commissionAmount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot className="bg-slate-50 font-bold border-t border-slate-300">
                  <tr>
                    <td colSpan={8} className="px-2 py-2 text-right border-r border-slate-300">
                      Cộng mục II ({priorPaidInPeriod.length} HĐ):
                    </td>
                    <td className="px-1.5 py-2 text-right border-r border-slate-300 whitespace-nowrap">
                      {formatVND(t2Fee)}
                    </td>
                    <td colSpan={2} className="px-1.5 py-2 border-r border-slate-300" />
                    <td className="px-1.5 py-2 text-right text-emerald-800 whitespace-nowrap">
                      {formatVND(t2Comm)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Signature Block */}
          <div
            id="payslipSignatureBlock"
            className="relative z-[5] grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-8 pt-3 text-center text-xs"
          >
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
              <div className="h-12" />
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
              <div className="h-12" />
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

          <div className="relative z-[5] pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
            <span>© Bản quyền hệ thống: {COPYRIGHT_WATERMARK_CANONICAL}</span>
            <span>
              Kỳ đối soát: {formatPeriodLabel(selectedYm)} · @{targetUsername || 'kiendt.stg'}
            </span>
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
