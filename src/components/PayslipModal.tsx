import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  FileCheck2,
  FileSpreadsheet,
  Loader2,
  Lock,
  PenTool,
  Pencil,
  Printer,
  Unlock,
  Upload,
  UserCog,
  X,
} from 'lucide-react';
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
import { SignaturePadModal } from './SignaturePadModal';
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

  // Crisp subtle copyright footer inside dedicated bottom margin band
  const footerFontSize = Math.max(15, Math.round(width * 0.0082));
  const padX = Math.round(width * 0.012);
  const footerY = height - Math.max(12, Math.round(footerFontSize * 0.9));
  ctx.font = `600 ${footerFontSize}px "Be Vietnam Pro", Arial, sans-serif`;
  ctx.fillStyle = 'rgba(51, 65, 85, 0.78)';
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
  onSavePreparerSignature: (patch: {
    preparerSignatureDataUrl?: string;
    preparerSignatureSigned?: boolean;
  }) => Promise<void>;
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
  onSavePreparerSignature,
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
  const [sigModalOpen, setSigModalOpen] = useState(false);
  const [updatingSig, setUpdatingSig] = useState(false);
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

  const exportPayslipToExcel = async () => {
    const XLSX = await import('xlsx');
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
    let stagingHost: HTMLDivElement | null = null;
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => undefined);
      }

      const watermarkInfo = buildPayslipWatermarkInfo(targetProfile, targetUsername);
      const periodText = formatPeriodLabel(selectedYm);

      // Build an unclipped off-screen A4-landscape staging container so narrow viewports,
      // modal scrolling, or overflow-hidden NEVER crop any table columns or bottom rows.
      const STAGING_WIDTH_PX = 1380;
      stagingHost = document.createElement('div');
      stagingHost.setAttribute('aria-hidden', 'true');
      stagingHost.style.position = 'fixed';
      stagingHost.style.left = '-100000px';
      stagingHost.style.top = '0';
      stagingHost.style.width = `${STAGING_WIDTH_PX}px`;
      stagingHost.style.background = '#ffffff';
      stagingHost.style.zIndex = '-1';
      stagingHost.style.pointerEvents = 'none';
      stagingHost.style.overflow = 'visible';

      const clonedArea = printEl.cloneNode(true) as HTMLElement;
      clonedArea.id = 'payslipPrintAreaPdfStage';
      clonedArea.style.width = `${STAGING_WIDTH_PX}px`;
      clonedArea.style.maxWidth = 'none';
      clonedArea.style.margin = '0';
      clonedArea.style.border = 'none';
      clonedArea.style.borderRadius = '0';
      clonedArea.style.padding = '18px 22px 24px 22px';
      clonedArea.style.boxShadow = 'none';
      clonedArea.style.overflow = 'visible';
      clonedArea.style.background = '#ffffff';
      clonedArea.style.color = '#0f172a';
      clonedArea.classList.remove('overflow-hidden', 'mt-4', 'rounded-xl', 'border');

      // Remove interactive/screen-only nodes & DOM watermark (canvas watermark paints cleanly per page)
      clonedArea.querySelectorAll('.no-print, .no-pdf, .payslip-dom-watermark').forEach((node) => {
        node.remove();
      });

      // Force full landscape desktop layout regardless of current browser viewport width
      const headerRow = clonedArea.querySelector<HTMLElement>('[data-pdf-header-row]');
      if (headerRow) {
        headerRow.style.display = 'flex';
        headerRow.style.flexDirection = 'row';
        headerRow.style.alignItems = 'flex-start';
        headerRow.style.justifyContent = 'space-between';
      }
      const headerMeta = clonedArea.querySelector<HTMLElement>('[data-pdf-header-meta]');
      if (headerMeta) {
        headerMeta.style.display = 'flex';
        headerMeta.style.flexDirection = 'column';
        headerMeta.style.alignItems = 'flex-end';
        headerMeta.style.textAlign = 'right';
      }
      const staffGrid = clonedArea.querySelector<HTMLElement>('[data-pdf-staff-grid]');
      if (staffGrid) {
        staffGrid.style.display = 'grid';
        staffGrid.style.gridTemplateColumns = '3fr 2fr 2fr 3fr 2fr';
        staffGrid.style.gap = '6px 16px';
        Array.from(staffGrid.children).forEach((child) => {
          (child as HTMLElement).style.gridColumn = 'auto';
        });
      }
      const summaryGrid = clonedArea.querySelector<HTMLElement>('[data-pdf-summary-grid]');
      if (summaryGrid) {
        summaryGrid.style.display = 'grid';
        summaryGrid.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
        summaryGrid.style.gap = '12px';
      }
      const signatureGrid = clonedArea.querySelector<HTMLElement>('#payslipSignatureBlock');
      if (signatureGrid) {
        signatureGrid.style.display = 'grid';
        signatureGrid.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
        signatureGrid.style.gap = '32px';
      }

      // Unclip all tables and text so 100% of columns and cell text are visible
      clonedArea.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach((wrap) => {
        wrap.style.overflow = 'visible';
        wrap.style.maxWidth = 'none';
      });
      clonedArea.querySelectorAll<HTMLElement>('.truncate').forEach((node) => {
        node.classList.remove('truncate');
        node.style.whiteSpace = 'normal';
        node.style.overflow = 'visible';
        node.style.textOverflow = 'clip';
      });
      clonedArea.querySelectorAll<HTMLTableElement>('table').forEach((tbl) => {
        tbl.style.width = '100%';
        tbl.style.minWidth = '0';
        tbl.style.tableLayout = 'fixed';
        tbl.style.fontSize = '11px';
      });
      clonedArea.querySelectorAll<HTMLElement>('th, td').forEach((cell) => {
        cell.style.minWidth = '0';
        if (!cell.classList.contains('payslip-nowrap-num')) {
          cell.style.whiteSpace = 'normal';
          cell.style.wordBreak = 'break-word';
          cell.style.overflowWrap = 'anywhere';
        } else {
          cell.style.whiteSpace = 'nowrap';
        }
      });

      stagingHost.appendChild(clonedArea);
      document.body.appendChild(stagingHost);

      // Force layout reflow and measure true unclipped bounds + safe row break positions
      const totalDomWidth = Math.max(STAGING_WIDTH_PX, Math.ceil(clonedArea.scrollWidth));
      if (totalDomWidth > STAGING_WIDTH_PX) {
        stagingHost.style.width = `${totalDomWidth}px`;
        clonedArea.style.width = `${totalDomWidth}px`;
      }
      const stageRect = clonedArea.getBoundingClientRect();
      const totalDomHeight = Math.max(Math.ceil(clonedArea.scrollHeight), Math.ceil(stageRect.height));

      // Collect safe vertical cut points (bottom of every row, block, and top of signature block)
      const domBreakPoints = new Set<number>([0, totalDomHeight]);
      clonedArea
        .querySelectorAll<HTMLElement>('tr, [data-pdf-block], #payslipSignatureBlock')
        .forEach((el) => {
          const r = el.getBoundingClientRect();
          const relTop = Math.round(r.top - stageRect.top);
          const relBottom = Math.round(r.bottom - stageRect.top);
          if (relTop > 0 && relTop < totalDomHeight) domBreakPoints.add(relTop);
          if (relBottom > 0 && relBottom <= totalDomHeight) domBreakPoints.add(relBottom);
        });
      const sigEl = clonedArea.querySelector<HTMLElement>('#payslipSignatureBlock');
      const sigTopDom = sigEl ? Math.round(sigEl.getBoundingClientRect().top - stageRect.top) : -1;
      const sigBottomDom = sigEl
        ? Math.round(sigEl.getBoundingClientRect().bottom - stageRect.top)
        : -1;

      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);

      const canvas = await html2canvas(clonedArea, {
        scale: 2,
        width: totalDomWidth,
        height: totalDomHeight,
        windowWidth: Math.max(1440, totalDomWidth + 40),
        windowHeight: totalDomHeight + 120,
        scrollX: 0,
        scrollY: 0,
        backgroundColor: '#ffffff',
        useCORS: true,
        logging: false,
        onclone: (clonedDoc) => {
          clonedDoc.documentElement.classList.remove('dark-theme');
          clonedDoc.body.classList.remove('dark-theme');
        },
      });

      const pdf = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth(); // 297mm
      const pageHeight = pdf.internal.pageSize.getHeight(); // 210mm
      const marginX = 7;
      const marginTop = 6;
      const marginBottom = 6;
      const footerBandMm = 7; // Dedicated footer strip so copyright & page no. never overlap text
      const contentWidthMm = pageWidth - marginX * 2; // 283mm
      const maxContentHeightMm = pageHeight - marginTop - marginBottom - footerBandMm; // 191mm

      const pxPerMm = canvas.width / contentWidthMm;
      const domToCanvasScale = canvas.height / Math.max(1, totalDomHeight);
      const maxSliceContentPx = Math.floor(maxContentHeightMm * pxPerMm);
      const footerBandPx = Math.ceil(footerBandMm * pxPerMm);
      const fullPageCanvasHeightPx = maxSliceContentPx + footerBandPx;

      const sortedBreakPx = Array.from(domBreakPoints)
        .map((y) => Math.round(y * domToCanvasScale))
        .filter((y) => y >= 0 && y <= canvas.height)
        .sort((a, b) => a - b);

      const sigTopPx = sigTopDom >= 0 ? Math.round(sigTopDom * domToCanvasScale) : -1;
      const sigBottomPx = sigBottomDom >= 0 ? Math.round(sigBottomDom * domToCanvasScale) : -1;

      // If content overflows 1 A4 landscape page by <= 8%, smoothly fit on 1 clean page
      // instead of stranding a nearly-empty signature/footer on page 2.
      const singlePageTolerancePx = Math.floor(maxSliceContentPx * 1.08);
      if (canvas.height <= singlePageTolerancePx) {
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = fullPageCanvasHeightPx;
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          const fitScale =
            canvas.height > maxSliceContentPx ? maxSliceContentPx / canvas.height : 1;
          const drawW = Math.round(canvas.width * fitScale);
          const drawH = Math.round(canvas.height * fitScale);
          const offsetX = Math.round((pageCanvas.width - drawW) / 2);
          ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, offsetX, 0, drawW, drawH);
          paintPayslipCanvasWatermark(
            ctx,
            pageCanvas.width,
            pageCanvas.height,
            watermarkInfo,
            0,
            1,
            periodText
          );
        }
        const imgData = pageCanvas.toDataURL('image/png');
        pdf.addImage(
          imgData,
          'PNG',
          marginX,
          marginTop,
          contentWidthMm,
          maxContentHeightMm + footerBandMm
        );

        const fileName = `PhieuLuong_VNPT_${selectedYm}.pdf`;
        pdf.save(fileName);
        showToast(
          fromPrintFallback
            ? `Khung xem trước đang chặn lệnh In — đã tự động tải file ${fileName} (A4 ngang, 1 trang).`
            : `Đã xuất đầy đủ file PDF khổ A4 ngang (1 trang): ${fileName}`,
          'success'
        );
        return;
      }

      // Compute clean row-aware page slices first so totalPages is exact
      const slices: Array<{ startY: number; endY: number }> = [];
      let cursorY = 0;
      const minSlicePx = Math.floor(maxSliceContentPx * 0.45);

      while (cursorY < canvas.height) {
        const hardEndY = Math.min(canvas.height, cursorY + maxSliceContentPx);
        if (hardEndY >= canvas.height) {
          slices.push({ startY: cursorY, endY: canvas.height });
          break;
        }

        // If the signature block would be split across pages, push the entire signature block to next page
        let chosenEndY = hardEndY;
        if (
          sigTopPx > cursorY + minSlicePx &&
          sigTopPx < hardEndY &&
          sigBottomPx > hardEndY
        ) {
          chosenEndY = sigTopPx;
        } else {
          // Snap to the nearest safe row/section boundary <= hardEndY
          let bestBreak = -1;
          for (let i = sortedBreakPx.length - 1; i >= 0; i -= 1) {
            const bp = sortedBreakPx[i];
            if (bp <= hardEndY && bp >= cursorY + minSlicePx) {
              bestBreak = bp;
              break;
            }
          }
          if (bestBreak > cursorY) {
            chosenEndY = bestBreak;
          }
        }

        if (chosenEndY <= cursorY) {
          chosenEndY = hardEndY;
        }
        slices.push({ startY: cursorY, endY: chosenEndY });
        cursorY = chosenEndY;
      }

      const totalPages = Math.max(1, slices.length);

      slices.forEach((slice, pageIndex) => {
        const sliceHeightPx = Math.max(1, slice.endY - slice.startY);
        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = fullPageCanvasHeightPx;
        const ctx = pageCanvas.getContext('2d');
        if (ctx) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            slice.startY,
            canvas.width,
            sliceHeightPx,
            0,
            0,
            canvas.width,
            sliceHeightPx
          );
          paintPayslipCanvasWatermark(
            ctx,
            pageCanvas.width,
            pageCanvas.height,
            watermarkInfo,
            pageIndex,
            totalPages,
            periodText
          );
        }

        const imgData = pageCanvas.toDataURL('image/png');
        if (pageIndex > 0) pdf.addPage('a4', 'landscape');
        pdf.addImage(
          imgData,
          'PNG',
          marginX,
          marginTop,
          contentWidthMm,
          maxContentHeightMm + footerBandMm
        );
      });

      const fileName = `PhieuLuong_VNPT_${selectedYm}.pdf`;
      pdf.save(fileName);
      showToast(
        fromPrintFallback
          ? `Khung xem trước đang chặn lệnh In — đã tự động tải file ${fileName} (A4 ngang, ${totalPages} trang).`
          : `Đã xuất đầy đủ file PDF khổ A4 ngang (${totalPages} trang): ${fileName}`,
        'success'
      );
    } catch (err) {
      console.error('exportPayslipToPdf failed:', err);
      showToast('Không thể tạo file PDF. Vui lòng thử lại.', 'error');
    } finally {
      if (stagingHost && stagingHost.parentNode) {
        stagingHost.parentNode.removeChild(stagingHost);
      }
      setIsExportingPdf(false);
    }
  };

  const handlePrintPayslip = () => {
    let printDialogOpened = false;
    document.body.setAttribute('data-print-doc', 'payslip');

    const existingPageStyle = document.getElementById('dynamic-a4-print-page');
    if (existingPageStyle) existingPageStyle.remove();
    const pageStyle = document.createElement('style');
    pageStyle.id = 'dynamic-a4-print-page';
    pageStyle.textContent = '@page { size: A4 landscape; margin: 7mm 8mm; }';
    document.head.appendChild(pageStyle);

    const cleanup = () => {
      document.body.removeAttribute('data-print-doc');
      const injected = document.getElementById('dynamic-a4-print-page');
      if (injected) injected.remove();
    };
    const markOpened = () => {
      printDialogOpened = true;
    };
    window.addEventListener('beforeprint', markOpened, { once: true });
    window.addEventListener('afterprint', cleanup, { once: true });
    try {
      window.print();
    } catch {
      // Blocked in sandboxed iframe
    }
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', markOpened);
      if (!printDialogOpened) {
        cleanup();
        void exportPayslipToPdf(true);
      }
    }, 280);
  };

  return (
    <div
      id="payslipModal"
      className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[94] flex items-end sm:items-center justify-center p-0 sm:p-4 sm:overflow-y-auto"
    >
      <div
        id="payslipModalDialog"
        className="mobile-touch-form bg-white rounded-none sm:rounded-2xl shadow-2xl max-w-[1260px] w-full h-[100dvh] sm:h-auto sm:max-h-[94vh] border-0 sm:border sm:border-slate-200 sm:my-auto flex flex-col overflow-hidden print:block print:h-auto print:max-h-none print:overflow-visible"
      >
        {/* Sticky Header */}
        <div className="no-print shrink-0 px-4 sm:px-6 pt-3.5 sm:pt-5 pb-3 border-b border-slate-200 bg-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <IllustratedEmblem kind="finance" size={36} rounded="xl" />
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-slate-900 truncate">
                Phiếu Lương &amp; Đối Soát
              </h3>
              <p className="hidden sm:block text-xs text-slate-500">
                Chốt số liệu kỳ lương, bảo vệ dữ liệu đã đối soát và xuất Phiếu lương A4 khổ ngang
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-9 h-9 sm:w-8 sm:h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-3.5 sm:py-4 print:overflow-visible print:p-0">
          <div className="no-print p-3 sm:p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between sm:justify-start gap-2">
              <div className="flex items-center gap-2 flex-1 sm:flex-initial">
                <label className="text-xs font-bold text-slate-700 hidden sm:flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-indigo-600" />
                  <span>Chọn kỳ lương:</span>
                </label>
                <select
                  value={selectedYm}
                  onChange={(e) => setSelectedYm(e.target.value)}
                  className="flex-1 sm:flex-initial h-10 sm:h-8 px-3 rounded-xl border border-indigo-300 bg-white text-xs font-extrabold text-slate-900"
                >
                  {availablePeriods.map((ym) => (
                    <option key={ym} value={ym}>
                      Tháng {formatPeriodLabel(ym)}
                      {isPeriodLocked(ym, lockedPeriods) ? ' (Đã chốt)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-bold border shrink-0 ${
                  locked
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-blue-50 text-blue-700 border-blue-200'
                }`}
              >
                {locked ? 'Đã chốt sổ' : 'Chưa chốt sổ'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onToggleLockPeriod(selectedYm)}
                className={`h-10 sm:h-auto inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 sm:py-1.5 rounded-xl text-white text-xs font-bold shadow-xs transition cursor-pointer ${
                  locked ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {locked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                <span>{locked ? 'Mở khóa kỳ' : 'Chốt sổ kỳ'}</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={() => void exportPayslipToPdf(false)}
                className="h-10 sm:h-auto inline-flex items-center justify-center gap-1.5 px-3 sm:px-3.5 sm:py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                {isExportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileCheck2 className="w-3.5 h-3.5" />
                )}
                <span className="sm:hidden">{isExportingPdf ? 'Đang tạo...' : 'Xuất PDF'}</span>
                <span className="hidden sm:inline">
                  {isExportingPdf ? 'Đang tạo PDF...' : 'Xuất PDF (A4 ngang)'}
                </span>
              </button>
              <button
                type="button"
                onClick={exportPayslipToExcel}
                className="h-10 sm:h-auto inline-flex items-center justify-center gap-1.5 px-3 sm:py-1.5 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
                <span className="sm:hidden">Xuất Excel</span>
                <span className="hidden sm:inline">Xuất Excel Phiếu Lương</span>
              </button>
              <button
                type="button"
                disabled={isExportingPdf}
                onClick={handlePrintPayslip}
                className="h-10 sm:h-auto inline-flex items-center justify-center gap-1.5 px-3 sm:py-1.5 rounded-xl bg-white hover:bg-blue-50 disabled:opacity-60 text-blue-700 border border-blue-300 text-xs font-bold shadow-2xs transition cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>In trực tiếp</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenProfileModal()}
                className="col-span-2 sm:col-span-1 h-10 sm:h-auto inline-flex items-center justify-center gap-1.5 px-3 sm:py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 text-xs font-bold shadow-2xs transition cursor-pointer"
              >
                <UserCog className="w-3.5 h-3.5 text-emerald-600" />
                <span>Thông tin cá nhân &amp; người ký duyệt</span>
              </button>
            </div>
          </div>

          {/* MOBILE QUICK-READ PAYSLIP SUMMARY (Zero horizontal scroll on phones; hidden in print & sm+) */}
          <div className="no-print sm:hidden mt-3.5 space-y-3 tabular-nums">
            <div className="p-3.5 rounded-2xl bg-blue-50/75 border-2 border-[#005aab] space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#005aab]">
                  Tổng thu nhập thực lãnh · T{formatPeriodLabel(selectedYm)}
                </span>
                <button
                  type="button"
                  onClick={() => setSigModalOpen(true)}
                  className="px-2 py-1 rounded-lg bg-white text-[#005aab] border border-blue-200 text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <PenTool className="w-3 h-3" />
                  <span>{targetProfile.preparerSignatureSigned ? 'Đã ký' : 'Ký tên'}</span>
                </button>
              </div>
              <div className="text-xl font-extrabold text-slate-950">{formatVND(netTotal)}</div>
              <div className="text-[11px] italic text-slate-700 leading-snug">
                Bằng chữ: <strong>{numberToVietnameseCurrencyWords(netTotal)}</strong>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                  1. Lương đơn giá
                </div>
                <div className="text-sm font-extrabold text-indigo-900 mt-0.5">
                  {formatVND(totalUnit)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">{newInPeriod.length} HĐ trong kỳ</div>
              </div>
              <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                  2. Hoa hồng nhận
                </div>
                <div className="text-sm font-extrabold text-emerald-800 mt-0.5">
                  {formatVND(totalComm)}
                </div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  Gồm {priorPaidInPeriod.length} HĐ kỳ trước TT
                </div>
              </div>
            </div>

            {/* Mobile Section I */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                  I. HĐ xuất hóa đơn trong kỳ
                </h4>
                <span className="text-[11px] font-bold text-indigo-700">{newInPeriod.length} HĐ</span>
              </div>
              {newInPeriod.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-400">
                  Không có hợp đồng xuất hóa đơn trong kỳ này.
                </div>
              ) : (
                <div className="space-y-2">
                  {newInPeriod.map(({ rec, m }, idx) => (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 leading-snug">
                            {idx + 1}. {rec.customerName}
                          </div>
                          <div className="text-[11px] text-blue-700 font-medium truncate">
                            {parseRecordServices(rec).join(', ')} · SL {formatQtyVN(m.serviceQty)}
                          </div>
                        </div>
                        <span className="text-[10.5px] font-semibold text-slate-500 shrink-0">
                          {formatDateVN(rec.invoiceDate)}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-slate-100 text-[11px]">
                        <div>
                          <div className="text-[9.5px] text-slate-500">Đơn giá TT</div>
                          <div className="font-bold text-slate-800">{formatVND(m.feePreTax)}</div>
                        </div>
                        <div>
                          <div className="text-[9.5px] text-slate-500">Lương ĐG ({m.unitSalaryPct}%)</div>
                          <div className="font-bold text-indigo-700">{formatVND(m.unitSalaryAmount)}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[9.5px] text-slate-500">
                            {rec.paymentDate ? `HH (${m.commissionPct}%)` : 'Chưa TT'}
                          </div>
                          <div className="font-bold text-emerald-700">{formatVND(m.commissionAmount)}</div>
                        </div>
                      </div>
                    </div>
                  ))}
                  <div className="px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">Cộng mục I</span>
                    <span className="text-indigo-800">
                      ĐG {formatVND(t1Unit)} · HH {formatVND(t1Comm)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Mobile Section II */}
            <div className="space-y-2">
              <div className="flex items-center justify-between px-0.5">
                <h4 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-800">
                  II. Kỳ trước thanh toán trong kỳ
                </h4>
                <span className="text-[11px] font-bold text-emerald-700">{priorPaidInPeriod.length} HĐ</span>
              </div>
              {priorPaidInPeriod.length === 0 ? (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-200 text-center text-xs text-slate-400">
                  Không có hợp đồng kỳ trước thanh toán trong kỳ này.
                </div>
              ) : (
                <div className="space-y-2">
                  {priorPaidInPeriod.map(({ rec, m }, idx) => (
                    <div
                      key={rec.id}
                      className="p-3 rounded-xl bg-white border border-slate-200 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900 leading-snug">
                            {idx + 1}. {rec.customerName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Kỳ {formatPeriodLabel(m.invoiceMonth || m.contractMonth)} · TT {formatDateVN(rec.paymentDate)}
                          </div>
                        </div>
                        <span className="text-xs font-extrabold text-emerald-700 shrink-0">
                          +{formatVND(m.commissionAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-600 pt-1 border-t border-slate-100">
                        <span className="truncate pr-2">{parseRecordServices(rec).join(', ')}</span>
                        <span className="shrink-0 font-semibold">
                          ĐG {formatVND(m.feePreTax)} ({m.commissionPct}%)
                        </span>
                      </div>
                    </div>
                  ))}
                  <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs font-bold">
                    <span className="text-emerald-900">Cộng mục II</span>
                    <span className="text-emerald-800">Hoa hồng {formatVND(t2Comm)}</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* A4 LANDSCAPE PAYSLIP PREVIEW TRAY (Always mounted for 100% faithful PDF & Print) */}
          <div className="a4-preview-stage mt-4 rounded-xl p-2.5 sm:p-5 overflow-x-auto">
            <div className="no-print flex items-center justify-between gap-2 max-w-[1123px] mx-auto mb-2.5 text-[11px] text-slate-600">
              <span className="font-semibold">
                <span className="sm:hidden">Bản A4 ngang chuẩn in (vuốt ngang để xem &amp; ký tên)</span>
                <span className="hidden sm:inline">
                  Bản xem trước chuẩn khổ giấy A4 ngang (297 × 210 mm)
                </span>
              </span>
              <span className="hidden sm:inline text-slate-500">
                Tự động lặp tiêu đề bảng và giữ nguyên khối ký khi in nhiều trang
              </span>
            </div>

          <div
            id="payslipPrintArea"
            className="relative overflow-hidden w-full min-w-[1040px] max-w-[1123px] mx-auto bg-white border border-slate-300 shadow-sm p-6 sm:p-8 text-slate-900 space-y-4 font-sans tabular-nums"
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
            <div
              data-pdf-block="header"
              className="relative z-[5] space-y-3 pb-3.5 border-b-2 border-[#005aab]"
            >
              <div
                data-pdf-header-row
                className="flex flex-row items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-lg bg-white border border-blue-200 flex items-center justify-center shrink-0 p-1">
                    <VnptLogo />
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-extrabold uppercase tracking-wide text-[#005aab] break-words">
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
                    <div className="text-[10.5px] text-slate-600">
                      {targetProfile.workplace || 'Hệ thống Quản lý Hợp đồng & Đối soát Thu nhập VNPT'}
                    </div>

                    {unitEditorOpen && (
                      <div className="no-print flex flex-row items-center gap-1.5 pt-1">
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

                <div
                  data-pdf-header-meta
                  className="flex flex-col items-end gap-0.5 text-[11px] shrink-0 text-right"
                >
                  <div className="text-slate-600">
                    Ngày lập phiếu:{' '}
                    <strong className="text-slate-900">{formatDateVN(getTodayISODate())}</strong>
                  </div>
                  <div className="text-slate-600">
                    Kỳ đối soát:{' '}
                    <strong className="text-slate-900">Tháng {formatPeriodLabel(selectedYm)}</strong>
                  </div>
                  <div className="text-slate-600">
                    Trạng thái:{' '}
                    <strong className={locked ? 'text-emerald-700' : 'text-[#005aab]'}>
                      {locked ? 'Đã chốt sổ đối soát' : 'Đang mở (Tạm tính)'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="text-center pt-0.5">
                <h2 className="text-base sm:text-[18px] font-extrabold text-slate-950 uppercase tracking-tight leading-snug">
                  BẢNG KÊ ĐỐI SOÁT LƯƠNG ĐƠN GIÁ &amp; HOA HỒNG THÁNG {formatPeriodLabel(selectedYm)}
                </h2>
              </div>

              {/* Clean 1-Row Landscape Staff Info Strip */}
              <div className="bg-slate-50/70 border border-slate-300 rounded-md px-3.5 py-2.5 space-y-2">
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

                <div
                  data-pdf-staff-grid
                  className="grid grid-cols-12 gap-x-4 gap-y-1.5 text-[11px]"
                >
                  <div className="min-w-0 col-span-3">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Họ và tên
                    </div>
                    <div className="font-bold text-slate-950 mt-0.5">
                      {targetProfile.displayName || targetUsername}
                    </div>
                  </div>

                  <div className="min-w-0 col-span-2 border-l border-slate-200 pl-3">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Mã nhân viên
                    </div>
                    <div className="font-bold text-slate-900 mt-0.5 font-mono">
                      {targetProfile.employeeCode || '—'}
                    </div>
                  </div>

                  <div className="min-w-0 col-span-2 border-l border-slate-200 pl-3">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Chức danh
                    </div>
                    <div className="font-semibold text-slate-800 mt-0.5">
                      {targetProfile.jobTitle || '—'}
                    </div>
                  </div>

                  <div className="min-w-0 col-span-3 border-l border-slate-200 pl-3">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Nơi làm việc
                    </div>
                    <div className="font-semibold text-slate-800 mt-0.5">
                      {targetProfile.workplace || '—'}
                    </div>
                  </div>

                  <div className="min-w-0 col-span-2 border-l border-slate-200 pl-3">
                    <div className="text-[9.5px] font-semibold uppercase tracking-wide text-slate-500">
                      Tài khoản
                    </div>
                    <div className="font-semibold text-[#005aab] mt-0.5">
                      @{targetUsername}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3 Ink-Friendly Summary Boxes + Vietnamese Words */}
            <div data-pdf-block="summary" className="relative z-[5] space-y-2">
              <div data-pdf-summary-grid className="grid grid-cols-3 gap-3">
                <div className="px-3.5 py-2.5 rounded-md bg-indigo-50/70 border border-indigo-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                    1. Tổng lương đơn giá
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-indigo-900 mt-0.5">
                    {formatVND(totalUnit)}
                  </div>
                  <div className="text-[10px] text-slate-600 leading-snug">
                    Tính trên Phí DV trước thuế (HĐ xuất hóa đơn trong kỳ, trừ thiết bị)
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-md bg-emerald-50/70 border border-emerald-200">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                    2. Tổng hoa hồng thực nhận
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-emerald-800 mt-0.5">
                    {formatVND(totalComm)}
                  </div>
                  <div className="text-[10px] text-slate-600 leading-snug">
                    Tính trên Phí DV trước thuế (HĐ thanh toán trong kỳ, trừ thiết bị)
                  </div>
                </div>

                <div className="px-3.5 py-2.5 rounded-md bg-blue-50/70 border-2 border-[#005aab]">
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-[#005aab]">
                    3. Tổng thu nhập thực lãnh
                  </div>
                  <div className="text-base sm:text-lg font-extrabold text-slate-950 mt-0.5">
                    {formatVND(netTotal)}
                  </div>
                  <div className="text-[10px] text-[#005aab] font-semibold leading-snug">
                    Tổng thực nhận kỳ {formatPeriodLabel(selectedYm)} (Mục 1 + Mục 2)
                  </div>
                </div>
              </div>

              <div className="px-3.5 py-1.5 rounded-md bg-amber-50/80 border border-amber-200 text-xs">
                <span className="font-semibold text-slate-700">Số tiền bằng chữ: </span>
                <strong className="italic text-slate-950">
                  {numberToVietnameseCurrencyWords(netTotal)}
                </strong>
              </div>
            </div>

            {/* Table 1 — Landscape Proportional Columns (Fits 100% A4 Landscape) */}
            <div className="relative z-[5] space-y-1.5">
              <div data-pdf-block="t1-heading" className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                  I. Hợp đồng xuất hóa đơn trong kỳ ({formatPeriodLabel(selectedYm)})
                </h4>
                <span className="text-[11px] font-bold text-indigo-700">
                  {newInPeriod.length} hợp đồng
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-400 rounded-sm">
                <table className="w-full table-fixed text-left border-collapse text-[10.5px] print:text-[8.5pt]">
                  <colgroup>
                    <col style={{ width: '2.8%' }} />
                    <col style={{ width: '6.3%' }} />
                    <col style={{ width: '6.3%' }} />
                    <col style={{ width: '7.5%' }} />
                    <col style={{ width: '7.8%' }} />
                    <col style={{ width: '17.6%' }} />
                    <col style={{ width: '10.6%' }} />
                    <col style={{ width: '3.0%' }} />
                    <col style={{ width: '8.3%' }} />
                    <col style={{ width: '3.8%' }} />
                    <col style={{ width: '7.8%' }} />
                    <col style={{ width: '6.4%' }} />
                    <col style={{ width: '3.8%' }} />
                    <col style={{ width: '8.0%' }} />
                  </colgroup>
                  <thead className="bg-slate-100 text-slate-900 border-b border-slate-400">
                    <tr>
                      <th className="px-1 py-2 font-bold text-center border-r border-slate-300">
                        STT
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Ngày tạo HĐ
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Ngày xuất HĐ
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Mã thanh toán
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Mã thuê bao
                      </th>
                      <th className="px-1.5 py-2 font-bold border-r border-slate-300">
                        Khách hàng
                      </th>
                      <th className="px-1.5 py-2 font-bold border-r border-slate-300">
                        Dịch vụ
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        SL
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-right leading-tight">
                        Đơn giá trước thuế
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        % ĐG
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-right leading-tight">
                        Lương ĐG
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        Ngày TT
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        % HH
                      </th>
                      <th className="px-1 py-2 font-bold text-right leading-tight">Hoa hồng</th>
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
                        <tr key={rec.id} className={i % 2 === 1 ? 'bg-slate-50/50' : ''}>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {i + 1}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 payslip-nowrap-num">
                            {formatDateVN(rec.contractDate)}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 payslip-nowrap-num font-medium">
                            {formatDateVN(rec.invoiceDate)}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 break-words leading-snug">
                            {rec.paymentCode}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 text-slate-700 break-words leading-snug">
                            {rec.subscriberCode}
                          </td>
                          <td className="px-1.5 py-1.5 border-r border-slate-300 font-semibold break-words leading-snug">
                            {rec.customerName}
                          </td>
                          <td className="px-1.5 py-1.5 border-r border-slate-300 break-words leading-snug">
                            {parseRecordServices(rec).join(', ')}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num font-semibold">
                            {formatQtyVN(m.serviceQty)}
                          </td>
                          <td className="px-1 py-1.5 text-right border-r border-slate-300 payslip-nowrap-num">
                            {formatVND(m.feePreTax)}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {m.unitSalaryPct}%
                          </td>
                          <td className="px-1 py-1.5 text-right font-bold border-r border-slate-300 payslip-nowrap-num">
                            {formatVND(m.unitSalaryAmount)}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {rec.paymentDate ? formatDateVN(rec.paymentDate) : 'Chưa TT'}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {m.commissionPct}%
                          </td>
                          <td className="px-1 py-1.5 text-right font-bold payslip-nowrap-num">
                            {formatVND(m.commissionAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-100/80 font-bold border-t-2 border-slate-400">
                    <tr>
                      <td colSpan={8} className="px-2 py-2 text-right border-r border-slate-300">
                        Cộng mục I ({newInPeriod.length} HĐ):
                      </td>
                      <td className="px-1 py-2 text-right border-r border-slate-300 payslip-nowrap-num">
                        {formatVND(t1Fee)}
                      </td>
                      <td className="px-1 py-2 border-r border-slate-300" />
                      <td className="px-1 py-2 text-right text-indigo-800 border-r border-slate-300 payslip-nowrap-num">
                        {formatVND(t1Unit)}
                      </td>
                      <td colSpan={2} className="px-1 py-2 border-r border-slate-300" />
                      <td className="px-1 py-2 text-right text-emerald-800 payslip-nowrap-num">
                        {formatVND(t1Comm)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Table 2 — Landscape Proportional Columns (Fits 100% A4 Landscape) */}
            <div className="relative z-[5] space-y-1.5">
              <div data-pdf-block="t2-heading" className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-900">
                  II. Hợp đồng kỳ trước khách thanh toán trong kỳ ({formatPeriodLabel(selectedYm)})
                </h4>
                <span className="text-[11px] font-bold text-emerald-700">
                  {priorPaidInPeriod.length} hợp đồng
                </span>
              </div>
              <div className="overflow-x-auto border border-slate-400 rounded-sm">
                <table className="w-full table-fixed text-left border-collapse text-[10.5px] print:text-[8.5pt]">
                  <colgroup>
                    <col style={{ width: '3.0%' }} />
                    <col style={{ width: '6.6%' }} />
                    <col style={{ width: '6.8%' }} />
                    <col style={{ width: '8.4%' }} />
                    <col style={{ width: '8.8%' }} />
                    <col style={{ width: '20.6%' }} />
                    <col style={{ width: '12.5%' }} />
                    <col style={{ width: '3.4%' }} />
                    <col style={{ width: '9.2%' }} />
                    <col style={{ width: '7.1%' }} />
                    <col style={{ width: '4.3%' }} />
                    <col style={{ width: '9.3%' }} />
                  </colgroup>
                  <thead className="bg-slate-100 text-slate-900 border-b border-slate-400">
                    <tr>
                      <th className="px-1 py-2 font-bold text-center border-r border-slate-300">
                        STT
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Kỳ gốc
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Ngày xuất HĐ
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Mã thanh toán
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 leading-tight">
                        Mã thuê bao
                      </th>
                      <th className="px-1.5 py-2 font-bold border-r border-slate-300">
                        Khách hàng
                      </th>
                      <th className="px-1.5 py-2 font-bold border-r border-slate-300">
                        Dịch vụ
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        SL
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-right leading-tight">
                        Đơn giá trước thuế
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        Ngày TT
                      </th>
                      <th className="px-1 py-2 font-bold border-r border-slate-300 text-center leading-tight">
                        % HH
                      </th>
                      <th className="px-1 py-2 font-bold text-right leading-tight">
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
                        <tr key={rec.id} className={i % 2 === 1 ? 'bg-slate-50/50' : ''}>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {i + 1}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 payslip-nowrap-num text-slate-600 font-medium">
                            Kỳ {formatPeriodLabel(m.invoiceMonth || m.contractMonth)}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 payslip-nowrap-num">
                            {formatDateVN(rec.invoiceDate || rec.contractDate)}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 break-words leading-snug">
                            {rec.paymentCode}
                          </td>
                          <td className="px-1 py-1.5 border-r border-slate-300 text-slate-700 break-words leading-snug">
                            {rec.subscriberCode}
                          </td>
                          <td className="px-1.5 py-1.5 border-r border-slate-300 font-semibold break-words leading-snug">
                            {rec.customerName}
                          </td>
                          <td className="px-1.5 py-1.5 border-r border-slate-300 break-words leading-snug">
                            {parseRecordServices(rec).join(', ')}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num font-semibold">
                            {formatQtyVN(m.serviceQty)}
                          </td>
                          <td className="px-1 py-1.5 text-right border-r border-slate-300 payslip-nowrap-num">
                            {formatVND(m.feePreTax)}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {formatDateVN(rec.paymentDate)}
                          </td>
                          <td className="px-1 py-1.5 text-center border-r border-slate-300 payslip-nowrap-num">
                            {m.commissionPct}%
                          </td>
                          <td className="px-1 py-1.5 text-right font-bold payslip-nowrap-num">
                            {formatVND(m.commissionAmount)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot className="bg-slate-100/80 font-bold border-t-2 border-slate-400">
                    <tr>
                      <td colSpan={8} className="px-2 py-2 text-right border-r border-slate-300">
                        Cộng mục II ({priorPaidInPeriod.length} HĐ):
                      </td>
                      <td className="px-1 py-2 text-right border-r border-slate-300 payslip-nowrap-num">
                        {formatVND(t2Fee)}
                      </td>
                      <td colSpan={2} className="px-1 py-2 border-r border-slate-300" />
                      <td className="px-1 py-2 text-right text-emerald-800 payslip-nowrap-num">
                        {formatVND(t2Comm)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Signature Block — Perfectly Level 2-Column Baseline */}
            <div
              id="payslipSignatureBlock"
              className="relative z-[5] grid grid-cols-2 gap-8 pt-3 text-center text-xs a4-avoid-break"
            >
              <div className="space-y-1 relative">
                <div className="no-print mb-1.5 flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onOpenProfileModal('personal')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    <span>Sửa người lập phiếu</span>
                  </button>
                  <button
                    type="button"
                    disabled={updatingSig}
                    onClick={() => setSigModalOpen(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold transition cursor-pointer disabled:opacity-60"
                  >
                    <Upload className="w-2.5 h-2.5" />
                    <span>
                      {targetProfile.preparerSignatureDataUrl ? 'Đổi chữ ký' : 'Add chữ ký'}
                    </span>
                  </button>
                  {targetProfile.preparerSignatureDataUrl && (
                    <button
                      type="button"
                      disabled={updatingSig}
                      onClick={async () => {
                        setUpdatingSig(true);
                        try {
                          await onSavePreparerSignature({
                            preparerSignatureSigned: !targetProfile.preparerSignatureSigned,
                          });
                        } finally {
                          setUpdatingSig(false);
                        }
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold transition cursor-pointer disabled:opacity-60 ${
                        targetProfile.preparerSignatureSigned
                          ? 'bg-emerald-50 hover:bg-amber-50 text-emerald-700 hover:text-amber-700 border-emerald-200 hover:border-amber-300'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-2xs'
                      }`}
                      title={
                        targetProfile.preparerSignatureSigned
                          ? 'Nhấn để bỏ chữ ký khỏi phiếu lương'
                          : 'Ký chữ ký đã lưu vào mục Người lập phiếu'
                      }
                    >
                      {targetProfile.preparerSignatureSigned ? (
                        <>
                          <Check className="w-2.5 h-2.5" />
                          <span>Đã ký · Bỏ ký</span>
                        </>
                      ) : (
                        <>
                          <PenTool className="w-2.5 h-2.5" />
                          <span>Ký vào phiếu</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
                <div className="font-bold uppercase text-slate-900">Người lập phiếu</div>
                <div className="text-[11px] font-semibold text-slate-600 min-h-[16px]">
                  {targetProfile.jobTitle || '\u00A0'}
                </div>
                <div className="text-[11px] italic text-slate-500">(Ký và ghi rõ họ tên)</div>
                <div className="h-16 flex items-center justify-center my-0.5">
                  {targetProfile.preparerSignatureDataUrl && targetProfile.preparerSignatureSigned ? (
                    <img
                      src={targetProfile.preparerSignatureDataUrl}
                      alt={`Chữ ký ${targetProfile.displayName || targetUsername}`}
                      className="max-h-14 max-w-[180px] object-contain select-none"
                    />
                  ) : targetProfile.preparerSignatureDataUrl ? (
                    <button
                      type="button"
                      disabled={updatingSig}
                      onClick={async () => {
                        setUpdatingSig(true);
                        try {
                          await onSavePreparerSignature({ preparerSignatureSigned: true });
                        } finally {
                          setUpdatingSig(false);
                        }
                      }}
                      className="no-print px-3 py-1.5 rounded-lg border border-dashed border-emerald-400 bg-emerald-50/70 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
                    >
                      <PenTool className="w-3 h-3" />
                      <span>Ký vào Người lập phiếu</span>
                    </button>
                  ) : null}
                </div>
                <div className="font-bold text-slate-950">
                  {targetProfile.displayName || targetUsername}
                </div>
              </div>

              <div className="space-y-1 relative">
                <div className="no-print mb-1.5 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => onOpenProfileModal('approver')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border border-slate-200 text-[10px] font-semibold transition cursor-pointer"
                  >
                    <Pencil className="w-2.5 h-2.5" />
                    <span>Sửa người ký duyệt</span>
                  </button>
                </div>
                <div className="font-bold uppercase text-slate-900">
                  {targetProfile.approverTitle || 'Xác nhận của Quản lý / Kế toán'}
                </div>
                <div className="text-[11px] font-semibold text-slate-600 min-h-[16px]">
                  {targetProfile.approverJobTitle || '\u00A0'}
                </div>
                <div className="text-[11px] italic text-slate-500">
                  (Ký, đóng dấu xác nhận đối soát)
                </div>
                <div className="h-16 my-0.5" />
                <div
                  className={
                    targetProfile.approverName
                      ? 'font-bold text-slate-950'
                      : 'font-semibold text-slate-400'
                  }
                >
                  {targetProfile.approverName || '....................................................'}
                </div>
              </div>
            </div>

            <div className="no-pdf relative z-[5] pt-2 border-t border-slate-200 flex items-center justify-between gap-2 text-[10px] text-slate-500">
              <span>© Bản quyền hệ thống: {COPYRIGHT_WATERMARK_CANONICAL}</span>
              <span>
                Kỳ đối soát: {formatPeriodLabel(selectedYm)} · @{targetUsername || 'kiendt.stg'}
              </span>
            </div>
          </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="no-print shrink-0 px-4 sm:px-6 py-3 pb-safe border-t border-slate-100 bg-white flex items-center justify-between gap-2">
          <span className="hidden sm:inline text-[11px] text-slate-500">
            Khi kỳ lương đã <strong>Chốt sổ</strong>, hệ thống sẽ khóa chỉnh sửa các hợp đồng thuộc kỳ đó để bảo toàn số liệu.
          </span>
          <span className="sm:hidden text-[11px] font-semibold text-slate-600 tabular-nums">
            Thực lãnh: <strong className="text-[#005aab]">{formatVND(netTotal)}</strong>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-10 sm:h-9 px-5 sm:px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>

      <SignaturePadModal
        open={sigModalOpen}
        targetDisplayName={targetProfile.displayName || targetUsername}
        currentSignatureDataUrl={targetProfile.preparerSignatureDataUrl}
        isCurrentlySigned={targetProfile.preparerSignatureSigned}
        onClose={() => setSigModalOpen(false)}
        onSaveSignature={async (dataUrl, signNow) => {
          await onSavePreparerSignature({
            preparerSignatureDataUrl: dataUrl,
            preparerSignatureSigned: signNow,
          });
        }}
        onDeleteSignature={async () => {
          await onSavePreparerSignature({
            preparerSignatureDataUrl: '',
            preparerSignatureSigned: false,
          });
        }}
      />
    </div>
  );
};
