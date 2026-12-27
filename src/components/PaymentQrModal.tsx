import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Landmark,
  Maximize2,
  MessageSquareShare,
  Minimize2,
  QrCode,
  Share2,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { ContractRecord, ToastType } from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  formatVND,
  parseRecordServices,
} from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import {
  buildVietQrPayload,
  sanitizeVietQrText,
  SHB_BANK_QR_CONFIG,
} from '../utils/vietqr';

interface PaymentQrModalProps {
  open: boolean;
  record: ContractRecord | null;
  unitHeader?: string;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

function dataUrlToPngBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const bin = atob(parts[1]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Blob([bytes], { type: 'image/png' });
  } catch {
    return null;
  }
}

export const PaymentQrModal: React.FC<PaymentQrModalProps> = ({
  open,
  record,
  unitHeader,
  onClose,
  showToast,
}) => {
  const [amountInput, setAmountInput] = useState('');
  const [noteInput, setNoteInput] = useState('');
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [cardDataUrl, setCardDataUrl] = useState('');
  const [cardBlob, setCardBlob] = useState<Blob | null>(null);
  const [showManualSaveView, setShowManualSaveView] = useState(false);
  const [kioskMode, setKioskMode] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [copiedField, setCopiedField] = useState<'acc' | 'note' | 'zalo' | null>(null);

  const metrics = useMemo(
    () => (record ? computeRecordMetrics(record, 'ALL') : null),
    [record]
  );

  useEffect(() => {
    if (!open || !record || !metrics) return;
    setAmountInput(String(Math.round(metrics.feeAfterTax)));
    const defaultNote = sanitizeVietQrText(
      `${record.paymentCode} HD ${record.invoiceNo || ''}`,
      50
    );
    setNoteInput(defaultNote);
    setCopiedField(null);
    setShowManualSaveView(false);
    setKioskMode(false);
  }, [open, record, metrics]);

  // M3: Keep phone screen awake while showing Customer QR Kiosk Mode
  useEffect(() => {
    if (!open || !kioskMode) {
      setWakeLockActive(false);
      return;
    }

    let released = false;
    let sentinel: { release?: () => Promise<void> } | null = null;

    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release?: () => Promise<void> }> };
    };

    if (nav.wakeLock && typeof nav.wakeLock.request === 'function') {
      nav.wakeLock
        .request('screen')
        .then((s) => {
          if (released) {
            void s?.release?.();
          } else {
            sentinel = s;
            setWakeLockActive(true);
          }
        })
        .catch(() => {
          setWakeLockActive(false);
        });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setKioskMode(false);
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      released = true;
      window.removeEventListener('keydown', onKeyDown);
      if (sentinel && typeof sentinel.release === 'function') {
        void sentinel.release().catch(() => {});
      }
      setWakeLockActive(false);
    };
  }, [open, kioskMode]);

  const numericAmount = useMemo(() => {
    const val = Math.round(Number(amountInput) || 0);
    return val > 0 ? val : 0;
  }, [amountInput]);

  const isPaidRecord = Boolean(record?.paymentDate && record.paymentDate.trim());

  const qrPayload = useMemo(() => {
    if (!open || !record || isPaidRecord) return '';
    return buildVietQrPayload({
      bankBin: SHB_BANK_QR_CONFIG.bankBin,
      accountNo: SHB_BANK_QR_CONFIG.accountNo,
      amount: numericAmount,
      addInfo: noteInput,
    });
  }, [open, record, isPaidRecord, numericAmount, noteInput]);

  useEffect(() => {
    if (!open || !qrPayload || isPaidRecord) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(qrPayload, {
      width: 440,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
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
  }, [open, qrPayload, isPaidRecord]);

  // Pre-render the complete branded VietQR PNG card & Blob so mobile clicks never lose user activation
  useEffect(() => {
    if (!open || !qrDataUrl || !record || isPaidRecord) {
      setCardDataUrl('');
      setCardBlob(null);
      return;
    }

    let active = true;
    const img = new Image();
    img.onload = () => {
      if (!active) return;
      const canvas = document.createElement('canvas');
      const w = 680;
      const h = 880;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Crisp white card background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);

      // Top SHB / VNPT bar
      const grad = ctx.createLinearGradient(0, 0, w, 130);
      grad.addColorStop(0, '#0f3b8f');
      grad.addColorStop(1, '#ea580c');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, 128);

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('VIETQR THANH TOÁN DỊCH VỤ VNPT', w / 2, 56);
      ctx.font = '600 19px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fillText(
        `Mã TT: ${record.paymentCode}  •  Số HĐ: ${record.invoiceNo || '-'}`,
        w / 2,
        94
      );

      // QR Code
      const qrSize = 400;
      const qrX = (w - qrSize) / 2;
      const qrY = 158;
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 2;
      ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);
      ctx.drawImage(img, qrX, qrY, qrSize, qrSize);

      // Bank & Payment Info
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 26px sans-serif';
      ctx.fillText(SHB_BANK_QR_CONFIG.accountName, w / 2, 620);

      ctx.fillStyle = '#1d4ed8';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(
        `${SHB_BANK_QR_CONFIG.bankCode}  •  STK: ${SHB_BANK_QR_CONFIG.accountNo}`,
        w / 2,
        658
      );

      if (numericAmount > 0) {
        ctx.fillStyle = '#047857';
        ctx.font = 'bold 34px sans-serif';
        ctx.fillText(formatVND(numericAmount), w / 2, 712);
      }

      ctx.fillStyle = '#475569';
      ctx.font = '500 18px sans-serif';
      const custLine = `KH: ${record.customerName}`;
      ctx.fillText(
        custLine.length > 52 ? `${custLine.slice(0, 50)}...` : custLine,
        w / 2,
        760
      );
      ctx.fillText(`Nội dung CK: ${noteInput || '-'}`, w / 2, 792);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '500 15px sans-serif';
      ctx.fillText('Quét bằng ứng dụng ngân hàng hoặc ví điện tử hỗ trợ VietQR 24/7', w / 2, 842);

      const url = canvas.toDataURL('image/png');
      setCardDataUrl(url);
      canvas.toBlob((blob) => {
        if (active) {
          setCardBlob(blob || dataUrlToPngBlob(url));
        }
      }, 'image/png');
    };
    img.src = qrDataUrl;

    return () => {
      active = false;
    };
  }, [open, qrDataUrl, record, isPaidRecord, numericAmount, noteInput]);

  if (!open || !record || !metrics || isPaidRecord) return null;

  const copyText = async (text: string, field: 'acc' | 'note' | 'zalo', successMsg: string) => {
    const ok = await copyTextValue(text);
    if (ok) {
      setCopiedField(field);
      showToast(successMsg, 'success');
      setTimeout(() => {
        setCopiedField((prev) => (prev === field ? null : prev));
      }, 1800);
    } else {
      showToast('Không thể sao chép tự động trên trình duyệt này.', 'warning');
    }
  };

  const getPngFileName = () => {
    const safeFile = sanitizeVietQrText(
      record.paymentCode || record.invoiceNo || 'VNPT',
      32
    ).replace(/[\s/]+/g, '_');
    return `VietQR_${safeFile}.png`;
  };

  const getReadyPngBlob = (): Blob | null => {
    if (cardBlob) return cardBlob;
    if (cardDataUrl) return dataUrlToPngBlob(cardDataUrl);
    if (qrDataUrl) return dataUrlToPngBlob(qrDataUrl);
    return null;
  };

  const triggerBlobDownload = (blob: Blob, fileName: string): boolean => {
    try {
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      link.rel = 'noopener noreferrer';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      return true;
    } catch {
      return false;
    }
  };

  const isIosDevice =
    /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isMobileDevice =
    isIosDevice ||
    /Android|Mobile/i.test(navigator.userAgent) ||
    (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches);

  const handleShareOrSaveMobile = async () => {
    const blob = getReadyPngBlob();
    if (!blob) {
      showToast('Ảnh QR đang được tạo, vui lòng thử lại sau 1 giây.', 'info');
      return;
    }
    const fileName = getPngFileName();

    if (typeof navigator.share === 'function') {
      try {
        const file = new File([blob], fileName, { type: 'image/png' });
        if (!navigator.canShare || navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `Mã QR thanh toán ${record.paymentCode}`,
            text: `VietQR ${record.customerName} - ${formatVND(numericAmount)}`,
          });
          showToast('Đã mở menu Lưu ảnh / Chia sẻ!', 'success');
          return;
        }
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }

    // Fallback: Open press-and-hold image preview if Web Share isn't permitted
    setShowManualSaveView(true);
    showToast('Chạm giữ vào ảnh QR rồi chọn "Lưu vào Ảnh" để lưu về máy.', 'info');
  };

  const handleDownloadQrCard = async () => {
    const blob = getReadyPngBlob();
    if (!blob) {
      showToast('Ảnh QR đang được tạo, vui lòng thử lại sau 1 giây.', 'info');
      return;
    }
    const fileName = getPngFileName();

    // On iOS Safari/PWA, <a download> does not save directly to Photos: use Share Sheet or long-press card preview
    if (isIosDevice) {
      await handleShareOrSaveMobile();
      return;
    }

    // Desktop & Android Chrome: synchronous Blob download (never delayed inside img.onload)
    const ok = triggerBlobDownload(blob, fileName);
    if (ok) {
      showToast('Đã tải ảnh thẻ QR thanh toán về máy!', 'success');
      return;
    }

    if (isMobileDevice) {
      await handleShareOrSaveMobile();
    } else {
      setShowManualSaveView(true);
    }
  };

  const zaloMessage = [
    `Kính gửi Quý khách ${record.customerName}${record.taxId ? ` (MST: ${record.taxId})` : ''},`,
    `VNPT xin gửi thông tin thanh toán hóa đơn số ${record.invoiceNo}${
      record.invoiceDate ? ` (ngày ${formatDateVN(record.invoiceDate)})` : ''
    }:`,
    `- Mã thanh toán: ${record.paymentCode}`,
    `- Số tiền cần thanh toán: ${formatVND(numericAmount)}`,
    `- Ngân hàng: ${SHB_BANK_QR_CONFIG.bankCode} (${SHB_BANK_QR_CONFIG.bankName})`,
    `- Số tài khoản: ${SHB_BANK_QR_CONFIG.accountNo}`,
    `- Chủ tài khoản: ${SHB_BANK_QR_CONFIG.accountName}`,
    `- Nội dung CK: ${noteInput}`,
    `Trân trọng cảm ơn Quý khách!`,
  ].join('\n');

  const preTaxTotal = metrics.feePreTax + metrics.equipFeePreTax;
  const serviceSummary = parseRecordServices(record).join(' · ');

  // M3: Fullscreen Private Customer QR Kiosk Mode (hides all internal staff data, ultra-bright pure white)
  if (kioskMode) {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Màn hình đưa khách quét mã VietQR"
        className="fixed inset-0 z-[150] qr-kiosk-surface flex flex-col justify-between overflow-y-auto"
      >
        {/* Branded VNPT Customer-Facing Header */}
        <div className="shrink-0 bg-gradient-to-r from-[#004b93] via-[#005aab] to-[#0284c7] text-white px-4 py-3 flex items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-extrabold tracking-tight truncate">
                {unitHeader?.trim() || 'VNPT · THANH TOÁN DỊCH VỤ'}
              </div>
              <div className="text-[11px] text-sky-100 inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-300" />
                <span>Quét mã VietQR 24/7 bằng ứng dụng Ngân hàng</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setKioskMode(false)}
            aria-label="Thoát chế độ khách quét"
            className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <Minimize2 className="w-3.5 h-3.5" />
            <span>Thoát</span>
          </button>
        </div>

        {/* Center High-Contrast Scannable Presentation */}
        <div className="flex-1 flex flex-col items-center justify-center px-4 py-5 sm:py-6 max-w-md w-full mx-auto text-center space-y-4">
          {/* Customer & Service Summary */}
          <div className="space-y-1 w-full">
            <div className="text-base sm:text-lg font-extrabold text-slate-900 leading-snug break-words">
              {record.customerName}
            </div>
            {(serviceSummary || record.packageName) && (
              <div className="text-xs font-semibold text-[#005aab]">
                {[serviceSummary, record.packageName].filter(Boolean).join(' · ')}
              </div>
            )}
            <div className="text-[11.5px] text-slate-500 font-mono">
              {[
                record.taxId ? `MST: ${record.taxId}` : '',
                record.paymentCode ? `Mã TT: ${record.paymentCode}` : '',
                record.invoiceNo ? `Số HĐ: ${record.invoiceNo}` : '',
              ]
                .filter(Boolean)
                .join('  •  ')}
            </div>
          </div>

          {/* Large Payable Amount */}
          <div className="w-full py-2.5 px-4 rounded-2xl bg-emerald-50 border border-emerald-200/90">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
              Số tiền cần thanh toán
            </div>
            <div className="text-3xl sm:text-4xl font-black text-emerald-700 tabular-nums tracking-tight mt-0.5">
              {numericAmount > 0 ? formatVND(numericAmount) : 'Khách tự nhập số tiền'}
            </div>
          </div>

          {/* Oversized Crystal-Clear QR Frame */}
          <div className="relative p-3.5 rounded-3xl bg-white border-2 border-blue-200 shadow-lg flex flex-col items-center">
            {/* Corner scan guides */}
            <span aria-hidden="true" className="absolute top-2 left-2 w-4 h-4 border-t-[3px] border-l-[3px] border-[#005aab] rounded-tl-lg" />
            <span aria-hidden="true" className="absolute top-2 right-2 w-4 h-4 border-t-[3px] border-r-[3px] border-[#005aab] rounded-tr-lg" />
            <span aria-hidden="true" className="absolute bottom-2 left-2 w-4 h-4 border-b-[3px] border-l-[3px] border-[#005aab] rounded-bl-lg" />
            <span aria-hidden="true" className="absolute bottom-2 right-2 w-4 h-4 border-b-[3px] border-r-[3px] border-[#005aab] rounded-br-lg" />

            <div className="flex items-center justify-between w-full px-1 pb-2 text-[11px] font-extrabold">
              <span className="inline-flex items-center gap-1 text-orange-600">
                <Landmark className="w-3.5 h-3.5" />
                <span>{SHB_BANK_QR_CONFIG.bankCode} · NAPAS 24/7</span>
              </span>
              <span className="text-[#005aab]">VietQR</span>
            </div>

            <div className="w-[min(72vw,290px)] h-[min(72vw,290px)] bg-white flex items-center justify-center">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`Mã QR thanh toán ${record.customerName}`}
                  className="w-full h-full object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">Đang tạo mã QR...</span>
              )}
            </div>
          </div>

          {/* Bank Details & Transfer Content */}
          <div className="w-full rounded-2xl bg-slate-50 border border-slate-200 p-3 space-y-1.5 text-xs">
            <div className="font-extrabold text-slate-900 tracking-wide">
              {SHB_BANK_QR_CONFIG.accountName}
            </div>
            <div className="flex items-center justify-center gap-2">
              <span className="text-slate-600 font-semibold">
                {SHB_BANK_QR_CONFIG.bankCode} · STK:
              </span>
              <span className="font-mono font-black text-sm text-[#005aab]">
                {SHB_BANK_QR_CONFIG.accountNo}
              </span>
              <button
                type="button"
                onClick={() =>
                  copyText(
                    SHB_BANK_QR_CONFIG.accountNo,
                    'acc',
                    `Đã sao chép STK ${SHB_BANK_QR_CONFIG.accountNo}`
                  )
                }
                aria-label="Sao chép số tài khoản"
                className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-700 cursor-pointer"
              >
                {copiedField === 'acc' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </div>
            {noteInput && (
              <div className="flex items-center justify-center gap-1.5 text-[11.5px] text-slate-600">
                <span>Nội dung CK:</span>
                <strong className="font-mono text-slate-900">{noteInput}</strong>
                <button
                  type="button"
                  onClick={() => copyText(noteInput, 'note', 'Đã sao chép nội dung chuyển khoản.')}
                  aria-label="Sao chép nội dung chuyển khoản"
                  className="p-1 rounded-md bg-white border border-slate-200 text-slate-700 cursor-pointer"
                >
                  {copiedField === 'note' ? (
                    <Check className="w-3 h-3 text-emerald-600" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Subtle Bottom Controls (Safe Area) */}
        <div className="shrink-0 px-4 py-3 pb-safe border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
            <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span>
              {wakeLockActive ? 'Đang giữ sáng màn hình' : 'Chế độ riêng tư — ẩn dữ liệu nội bộ'}
            </span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={isMobileDevice ? handleShareOrSaveMobile : handleDownloadQrCard}
              className="h-9 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Gửi ảnh QR</span>
            </button>
            <button
              type="button"
              onClick={() => setKioskMode(false)}
              className="h-9 px-3.5 rounded-xl bg-[#005aab] hover:bg-[#004687] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Quay lại</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[95] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-4 sm:p-6 border border-slate-200 my-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-200/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 truncate">
                Mã QR Thanh Toán VietQR
              </h3>
              <p className="text-xs text-slate-500 truncate">
                Số HĐ: <strong className="text-blue-700">{record.invoiceNo}</strong> · Mã TT:{' '}
                <strong className="font-mono text-slate-800">{record.paymentCode}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Customer Info */}
        <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-slate-900 truncate">{record.customerName}</div>
            <div className="text-[11px] text-slate-500 truncate mt-0.5">
              {record.taxId ? `MST: ${record.taxId} · ` : ''}
              Mã TB: {record.subscriberCode || '-'}
            </div>
          </div>
          <span
            className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
              metrics.isPaid
                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                : 'bg-amber-100 text-amber-800 border border-amber-200'
            }`}
          >
            {metrics.isPaid ? 'Đã TT' : 'Chưa TT'}
          </span>
        </div>

        {showManualSaveView ? (
          <div className="space-y-3">
            <div className="px-3 py-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 font-medium leading-relaxed">
              Chạm giữ trực tiếp vào ảnh thẻ QR bên dưới khoảng 1 giây rồi chọn{' '}
              <strong>&ldquo;Lưu vào Ảnh&rdquo;</strong> hoặc <strong>&ldquo;Tải hình ảnh xuống&rdquo;</strong>.
            </div>
            <div className="qr-light-frame rounded-2xl border border-slate-200 p-2 flex justify-center bg-[#ffffff]">
              <img
                src={cardDataUrl || qrDataUrl}
                alt={`Thẻ VietQR thanh toán ${record.paymentCode}`}
                style={{ WebkitTouchCallout: 'default', userSelect: 'auto' }}
                className="w-full max-w-[320px] h-auto rounded-lg object-contain"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowManualSaveView(false)}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Quay lại</span>
              </button>
              <button
                type="button"
                onClick={handleShareOrSaveMobile}
                className="min-h-[40px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Chia sẻ / Gửi Zalo</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* M3 Quick Launch: Private Customer-Facing Fullscreen QR Kiosk */}
            <button
              type="button"
              disabled={!qrDataUrl}
              onClick={() => setKioskMode(true)}
              className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#005aab] to-[#0284c7] hover:from-[#00488a] hover:to-[#0369a1] text-white text-xs font-extrabold shadow-sm transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Maximize2 className="w-4 h-4 shrink-0" />
              <span>Đưa khách quét (Toàn màn hình riêng tư)</span>
            </button>

            {/* Scannable QR Card (Always crisp pure white for camera reliability) */}
            <div className="qr-light-frame rounded-2xl border border-slate-200 p-4 flex flex-col items-center text-center shadow-sm">
              <div className="flex items-center justify-between w-full mb-2 text-[11px] font-bold">
                <span className="inline-flex items-center gap-1 text-orange-600">
                  <Landmark className="w-3.5 h-3.5" />
                  <span>SHB · NAPAS 24/7</span>
                </span>
                <span className="text-blue-700 font-extrabold">VietQR</span>
              </div>

              <div className="w-52 h-52 sm:w-56 sm:h-56 rounded-xl border border-slate-200 p-2 bg-[#ffffff] flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR thanh toán ${record.paymentCode}`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Đang tạo mã QR...</span>
                )}
              </div>

              <div className="mt-3 w-full space-y-1">
                <div className="text-sm font-extrabold tracking-wide text-slate-900">
                  {SHB_BANK_QR_CONFIG.accountName}
                </div>
                <div className="flex items-center justify-center gap-2 text-xs">
                  <span className="font-semibold text-slate-600">
                    {SHB_BANK_QR_CONFIG.bankCode} · STK:
                  </span>
                  <span className="font-mono font-extrabold text-blue-700 text-sm">
                    {SHB_BANK_QR_CONFIG.accountNo}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      copyText(
                        SHB_BANK_QR_CONFIG.accountNo,
                        'acc',
                        `Đã sao chép STK ${SHB_BANK_QR_CONFIG.accountNo}`
                      )
                    }
                    title="Sao chép số tài khoản"
                    className="p-1 rounded-md bg-slate-100 hover:bg-blue-100 text-slate-700 cursor-pointer"
                  >
                    {copiedField === 'acc' ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
                <div className="text-lg font-extrabold text-emerald-700 tabular-nums pt-0.5">
                  {numericAmount > 0 ? formatVND(numericAmount) : 'Nhập số tiền bên dưới'}
                </div>
              </div>
            </div>

            {/* Amount & Transfer Note Controls */}
            <div className="space-y-2.5">
              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-bold text-slate-700">
                    Số tiền trên mã QR (VNĐ)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setAmountInput(String(Math.round(metrics.feeAfterTax)))}
                      className="px-2 py-0.5 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold cursor-pointer"
                    >
                      Sau thuế ({formatVND(metrics.feeAfterTax)})
                    </button>
                    {preTaxTotal !== metrics.feeAfterTax && (
                      <button
                        type="button"
                        onClick={() => setAmountInput(String(Math.round(preTaxTotal)))}
                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-[10px] font-semibold cursor-pointer"
                      >
                        Trước thuế
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={amountInput}
                  onChange={(e) => setAmountInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold tabular-nums text-emerald-700"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-[11px] font-bold text-slate-700">
                    Nội dung chuyển khoản (Không dấu, tối đa 50 ký tự)
                  </label>
                  <button
                    type="button"
                    onClick={() => copyText(noteInput, 'note', 'Đã sao chép nội dung chuyển khoản.')}
                    className="text-[11px] font-semibold text-blue-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedField === 'note' ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>Sao chép</span>
                  </button>
                </div>
                <input
                  type="text"
                  maxLength={50}
                  value={noteInput}
                  onChange={(e) => setNoteInput(sanitizeVietQrText(e.target.value, 50))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>
            </div>

            {/* Footer Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-200/70">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDownloadQrCard}
                  disabled={!qrDataUrl}
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>{isIosDevice ? 'Lưu / Chia sẻ QR' : 'Tải ảnh QR'}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      zaloMessage,
                      'zalo',
                      'Đã sao chép tin nhắn thanh toán để gửi Zalo!'
                    )
                  }
                  className="min-h-[40px] px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <MessageSquareShare className="w-4 h-4 shrink-0" />
                  <span>{copiedField === 'zalo' ? 'Đã chép tin!' : 'Chép tin gửi Zalo'}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <button
                  type="button"
                  disabled={!qrDataUrl}
                  onClick={() => setShowManualSaveView(true)}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-blue-700 font-semibold cursor-pointer disabled:opacity-50"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Mở ảnh thẻ để chạm giữ lưu về máy</span>
                </button>
                {isMobileDevice && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    disabled={!qrDataUrl}
                    onClick={handleShareOrSaveMobile}
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Gửi ảnh qua App</span>
                  </button>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
