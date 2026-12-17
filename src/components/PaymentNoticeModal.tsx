import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Landmark,
  Loader2,
  Printer,
  X,
} from 'lucide-react';
import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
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

  const exportNoticeToPdf = async (fromPrintFallback = false) => {
    const area = document.getElementById('paymentNoticePrintArea');
    if (!area || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const canvas = await html2canvas(area, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        windowWidth: 960,
        onclone: (clonedDoc) => {
          const clonedPrintArea = clonedDoc.getElementById('paymentNoticePrintArea');
          if (clonedPrintArea) {
            clonedPrintArea.style.width = '780px';
            clonedPrintArea.style.maxWidth = 'none';
            clonedPrintArea.style.border = 'none';
            clonedPrintArea.style.borderRadius = '0';
            clonedPrintArea.style.padding = '16px 22px';
            clonedPrintArea.style.boxShadow = 'none';
          }
        },
      });

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const marginX = 10;
      const marginY = 10;
      const contentWidth = pageWidth - marginX * 2;
      const contentHeight = pageHeight - marginY * 2;
      const pxPerMm = canvas.width / contentWidth;
      const maxSliceHeightPx = Math.floor(contentHeight * pxPerMm);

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
        }

        const imgData = sliceCanvas.toDataURL('image/png');
        const sliceHeightMm = sliceHeightPx / pxPerMm;
        if (pageIndex > 0) pdf.addPage();
        pdf.addImage(imgData, 'PNG', marginX, marginY, contentWidth, sliceHeightMm);

        offsetY += sliceHeightPx;
        pageIndex += 1;
      }

      const safeCustomer = (record.subscriberCode || record.taxId || 'KhachHang').replace(
        /[^a-zA-Z0-9_-]+/g,
        '_'
      );
      const fileName = `GiayBaoPhi_VNPT_${safeCustomer}.pdf`;
      pdf.save(fileName);
      showToast(
        fromPrintFallback
          ? `Khung xem trước đang chặn lệnh In — đã tự động tải file ${fileName}.`
          : `Đã tải file PDF khổ A4 dọc: ${fileName}`,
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
    const cleanup = () => {
      document.body.removeAttribute('data-print-doc');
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
        className="bg-white rounded-2xl shadow-2xl max-w-[900px] w-full p-4 sm:p-6 border border-slate-200 my-auto space-y-4"
      >
        {/* Top Controls (no-print) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-[#005aab] border border-blue-200 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Giấy Báo Phí &amp; Đề Nghị Thanh Toán
              </h3>
              <p className="text-[11px] text-slate-500">
                Xuất chứng từ A4 gửi khách hàng đối chiếu và thanh toán qua mã VietQR
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isExportingPdf}
              onClick={() => void exportNoticeToPdf(false)}
              className="h-8 px-3 rounded-md bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {isExportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005aab]" />
              ) : (
                <FileText className="w-3.5 h-3.5 text-[#005aab]" />
              )}
              <span>Xuất PDF</span>
            </button>
            <button
              type="button"
              onClick={handlePrintNotice}
              className="h-8 px-3 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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

        {/* Customization Bar (no-print) */}
        <div className="no-print grid grid-cols-1 sm:grid-cols-3 gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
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

        {/* PRINTABLE A4 PORTRAIT SHEET */}
        <div
          id="paymentNoticePrintArea"
          className="bg-white text-slate-900 border border-slate-300 rounded-xl p-5 sm:p-8 space-y-5 text-xs leading-relaxed"
        >
          {/* Corporate Header */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b-2 border-[#005aab]">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-14 h-10 shrink-0 flex items-center justify-center">
                <VnptLogo />
              </div>
              <div>
                <div className="text-[11px] font-extrabold text-[#005aab] uppercase tracking-tight">
                  {unitHeader}
                </div>
                <div className="text-[10.5px] text-slate-600">
                  {targetProfile.workplace || 'Trung tâm Kinh doanh & Chăm sóc Khách hàng'}
                </div>
                {targetProfile.phoneNumber && (
                  <div className="text-[10.5px] text-slate-600 tabular-nums">
                    Hotline hỗ trợ: <strong className="text-slate-900">{targetProfile.phoneNumber}</strong>
                  </div>
                )}
              </div>
            </div>

            <div className="text-right shrink-0 ml-auto">
              <div className="text-[11px] font-bold text-slate-900 uppercase">
                CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM
              </div>
              <div className="text-[10.5px] font-semibold text-slate-700 underline underline-offset-4">
                Độc lập - Tự do - Hạnh phúc
              </div>
              <div className="text-[10.5px] italic text-slate-600 mt-1.5 tabular-nums">
                Ngày {todayParts[2]} tháng {todayParts[1]} năm {todayParts[0]}
              </div>
            </div>
          </div>

          {/* Document Title */}
          <div className="text-center space-y-1">
            <h1 className="text-lg font-extrabold tracking-tight text-slate-900 uppercase">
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
            </p>
          </div>

          {/* Customer Metadata Grid */}
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 tabular-nums">
            <div className="sm:col-span-2">
              <span className="text-slate-500">Kính gửi: </span>
              <strong className="text-slate-900 uppercase">
                {record.customerName || 'Quý Khách hàng'}
              </strong>
              {recipientDept ? ` (${recipientDept})` : ''}
            </div>
            <div>
              <span className="text-slate-500">Mã số thuế / CCCD: </span>
              <strong className="font-mono text-slate-900">{record.taxId || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Mã thuê bao: </span>
              <strong className="font-mono text-slate-900">{record.subscriberCode || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Mã thanh toán: </span>
              <strong className="font-mono text-blue-700">{record.paymentCode || '—'}</strong>
            </div>
            <div>
              <span className="text-slate-500">Ngày lập hợp đồng: </span>
              <strong className="text-slate-900">{formatDateVN(record.contractDate) || '—'}</strong>
            </div>
            {renewalInfo?.hasCycle && (
              <div className="sm:col-span-2">
                <span className="text-slate-500">Chu kỳ sử dụng: </span>
                <strong className="text-slate-900">
                  {record.cycleMonths} tháng (Hạn đến {renewalInfo.expiryVN})
                </strong>
              </div>
            )}
          </div>

          {/* Billing Line-Items Table */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-slate-300 text-[11px] tabular-nums">
              <thead>
                <tr className="bg-slate-100 text-slate-900 font-bold">
                  <th className="border border-slate-300 px-2 py-2 text-center w-9">STT</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-left">
                    Nội dung dịch vụ / Thiết bị
                  </th>
                  <th className="border border-slate-300 px-2 py-2 text-center w-20">Chu kỳ / SL</th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right w-28">
                    Trước thuế
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right w-24">
                    VAT ({metrics.taxRatePct}%)
                  </th>
                  <th className="border border-slate-300 px-2.5 py-2 text-right w-28">
                    Thành tiền
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="border border-slate-300 px-2 py-2 text-center">1</td>
                  <td className="border border-slate-300 px-2.5 py-2">
                    <div className="font-semibold text-slate-900">
                      {services.length > 0 ? services.join(', ') : 'Dịch vụ Viễn thông - CNTT VNPT'}
                    </div>
                    {record.packageName && (
                      <div className="text-[10px] text-slate-600">
                        Gói cước: {record.packageName}
                      </div>
                    )}
                    {metrics.serviceQty > 1 && (
                      <div className="text-[10px] text-slate-600 tabular-nums">
                        Đơn giá: {formatVND(metrics.unitFeePreTax)} × {formatQtyVN(metrics.serviceQty)}
                      </div>
                    )}
                  </td>
                  <td className="border border-slate-300 px-2 py-2 text-center">
                    {metrics.serviceQty > 1 ? `${formatQtyVN(metrics.serviceQty)} × ` : ''}
                    {Number(record.cycleMonths) > 0 ? `${record.cycleMonths} tháng` : '1 gói'}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right">
                    {formatVND(metrics.feePreTax)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right">
                    {formatVND(serviceVat)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right font-semibold">
                    {formatVND(metrics.serviceAfterTax)}
                  </td>
                </tr>

                {(metrics.equipFeePreTax > 0 || metrics.equipQty > 0) && (
                  <tr>
                    <td className="border border-slate-300 px-2 py-2 text-center">2</td>
                    <td className="border border-slate-300 px-2.5 py-2">
                      <div className="font-semibold text-slate-900">
                        Thiết bị đầu cuối / USB Token / Phần cứng đi kèm
                      </div>
                    </td>
                    <td className="border border-slate-300 px-2 py-2 text-center">
                      {metrics.equipQty > 0 ? `${metrics.equipQty} cái` : '1 bộ'}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right">
                      {formatVND(metrics.equipFeePreTax)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right">
                      {formatVND(equipVat)}
                    </td>
                    <td className="border border-slate-300 px-2.5 py-2 text-right font-semibold">
                      {formatVND(metrics.equipAfterTax)}
                    </td>
                  </tr>
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-bold text-slate-900">
                  <td colSpan={3} className="border border-slate-300 px-2.5 py-2 text-right">
                    Tổng cộng thanh toán:
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right">
                    {formatVND(totalPreTax)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right">
                    {formatVND(totalVat)}
                  </td>
                  <td className="border border-slate-300 px-2.5 py-2 text-right text-blue-700 text-xs">
                    {formatVND(totalAfterTax)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Amount in Words */}
          <div className="text-[11.5px]">
            <span className="text-slate-600">Số tiền viết bằng chữ: </span>
            <strong className="italic text-slate-900">
              {numberToVietnameseCurrencyWords(totalAfterTax)}
            </strong>
          </div>

          {/* Bank Transfer & VietQR Section */}
          <div className="border border-slate-200 rounded-lg p-3.5 bg-slate-50 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="space-y-1 flex-1 min-w-0">
              <div className="font-bold text-slate-900 inline-flex items-center gap-1.5">
                <Landmark className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Thông tin chuyển khoản thanh toán</span>
              </div>
              <div className="text-[11px] text-slate-700 space-y-0.5 tabular-nums">
                <div>
                  Ngân hàng: <strong>{SHB_BANK_QR_CONFIG.bankName}</strong>
                </div>
                <div>
                  Số tài khoản:{' '}
                  <strong className="font-mono text-blue-700">{SHB_BANK_QR_CONFIG.accountNo}</strong>
                </div>
                <div>
                  Đơn vị thụ hưởng: <strong>{SHB_BANK_QR_CONFIG.accountName}</strong>
                </div>
                <div>
                  Nội dung CK: <strong className="font-mono text-slate-900">{transferNote}</strong>
                </div>
                {dueDateISO && !metrics.isPaid && (
                  <div>
                    Đề nghị thanh toán trước ngày:{' '}
                    <strong className="text-slate-900">{formatDateVN(dueDateISO)}</strong>
                  </div>
                )}
              </div>
              {customNote && (
                <p className="text-[10.5px] text-slate-600 italic pt-1">{customNote}</p>
              )}
            </div>

            {metrics.isPaid ? (
              <div className="shrink-0 px-4 py-3 rounded-lg border-2 border-emerald-600 bg-emerald-50 text-emerald-700 text-center">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1" />
                <div className="text-xs font-extrabold uppercase">ĐÃ THANH TOÁN</div>
                <div className="text-[10px] tabular-nums">
                  Ngày {formatDateVN(record.paymentDate)}
                </div>
              </div>
            ) : (
              qrDataUrl && (
                <div className="shrink-0 bg-white border border-slate-200 rounded-lg p-2 text-center">
                  <img
                    src={qrDataUrl}
                    alt={`Mã VietQR ${transferNote}`}
                    className="w-28 h-28 object-contain mx-auto"
                  />
                  <div className="text-[9.5px] font-bold text-blue-700 mt-1">
                    Quét VietQR 24/7
                  </div>
                </div>
              )
            )}
          </div>

          {/* Signature Block */}
          <div className="grid grid-cols-2 gap-6 pt-2 text-center text-[11px]">
            <div>
              <div className="font-bold text-slate-900 uppercase">ĐẠI DIỆN KHÁCH HÀNG</div>
              <div className="text-[10px] text-slate-500 italic">(Ký, ghi rõ họ tên nếu cần xác nhận)</div>
              <div className="h-14" />
            </div>
            <div>
              <div className="font-bold text-slate-900 uppercase">NGƯỜI LẬP GIẤY BÁO</div>
              <div className="text-[10px] text-slate-500">
                {targetProfile.jobTitle || 'Chuyên viên Kinh doanh VNPT'}
              </div>
              <div className="h-10" />
              <div className="font-bold text-slate-900">{creatorName}</div>
              {targetProfile.employeeCode && (
                <div className="text-[10px] text-slate-500 font-mono">
                  Mã NV: {targetProfile.employeeCode}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
