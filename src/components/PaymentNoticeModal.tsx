import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Landmark,
  Loader2,
  MessageSquareShare,
  Printer,
  Share2,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ContractRecord, ToastType, UserProfile } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatQtyVN,
  formatVND,
  getTodayISODate,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import {
  buildVietQrPayload,
  sanitizeVietQrText,
  SHB_BANK_QR_CONFIG,
} from '../utils/vietqr';
import { VnptLogo } from './VnptLogo';

type NoticeDocKind = 'DEBIT_NOTE' | 'PAYMENT_REQUEST' | 'QUOTE';

const DOC_KIND_TITLES: Record<NoticeDocKind, string> = {
  DEBIT_NOTE: 'GIẤY BÁO PHÍ DỊCH VỤ',
  PAYMENT_REQUEST: 'ĐỀ NGHỊ THANH TOÁN',
  QUOTE: 'BẢNG BÁO GIÁ DỊCH VỤ',
};

interface PaymentNoticeModalProps {
  open: boolean;
  record: ContractRecord | null;
  targetUsername: string;
  targetProfile: UserProfile;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
    } catch {
      resolve(null);
    }
  });
}

export const PaymentNoticeModal: React.FC<PaymentNoticeModalProps> = ({
  open,
  record,
  targetUsername,
  targetProfile,
  onClose,
  showToast,
}) => {
  const [docKind, setDocKind] = useState<NoticeDocKind>('DEBIT_NOTE');
  const [recipientDept, setRecipientDept] = useState('Phòng Kế toán / Ban Giám đốc');
  const [dueDateISO, setDueDateISO] = useState('');
  const [customNote, setCustomNote] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingPng, setIsExportingPng] = useState(false);
  const [isCopyingImage, setIsCopyingImage] = useState(false);
  const [copiedZaloImage, setCopiedZaloImage] = useState(false);
  const [copiedZaloText, setCopiedZaloText] = useState(false);
  const [zaloPreviewDataUrl, setZaloPreviewDataUrl] = useState('');

  const metrics = useMemo(
    () => (record ? computeRecordMetrics(record, 'ALL') : null),
    [record]
  );

  const renewalInfo = useMemo(
    () => (record ? computeRenewalInfo(record) : null),
    [record]
  );

  const services = useMemo(
    () => (record ? parseRecordServices(record) : []),
    [record]
  );

  useEffect(() => {
    if (!open || !record) return;
    const base = record.invoiceDate || getTodayISODate();
    const parts = base.split('-').map(Number);
    let defaultDue = getTodayISODate();
    if (parts.length === 3 && !parts.some(Number.isNaN)) {
      const dt = new Date(parts[0], parts[1] - 1, parts[2] + 7);
      defaultDue = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate()
      ).padStart(2, '0')}`;
    }
    setDueDateISO(defaultDue);
    setDocKind(record.invoiceDate ? 'PAYMENT_REQUEST' : 'DEBIT_NOTE');
    setCustomNote(
      record.note ||
        'Quý khách vui lòng ghi đúng nội dung chuyển khoản hoặc quét mã VietQR để hệ thống tự động đối soát nhanh chóng.'
    );
    setZaloPreviewDataUrl('');
    setCopiedZaloImage(false);
    setCopiedZaloText(false);
  }, [open, record]);

  const transferNote = useMemo(() => {
    if (!record) return '';
    return sanitizeVietQrText(
      `${record.paymentCode || record.subscriberCode || 'VNPT'} ${
        record.invoiceNo ? `HD ${record.invoiceNo}` : ''
      }`,
      50
    );
  }, [record]);

  useEffect(() => {
    if (!open || !record || !metrics || metrics.isPaid) {
      setQrDataUrl('');
      return;
    }
    const payload = buildVietQrPayload({
      bankBin: SHB_BANK_QR_CONFIG.bankBin,
      accountNo: SHB_BANK_QR_CONFIG.accountNo,
      amount: Math.round(metrics.feeAfterTax),
      addInfo: transferNote,
    });
    let active = true;
    QRCode.toDataURL(payload, {
      width: 320,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, record, metrics, transferNote]);

  if (!open || !record || !metrics) return null;

  const totalPreTax = metrics.feePreTax + metrics.equipFeePreTax;
  const serviceVat = metrics.serviceAfterTax - metrics.feePreTax;
  const equipVat = metrics.equipAfterTax - metrics.equipFeePreTax;
  const totalVat = serviceVat + equipVat;
  const totalAfterTax = metrics.feeAfterTax;
  const todayParts = getTodayISODate().split('-');
  const unitHeader = normalizeUnitHeader(targetProfile.unitHeader);
  const creatorName = targetProfile.displayName || targetUsername || 'Chuyên viên VNPT';
  const safeCustomerSlug = (
    record.paymentCode ||
    record.subscriberCode ||
    record.taxId ||
    'KhachHang'
  ).replace(/[^a-zA-Z0-9_-]+/g, '_');

  const isBusy = isExportingPdf || isExportingPng || isCopyingImage;

  const captureNoticeCanvas = async (compactForImage = false) => {
    const area = document.getElementById('paymentNoticePrintArea');
    if (!area) return null;
    let stagingHost: HTMLDivElement | null = null;
    try {
      if (document.fonts?.ready) {
        await document.fonts.ready.catch(() => undefined);
      }

      const STAGING_WIDTH_PX = 794;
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

      const clonedArea = area.cloneNode(true) as HTMLElement;
      clonedArea.id = 'paymentNoticePrintAreaPdfStage';
      clonedArea.style.width = `${STAGING_WIDTH_PX}px`;
      clonedArea.style.minWidth = `${STAGING_WIDTH_PX}px`;
      clonedArea.style.maxWidth = 'none';
      clonedArea.style.minHeight = '0';
      clonedArea.style.margin = '0';
      clonedArea.style.border = compactForImage ? '1px solid #cbd5e1' : 'none';
      clonedArea.style.borderRadius = compactForImage ? '12px' : '0';
      clonedArea.style.padding = compactForImage ? '24px 26px 22px 26px' : '12px 18px 16px 18px';
      clonedArea.style.boxShadow = 'none';
      clonedArea.style.overflow = 'visible';
      clonedArea.style.background = '#ffffff';
      clonedArea.style.color = '#0f172a';
      clonedArea.classList.remove('shadow-sm', 'border', 'rounded-xl', 'min-h-[1020px]');

      clonedArea.querySelectorAll('.no-print').forEach((node) => node.remove());

      const headerEl = clonedArea.querySelector<HTMLElement>('[data-pdf-header]');
      if (headerEl) {
        headerEl.style.display = 'flex';
        headerEl.style.flexDirection = 'row';
        headerEl.style.alignItems = 'flex-start';
        headerEl.style.justifyContent = 'space-between';
      }
      const customerGrid = clonedArea.querySelector<HTMLElement>('[data-pdf-customer-grid]');
      if (customerGrid) {
        customerGrid.style.display = 'grid';
        customerGrid.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
      }
      const bankRow = clonedArea.querySelector<HTMLElement>('[data-pdf-bank-row]');
      if (bankRow) {
        bankRow.style.display = 'flex';
        bankRow.style.flexDirection = 'row';
        bankRow.style.alignItems = 'center';
        bankRow.style.justifyContent = 'space-between';
      }
      const sigGrid = clonedArea.querySelector<HTMLElement>('#paymentNoticeSignatureBlock');
      if (sigGrid) {
        sigGrid.style.display = 'grid';
        sigGrid.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
      }
      clonedArea.querySelectorAll<HTMLElement>('.overflow-x-auto').forEach((wrap) => {
        wrap.style.overflow = 'visible';
        wrap.style.maxWidth = 'none';
      });
      clonedArea.querySelectorAll<HTMLTableElement>('table').forEach((tbl) => {
        tbl.style.width = '100%';
        tbl.style.tableLayout = 'fixed';
      });

      stagingHost.appendChild(clonedArea);
      document.body.appendChild(stagingHost);

      const stageRect = clonedArea.getBoundingClientRect();
      const totalDomWidth = Math.max(STAGING_WIDTH_PX, Math.ceil(clonedArea.scrollWidth));
      const totalDomHeight = Math.max(Math.ceil(clonedArea.scrollHeight), Math.ceil(stageRect.height));

      const domBreakPoints = new Set<number>([0, totalDomHeight]);
      clonedArea
        .querySelectorAll<HTMLElement>('[data-pdf-block], tr, #paymentNoticeSignatureBlock')
        .forEach((el) => {
          const r = el.getBoundingClientRect();
          const relTop = Math.round(r.top - stageRect.top);
          const relBottom = Math.round(r.bottom - stageRect.top);
          if (relTop > 0 && relTop < totalDomHeight) domBreakPoints.add(relTop);
          if (relBottom > 0 && relBottom <= totalDomHeight) domBreakPoints.add(relBottom);
        });

      const { default: html2canvas } = await import('html2canvas-pro');
      const canvas = await html2canvas(clonedArea, {
        scale: 2,
        width: totalDomWidth,
        height: totalDomHeight,
        windowWidth: Math.max(960, totalDomWidth + 40),
        windowHeight: totalDomHeight + 120,
        scrollX: 0,
        scrollY: 0,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        onclone: (clonedDoc) => {
          clonedDoc.documentElement.classList.remove('dark-theme');
          clonedDoc.body.classList.remove('dark-theme');
        },
      });

      return { canvas, totalDomHeight, domBreakPoints };
    } finally {
      if (stagingHost && stagingHost.parentNode) {
        stagingHost.parentNode.removeChild(stagingHost);
      }
    }
  };

  const triggerPngDownload = (blob: Blob, fileName: string) => {
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
  };

  const handleExportZaloPng = async () => {
    if (isBusy) return;
    setIsExportingPng(true);
    try {
      const captured = await captureNoticeCanvas(true);
      if (!captured) {
        showToast('Không thể dựng ảnh Giấy báo phí. Vui lòng thử lại.', 'error');
        return;
      }
      const { canvas } = captured;
      const dataUrl = canvas.toDataURL('image/png', 1);
      const blob = await canvasToPngBlob(canvas);
      const fileName = `GiayBaoPhi_VietQR_${safeCustomerSlug}.png`;

      const isIos =
        /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
      const isMobile =
        isIos ||
        /Android|Mobile/i.test(navigator.userAgent) ||
        window.matchMedia?.('(pointer: coarse)').matches;

      if (blob && isMobile && typeof navigator.share === 'function') {
        try {
          const file = new File([blob], fileName, { type: 'image/png' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `${DOC_KIND_TITLES[docKind]} - ${record.customerName}`,
              text: `${record.customerName} · ${formatVND(totalAfterTax)} · CK: ${transferNote}`,
            });
            showToast('Đã mở hộp chia sẻ gửi ảnh Giấy báo phí qua Zalo!', 'success');
            return;
          }
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      if (isIos) {
        setZaloPreviewDataUrl(dataUrl);
        showToast('Chạm giữ vào ảnh Giấy báo phí để chọn "Lưu vào Ảnh" hoặc gửi Zalo.', 'info');
        return;
      }

      if (blob) {
        triggerPngDownload(blob, fileName);
        setZaloPreviewDataUrl(dataUrl);
        showToast(`Đã tải ảnh PNG siêu nét kèm VietQR (${fileName}) — sẵn sàng gửi Zalo!`, 'success');
      } else {
        setZaloPreviewDataUrl(dataUrl);
        showToast('Đã tạo ảnh xem trước Giấy báo phí.', 'info');
      }
    } catch {
      showToast('Không thể xuất ảnh Giấy báo phí. Vui lòng thử lại.', 'error');
    } finally {
      setIsExportingPng(false);
    }
  };

  const handleCopyZaloPng = async () => {
    if (isBusy) return;
    setIsCopyingImage(true);
    try {
      const captured = await captureNoticeCanvas(true);
      if (!captured) {
        showToast('Không thể dựng ảnh để copy.', 'error');
        return;
      }
      const { canvas } = captured;
      const dataUrl = canvas.toDataURL('image/png', 1);
      const blob = await canvasToPngBlob(canvas);
      const fileName = `GiayBaoPhi_VietQR_${safeCustomerSlug}.png`;

      if (
        blob &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          setCopiedZaloImage(true);
          window.setTimeout(() => setCopiedZaloImage(false), 2400);
          showToast('Đã copy ảnh Giấy báo phí + VietQR! Nhấn Ctrl+V để dán thẳng vào Zalo.', 'success');
          return;
        } catch {
          // Clipboard image write blocked by iframe or browser policy — fall back cleanly
        }
      }

      if (blob) {
        triggerPngDownload(blob, fileName);
      }
      setZaloPreviewDataUrl(dataUrl);
      showToast(
        'Trình duyệt giới hạn copy ảnh trực tiếp — đã tự tải file PNG kèm bản xem trước để gửi Zalo.',
        'info'
      );
    } catch {
      showToast('Không thể copy ảnh Giấy báo phí. Vui lòng thử xuất file PNG.', 'error');
    } finally {
      setIsCopyingImage(false);
    }
  };

  const handleCopyZaloMessage = async () => {
    const lines = [
      `Kính gửi Quý khách ${record.customerName}${record.taxId ? ` (MST: ${record.taxId})` : ''},`,
      `VNPT xin gửi ${DOC_KIND_TITLES[docKind].toLowerCase()}${
        record.invoiceNo ? ` (Hóa đơn số ${record.invoiceNo})` : ''
      }:`,
      `- Dịch vụ: ${services.length > 0 ? services.join(', ') : 'Dịch vụ VNPT'}${
        record.packageName ? ` (${record.packageName})` : ''
      }`,
      `- Mã thanh toán: ${record.paymentCode || record.subscriberCode || '-'}`,
      `- Tổng thanh toán: ${formatVND(totalAfterTax)}`,
      `- Ngân hàng: ${SHB_BANK_QR_CONFIG.bankCode} · STK: ${SHB_BANK_QR_CONFIG.accountNo}`,
      `- Chủ TK: ${SHB_BANK_QR_CONFIG.accountName}`,
      `- Nội dung CK: ${transferNote}`,
      dueDateISO && !metrics.isPaid ? `- Hạn thanh toán: ${formatDateVN(dueDateISO)}` : '',
      'Quý khách có thể quét mã VietQR trên ảnh Giấy báo phí đính kèm. Trân trọng cảm ơn!',
    ].filter(Boolean);
    const ok = await copyTextValue(lines.join('\n'));
    if (ok) {
      setCopiedZaloText(true);
      window.setTimeout(() => setCopiedZaloText(false), 2000);
      showToast('Đã sao chép nội dung tin nhắn gửi Zalo!', 'success');
    } else {
      showToast('Không thể sao chép tự động trên trình duyệt này.', 'warning');
    }
  };

  const exportNoticeToPdf = async (fromPrintFallback = false) => {
    if (isBusy) return;
    setIsExportingPdf(true);
    try {
      const captured = await captureNoticeCanvas(false);
      if (!captured) return;
      const { canvas, totalDomHeight, domBreakPoints } = captured;

      const { jsPDF } = await import('jspdf');
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth(); // 210mm
      const pageHeight = pdf.internal.pageSize.getHeight(); // 297mm
      const marginX = 10;
      const marginY = 10;
      const maxContentWidth = pageWidth - marginX * 2; // 190mm
      const maxContentHeight = pageHeight - marginY * 2; // 277mm

      const naturalHeightMm = (canvas.height / canvas.width) * maxContentWidth;
      let exportedPages = 1;

      if (naturalHeightMm <= maxContentHeight * 1.18) {
        const scale =
          naturalHeightMm > maxContentHeight ? maxContentHeight / naturalHeightMm : 1;
        const drawWidthMm = maxContentWidth * scale;
        const drawHeightMm = naturalHeightMm * scale;
        const drawX = marginX + (maxContentWidth - drawWidthMm) / 2;
        const imgData = canvas.toDataURL('image/png');
        pdf.addImage(imgData, 'PNG', drawX, marginY, drawWidthMm, drawHeightMm);
      } else {
        const pxPerMm = canvas.width / maxContentWidth;
        const maxSliceHeightPx = Math.floor(maxContentHeight * pxPerMm);
        const domToCanvasScale = canvas.height / Math.max(1, totalDomHeight);
        const sortedBreakPx = Array.from(domBreakPoints)
          .map((y) => Math.round(y * domToCanvasScale))
          .filter((y) => y >= 0 && y <= canvas.height)
          .sort((a, b) => a - b);

        let offsetY = 0;
        let pageIndex = 0;
        const minSlicePx = Math.floor(maxSliceHeightPx * 0.45);

        while (offsetY < canvas.height) {
          const hardEndY = Math.min(canvas.height, offsetY + maxSliceHeightPx);
          let chosenEndY = hardEndY;
          if (hardEndY < canvas.height) {
            for (let i = sortedBreakPx.length - 1; i >= 0; i -= 1) {
              const bp = sortedBreakPx[i];
              if (bp <= hardEndY && bp >= offsetY + minSlicePx) {
                chosenEndY = bp;
                break;
              }
            }
          }
          const sliceHeightPx = Math.max(1, chosenEndY - offsetY);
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
          }

          const imgData = sliceCanvas.toDataURL('image/png');
          const sliceHeightMm = sliceHeightPx / pxPerMm;
          if (pageIndex > 0) pdf.addPage('a4', 'portrait');
          pdf.addImage(imgData, 'PNG', marginX, marginY, maxContentWidth, sliceHeightMm);

          offsetY = chosenEndY;
          pageIndex += 1;
        }
        exportedPages = Math.max(1, pageIndex);
      }

      const fileName = `GiayBaoPhi_VNPT_${safeCustomerSlug}.pdf`;
      pdf.save(fileName);
      showToast(
        fromPrintFallback
          ? `Khung xem trước đang chặn lệnh In — đã tự động tải file ${fileName} (A4 dọc, ${exportedPages} trang).`
          : `Đã tải file PDF khổ A4 dọc (${exportedPages} trang): ${fileName}`,
        'success'
      );
    } catch {
      showToast('Không thể tạo file PDF Giấy báo phí. Vui lòng thử lại.', 'error');
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handlePrintNotice = () => {
    let printDialogOpened = false;
    document.body.setAttribute('data-print-doc', 'payment-notice');

    const existingPageStyle = document.getElementById('dynamic-a4-print-page');
    if (existingPageStyle) existingPageStyle.remove();
    const pageStyle = document.createElement('style');
    pageStyle.id = 'dynamic-a4-print-page';
    pageStyle.textContent = '@page { size: A4 portrait; margin: 10mm 11mm; }';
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
      // blocked in iframe
    }
    window.setTimeout(() => {
      window.removeEventListener('beforeprint', markOpened);
      if (!printDialogOpened) {
        cleanup();
        void exportNoticeToPdf(true);
      }
    }, 280);
  };

  return (
    <div
      id="paymentNoticeModal"
      className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[95] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        id="paymentNoticeModalDialog"
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl max-w-[920px] w-full p-4 sm:p-6 border border-slate-200 my-auto space-y-4"
      >
        {/* Top Controls (no-print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#005aab] border border-blue-200 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Giấy Báo Phí &amp; Đề Nghị Thanh Toán
              </h3>
              <p className="text-[11px] text-slate-500">
                Chuẩn A4 dọc · Xuất ảnh PNG sắc nét kèm VietQR gửi thẳng Zalo
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleCopyZaloPng()}
              title="Copy ảnh Giấy báo phí kèm VietQR vào bộ nhớ tạm để dán Ctrl+V vào Zalo"
              className="h-8 px-2.5 sm:px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isCopyingImage ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : copiedZaloImage ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>
                {isCopyingImage
                  ? 'Đang tạo ảnh...'
                  : copiedZaloImage
                    ? 'Đã copy ảnh!'
                    : 'Copy ảnh Zalo'}
              </span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleExportZaloPng()}
              title="Tải hoặc chia sẻ ảnh PNG sắc nét kèm VietQR gửi Zalo"
              className="h-8 px-2.5 sm:px-3 rounded-md bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isExportingPng ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <ImageIcon className="w-3.5 h-3.5" />
              )}
              <span>{isExportingPng ? 'Đang xuất...' : 'Xuất ảnh PNG'}</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void exportNoticeToPdf(false)}
              className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005aab]" />
              ) : (
                <Download className="w-3.5 h-3.5 text-[#005aab]" />
              )}
              <span>{isExportingPdf ? 'Đang tạo PDF...' : 'PDF A4'}</span>
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={handlePrintNotice}
              className="h-8 px-2.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>In A4</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Ready-to-Send Zalo PNG Preview Drawer (optional / iOS long-press fallback) */}
        {zaloPreviewDataUrl && (
          <div className="no-print rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <img
                src={zaloPreviewDataUrl}
                alt="Ảnh Giấy báo phí kèm VietQR gửi Zalo"
                style={{ WebkitTouchCallout: 'default', userSelect: 'auto' }}
                className="w-16 h-20 object-cover object-top rounded-md border border-slate-300 bg-white shrink-0"
              />
              <div className="min-w-0 text-xs">
                <div className="font-bold text-emerald-900">
                  Ảnh Giấy báo phí kèm VietQR đã sẵn sàng gửi Zalo
                </div>
                <p className="text-[11px] text-emerald-800 mt-0.5 leading-snug">
                  Trên điện thoại, chạm giữ trực tiếp vào ảnh bên trái để lưu về máy hoặc nhấn chia sẻ gửi thẳng cho kế toán khách hàng.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleExportZaloPng()}
                  className="h-8 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Chia sẻ Zalo</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setZaloPreviewDataUrl('')}
                className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 text-[11px] font-semibold cursor-pointer"
              >
                Ẩn xem trước
              </button>
            </div>
          </div>
        )}

        {/* Customization Bar (no-print) */}
        <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
          <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200/80">
            <span className="text-[11px] font-semibold text-slate-600">
              Tùy chỉnh nội dung hiển thị trên giấy báo phí
            </span>
            <button
              type="button"
              onClick={() => void handleCopyZaloMessage()}
              className="h-7 px-2.5 rounded-md bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedZaloText ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <MessageSquareShare className="w-3.5 h-3.5" />
              )}
              <span>{copiedZaloText ? 'Đã chép tin nhắn!' : 'Chép tin nhắn kèm Zalo'}</span>
            </button>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Loại chứng từ
            </label>
            <select
              value={docKind}
              onChange={(e) => setDocKind(e.target.value as NoticeDocKind)}
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-800"
            >
              <option value="DEBIT_NOTE">Giấy báo phí dịch vụ</option>
              <option value="PAYMENT_REQUEST">Đề nghị thanh toán</option>
              <option value="QUOTE">Bảng báo giá dịch vụ</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Bộ phận tiếp nhận
            </label>
            <input
              type="text"
              value={recipientDept}
              onChange={(e) => setRecipientDept(e.target.value)}
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Hạn thanh toán
            </label>
            <input
              type="date"
              value={dueDateISO}
              onChange={(e) => setDueDateISO(e.target.value)}
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
            />
          </div>

          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Ghi chú hiển thị trên giấy báo
            </label>
            <input
              type="text"
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
            />
          </div>
        </div>

        {/* A4 PORTRAIT PREVIEW TRAY */}
        <div className="a4-preview-stage rounded-xl p-3 sm:p-5 overflow-x-auto">
          <div className="no-print flex items-center justify-between gap-2 max-w-[794px] mx-auto mb-2.5 text-[11px] text-slate-600">
            <span className="font-semibold">
              Bản xem trước chuẩn khổ giấy A4 dọc (210 × 297 mm)
            </span>
            <span className="hidden sm:inline text-slate-500">
              Căn tỷ lệ vừa vặn trọn vẹn trên 1 trang A4
            </span>
          </div>

          {/* PRINTABLE A4 PORTRAIT SHEET */}
          <div
            id="paymentNoticePrintArea"
            className="w-full min-w-[680px] max-w-[794px] min-h-[1020px] print:min-h-0 mx-auto bg-white text-slate-900 border border-slate-300 shadow-sm p-7 sm:p-10 flex flex-col justify-between text-xs leading-relaxed font-sans tabular-nums"
          >
            <div className="space-y-5">
              {/* Corporate Header */}
              <div
                data-pdf-block="header"
                data-pdf-header
                className="flex flex-row items-start justify-between gap-4 pb-3.5 border-b-2 border-[#005aab]"
              >
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <div className="w-12 h-10 shrink-0 flex items-center justify-center rounded-md border border-blue-200 bg-white p-1">
                    <VnptLogo />
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold text-[#005aab] uppercase tracking-tight leading-snug">
                      {unitHeader}
                    </div>
                    <div className="text-[10.5px] text-slate-600 leading-snug mt-0.5">
                      {targetProfile.workplace || 'Trung tâm Kinh doanh & Chăm sóc Khách hàng'}
                    </div>
                    {targetProfile.phoneNumber && (
                      <div className="text-[10.5px] text-slate-600 tabular-nums mt-0.5">
                        Hotline hỗ trợ:{' '}
                        <strong className="text-slate-900">{targetProfile.phoneNumber}</strong>
                      </div>
                    )}
                  </div>
                </div>

                <div className="text-center shrink-0">
                  <div className="text-[11px] font-bold text-slate-950 uppercase tracking-tight">
                    CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
                  </div>
                  <div className="text-[10.5px] font-semibold text-slate-800 mt-0.5">
                    Độc lập - Tự do - Hạnh phúc
                  </div>
                  <div className="w-28 h-[1px] bg-slate-800 mx-auto mt-1" />
                  <div className="text-[10.5px] italic text-slate-600 mt-2 tabular-nums">
                    Ngày {todayParts[2]} tháng {todayParts[1]} năm {todayParts[0]}
                  </div>
                </div>
              </div>

              {/* Document Title */}
              <div data-pdf-block="title" className="text-center space-y-1 pt-1">
                <h1 className="text-[19px] font-extrabold tracking-tight text-slate-950 uppercase">
                  {DOC_KIND_TITLES[docKind]}
                </h1>
                <p className="text-[11px] text-slate-600 tabular-nums">
                  Số tham chiếu:{' '}
                  <strong className="font-mono text-slate-900">
                    {record.invoiceNo
                      ? `HĐ ${record.invoiceNo}`
                      : record.paymentCode || record.subscriberCode || 'VNPT-BP'}
                  </strong>
                  {record.invoiceDate && ` · Ngày xuất HĐ: ${formatDateVN(record.invoiceDate)}`}
                  {record.contractNumber && ` · Số HĐ: ${record.contractNumber}`}
                </p>
              </div>

              {/* Customer Metadata Grid */}
              <div
                data-pdf-block="customer"
                data-pdf-customer-grid
                className="bg-slate-50/80 border border-slate-300 rounded-md p-3.5 grid grid-cols-2 gap-x-6 gap-y-1.5 tabular-nums text-[11.5px]"
              >
                <div className="col-span-2 pb-1 border-b border-slate-200">
                  <span className="text-slate-600">Kính gửi: </span>
                  <strong className="text-slate-950 uppercase">
                    {record.customerName || 'Quý Khách hàng'}
                  </strong>
                  {recipientDept ? (
                    <span className="text-slate-700"> ({recipientDept})</span>
                  ) : null}
                </div>
                <div>
                  <span className="text-slate-600">Mã số thuế / CCCD: </span>
                  <strong className="font-mono text-slate-900">{record.taxId || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-600">Mã thuê bao: </span>
                  <strong className="font-mono text-slate-900">
                    {record.subscriberCode || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600">Mã thanh toán: </span>
                  <strong className="font-mono text-[#005aab]">
                    {record.paymentCode || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600">Ngày lập hợp đồng: </span>
                  <strong className="text-slate-900">
                    {formatDateVN(record.contractDate) || '—'}
                  </strong>
                </div>
                {renewalInfo?.hasCycle && (
                  <div className="col-span-2 pt-0.5">
                    <span className="text-slate-600">Chu kỳ sử dụng: </span>
                    <strong className="text-slate-900">
                      {record.cycleMonths} tháng (Hiệu lực đến ngày {renewalInfo.expiryVN})
                    </strong>
                  </div>
                )}
              </div>

              {/* Billing Line-Items Table */}
              <div data-pdf-block="table" className="space-y-2">
                <div className="overflow-x-auto border border-slate-400 rounded-sm">
                  <table className="w-full table-fixed border-collapse text-[11px] tabular-nums">
                    <colgroup>
                      <col style={{ width: '6%' }} />
                      <col style={{ width: '38%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '14%' }} />
                      <col style={{ width: '13%' }} />
                      <col style={{ width: '15%' }} />
                    </colgroup>
                    <thead>
                      <tr className="bg-slate-100 text-slate-950 font-bold border-b border-slate-400">
                        <th className="border-r border-slate-300 px-1.5 py-2 text-center">STT</th>
                        <th className="border-r border-slate-300 px-2.5 py-2 text-left">
                          Nội dung dịch vụ / Thiết bị
                        </th>
                        <th className="border-r border-slate-300 px-1.5 py-2 text-center">
                          Chu kỳ / SL
                        </th>
                        <th className="border-r border-slate-300 px-2 py-2 text-right">
                          Trước thuế
                        </th>
                        <th className="border-r border-slate-300 px-2 py-2 text-right">
                          VAT ({metrics.taxRatePct}%)
                        </th>
                        <th className="px-2 py-2 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      <tr>
                        <td className="border-r border-slate-300 px-1.5 py-2.5 text-center">1</td>
                        <td className="border-r border-slate-300 px-2.5 py-2.5">
                          <div className="font-semibold text-slate-950">
                            {services.length > 0
                              ? services.join(', ')
                              : 'Dịch vụ Viễn thông - CNTT VNPT'}
                          </div>
                          {record.packageName && (
                            <div className="text-[10px] text-slate-600 mt-0.5">
                              Gói cước: {record.packageName}
                            </div>
                          )}
                          {metrics.serviceQty > 1 && (
                            <div className="text-[10px] text-slate-600 tabular-nums mt-0.5">
                              Đơn giá: {formatVND(metrics.unitFeePreTax)} ×{' '}
                              {formatQtyVN(metrics.serviceQty)}
                            </div>
                          )}
                        </td>
                        <td className="border-r border-slate-300 px-1.5 py-2.5 text-center">
                          {metrics.serviceQty > 1 ? `${formatQtyVN(metrics.serviceQty)} × ` : ''}
                          {Number(record.cycleMonths) > 0
                            ? `${record.cycleMonths} tháng`
                            : '1 gói'}
                        </td>
                        <td className="border-r border-slate-300 px-2 py-2.5 text-right whitespace-nowrap">
                          {formatVND(metrics.feePreTax)}
                        </td>
                        <td className="border-r border-slate-300 px-2 py-2.5 text-right whitespace-nowrap">
                          {formatVND(serviceVat)}
                        </td>
                        <td className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">
                          {formatVND(metrics.serviceAfterTax)}
                        </td>
                      </tr>

                      {(metrics.equipFeePreTax > 0 || metrics.equipQty > 0) && (
                        <tr className="bg-slate-50/50">
                          <td className="border-r border-slate-300 px-1.5 py-2.5 text-center">2</td>
                          <td className="border-r border-slate-300 px-2.5 py-2.5">
                            <div className="font-semibold text-slate-950">
                              Thiết bị đầu cuối / USB Token / Phần cứng đi kèm
                            </div>
                          </td>
                          <td className="border-r border-slate-300 px-1.5 py-2.5 text-center">
                            {metrics.equipQty > 0 ? `${metrics.equipQty} cái` : '1 bộ'}
                          </td>
                          <td className="border-r border-slate-300 px-2 py-2.5 text-right whitespace-nowrap">
                            {formatVND(metrics.equipFeePreTax)}
                          </td>
                          <td className="border-r border-slate-300 px-2 py-2.5 text-right whitespace-nowrap">
                            {formatVND(equipVat)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-semibold whitespace-nowrap">
                            {formatVND(metrics.equipAfterTax)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                    <tfoot>
                      <tr className="bg-slate-100/80 font-bold text-slate-950 border-t-2 border-slate-400">
                        <td
                          colSpan={3}
                          className="border-r border-slate-300 px-2.5 py-2.5 text-right uppercase text-[10.5px]"
                        >
                          Tổng cộng thanh toán:
                        </td>
                        <td className="border-r border-slate-300 px-2 py-2.5 text-right whitespace-nowrap">
                          {formatVND(totalPreTax)}
                        </td>
                        <td className="border-r border-slate-300 px-2 py-2.5 text-right whitespace-nowrap">
                          {formatVND(totalVat)}
                        </td>
                        <td className="px-2 py-2.5 text-right text-[#005aab] text-xs font-extrabold whitespace-nowrap">
                          {formatVND(totalAfterTax)}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>

                {/* Amount in Words */}
                <div className="px-3.5 py-2 rounded-md bg-amber-50/80 border border-amber-200 text-[11.5px]">
                  <span className="font-semibold text-slate-700">Số tiền viết bằng chữ: </span>
                  <strong className="italic text-slate-950">
                    {numberToVietnameseCurrencyWords(totalAfterTax)}
                  </strong>
                </div>
              </div>

              {/* Bank Transfer & VietQR Section */}
              <div
                data-pdf-block="payment"
                data-pdf-bank-row
                className="border border-slate-300 rounded-md p-4 bg-slate-50/70 flex flex-row items-center justify-between gap-5 a4-avoid-break"
              >
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="font-bold text-slate-950 inline-flex items-center gap-1.5 text-xs uppercase tracking-tight">
                    <Landmark className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span>Thông tin chuyển khoản thanh toán</span>
                  </div>
                  <div className="text-[11px] text-slate-700 space-y-1 tabular-nums">
                    <div>
                      Ngân hàng: <strong className="text-slate-950">{SHB_BANK_QR_CONFIG.bankName}</strong>
                    </div>
                    <div>
                      Số tài khoản:{' '}
                      <strong className="font-mono text-[#005aab] text-xs">
                        {SHB_BANK_QR_CONFIG.accountNo}
                      </strong>
                    </div>
                    <div>
                      Đơn vị thụ hưởng:{' '}
                      <strong className="text-slate-950">{SHB_BANK_QR_CONFIG.accountName}</strong>
                    </div>
                    <div>
                      Nội dung CK:{' '}
                      <strong className="font-mono text-slate-950">{transferNote}</strong>
                    </div>
                    {dueDateISO && !metrics.isPaid && (
                      <div>
                        Đề nghị thanh toán trước ngày:{' '}
                        <strong className="text-slate-950">{formatDateVN(dueDateISO)}</strong>
                      </div>
                    )}
                  </div>
                  {customNote && (
                    <p className="text-[10.5px] text-slate-600 italic pt-1 border-t border-slate-200">
                      {customNote}
                    </p>
                  )}
                </div>

                {metrics.isPaid ? (
                  <div className="shrink-0 px-4 py-3 rounded-md border-2 border-emerald-600 bg-emerald-50 text-emerald-700 text-center">
                    <CheckCircle2 className="w-6 h-6 mx-auto mb-1" />
                    <div className="text-xs font-extrabold uppercase">ĐÃ THANH TOÁN</div>
                    <div className="text-[10px] tabular-nums mt-0.5">
                      Ngày {formatDateVN(record.paymentDate)}
                    </div>
                  </div>
                ) : (
                  qrDataUrl && (
                    <div className="shrink-0 bg-white border border-slate-300 rounded-md p-2 text-center">
                      <img
                        src={qrDataUrl}
                        alt={`Mã VietQR ${transferNote}`}
                        className="w-28 h-28 object-contain mx-auto"
                      />
                      <div className="text-[9.5px] font-bold text-[#005aab] mt-1">
                        Quét VietQR 24/7
                      </div>
                    </div>
                  )
                )}
              </div>

              {/* Signature Block */}
              <div
                id="paymentNoticeSignatureBlock"
                data-pdf-block="signature"
                className="grid grid-cols-2 gap-8 pt-4 text-center text-[11px] a4-avoid-break"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-950 uppercase">ĐẠI DIỆN KHÁCH HÀNG</div>
                  <div className="text-[10px] text-slate-500 italic">
                    (Ký, ghi rõ họ tên nếu cần xác nhận)
                  </div>
                  <div className="h-16" />
                  <div className="text-slate-400 text-[10.5px]">
                    ......................................................
                  </div>
                </div>

                <div className="space-y-0.5">
                  <div className="font-bold text-slate-950 uppercase">NGƯỜI LẬP GIẤY BÁO</div>
                  <div className="text-[10px] text-slate-600">
                    {targetProfile.jobTitle || 'Chuyên viên Kinh doanh VNPT'}
                  </div>
                  <div className="h-16 flex items-center justify-center">
                    {targetProfile.preparerSignatureDataUrl &&
                    targetProfile.preparerSignatureSigned ? (
                      <img
                        src={targetProfile.preparerSignatureDataUrl}
                        alt={`Chữ ký ${creatorName}`}
                        className="max-h-14 max-w-[170px] object-contain select-none"
                      />
                    ) : null}
                  </div>
                  <div className="font-bold text-slate-950">{creatorName}</div>
                  {targetProfile.employeeCode && (
                    <div className="text-[10px] text-slate-500 font-mono">
                      Mã NV: {targetProfile.employeeCode}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Quiet Institutional Footer */}
            <div
              data-pdf-block="footer"
              className="mt-6 pt-2.5 border-t border-slate-200 flex items-center justify-between gap-2 text-[10px] text-slate-500"
            >
              <span>{unitHeader}</span>
              <span>Cảm ơn Quý khách đã tin tưởng sử dụng dịch vụ VNPT</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
