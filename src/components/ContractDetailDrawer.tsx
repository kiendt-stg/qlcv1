import React, { useEffect, useState } from 'react';
import {
  CalendarCheck2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileSignature,
  FileText,
  FolderArchive,
  KeyRound,
  Loader2,
  Lock,
  MapPin,
  Navigation,
  Paperclip,
  Puzzle,
  QrCode,
  Trash2,
  X,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import {
  buildGoogleMapsNavUrl,
  buildShareLocationText,
  formatCoordinates,
  hasValidCoordinates,
} from '../utils/geoLocation';
import {
  canEditInvoiceDate,
  canEditPaymentDate,
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatPeriodLabel,
  formatQtyVN,
  formatVND,
  getDefaultDateInPeriod,
  getRecordOriginMonth,
  getYearMonth,
  isPeriodLocked,
  isRecordLocked,
  getDefaultTaxRatePct,
  parseRecordServices,
  parseVnIntegerInput,
} from '../utils/formatters';

interface ContractDetailDrawerProps {
  record: ContractRecord | null;
  recordIndex: number;
  totalCount: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  selectedPeriod: string;
  lockedPeriods: Record<string, boolean>;
  docStatuses: string[];
  onClose: () => void;
  onEditFull: (rec: ContractRecord) => void;
  onInlineFieldUpdate: (
    recordId: string,
    field:
      | 'docStatus'
      | 'contractNumber'
      | 'onebssTransactionCode'
      | 'onebssCustomerCode'
      | 'invoiceDate'
      | 'invoiceNo'
      | 'paymentDate'
      | 'taxRatePct'
      | 'serviceTaxOverride'
      | 'unitSalaryPct'
      | 'commissionPct',
    rawValue: string
  ) => void | Promise<void>;
  onToggleQuickPayment: (recordId: string) => void | Promise<void>;
  onOpenQr: (rec: ContractRecord) => void;
  onOpenPaymentNotice: (rec: ContractRecord) => void;
  onOpenWordExport: (rec: ContractRecord) => void;
  onOpenOneBssRelay?: (rec: ContractRecord) => void;
  onOpenOneBssExtension?: (rec: ContractRecord) => void;
  onExportFullZipBundle?: (rec: ContractRecord) => Promise<void> | void;
  onOpenAttachments: (rec: ContractRecord) => void;
  onDeleteRecord: (rec: ContractRecord) => void;
  resolvedCustomerGeo?: { lat?: number; lng?: number; note?: string };
  showToast: (msg: string, type: ToastType) => void;
}

export const ContractDetailDrawer: React.FC<ContractDetailDrawerProps> = ({
  record,
  recordIndex,
  totalCount,
  canPrev,
  canNext,
  onPrev,
  onNext,
  selectedPeriod,
  lockedPeriods,
  docStatuses,
  onClose,
  onEditFull,
  onInlineFieldUpdate,
  onToggleQuickPayment,
  onOpenQr,
  onOpenPaymentNotice,
  onOpenWordExport,
  onOpenOneBssRelay,
  onOpenOneBssExtension,
  onExportFullZipBundle,
  onOpenAttachments,
  onDeleteRecord,
  resolvedCustomerGeo,
  showToast,
}) => {
  const [contractNumberDraft, setContractNumberDraft] = useState('');
  const [maGdDraft, setMaGdDraft] = useState('');
  const [maKhDraft, setMaKhDraft] = useState('');
  const [exportingZip, setExportingZip] = useState(false);
  const [invoiceDateDraft, setInvoiceDateDraft] = useState('');
  const [invoiceNoDraft, setInvoiceNoDraft] = useState('');
  const [paymentDateDraft, setPaymentDateDraft] = useState('');
  const [taxRateDraft, setTaxRateDraft] = useState(() => String(getDefaultTaxRatePct()));
  const [taxAmountDraft, setTaxAmountDraft] = useState('0');
  const [showServicePassword, setShowServicePassword] = useState(false);

  useEffect(() => {
    if (!record) return;
    setContractNumberDraft(record.contractNumber || '');
    setMaGdDraft(record.onebssTransactionCode || '');
    setMaKhDraft(record.onebssCustomerCode || '');
    setInvoiceDateDraft(record.invoiceDate ? formatDateVN(record.invoiceDate) : '');
    setInvoiceNoDraft(record.invoiceNo || '');
    setPaymentDateDraft(record.paymentDate ? formatDateVN(record.paymentDate) : '');
    const metrics = computeRecordMetrics(record, selectedPeriod);
    setTaxRateDraft(String(metrics.taxRatePct));
    setTaxAmountDraft(formatQtyVN(metrics.serviceTaxAmount));
    setShowServicePassword(false);
  }, [record, selectedPeriod]);

  useEffect(() => {
    if (!record) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [record, onClose]);

  if (!record) return null;

  const m = computeRecordMetrics(record, selectedPeriod);
  const locked = isRecordLocked(record, lockedPeriods);
  const canEditInv = canEditInvoiceDate(record, lockedPeriods);
  const canEditPay = canEditPaymentDate(record, lockedPeriods);
  const rInfo = computeRenewalInfo(record);
  const services = parseRecordServices(record);
  const hasInvoiceNo = Boolean(record.invoiceNo && record.invoiceNo.trim());
  const canShowQr = hasInvoiceNo && Boolean(record.paymentCode && record.paymentCode.trim());
  const attachments = record.attachments || [];

  const effectiveLat = hasValidCoordinates(record.customerLat, record.customerLng)
    ? record.customerLat
    : hasValidCoordinates(resolvedCustomerGeo?.lat, resolvedCustomerGeo?.lng)
      ? resolvedCustomerGeo?.lat
      : undefined;
  const effectiveLng = hasValidCoordinates(record.customerLat, record.customerLng)
    ? record.customerLng
    : hasValidCoordinates(resolvedCustomerGeo?.lat, resolvedCustomerGeo?.lng)
      ? resolvedCustomerGeo?.lng
      : undefined;
  const effectiveGeoNote =
    (record.customerLocationNote || '').trim() || (resolvedCustomerGeo?.note || '').trim();
  const hasGeo = hasValidCoordinates(effectiveLat, effectiveLng);

  const hasHandoverVault = Boolean(
    record.serviceSerial?.trim() ||
      record.serviceAccount?.trim() ||
      record.servicePassword?.trim() ||
      record.servicePortalUrl?.trim()
  );

  const copyQuickText = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      showToast(`Đã sao chép ${label}.`, 'success');
    } catch {
      showToast(`Không thể sao chép tự động ${label}.`, 'warning');
    }
  };

  const handleCopyHandoverZalo = async () => {
    const lines = [
      `THÔNG TIN BÀN GIAO DỊCH VỤ VNPT`,
      `Khách hàng: ${record.customerName || 'Khách hàng'}`,
      record.taxId ? `MST: ${record.taxId}` : '',
      services.length > 0 ? `Dịch vụ: ${services.join(', ')}` : '',
      record.packageName ? `Gói cước: ${record.packageName}` : '',
      record.serviceSerial ? `Serial USB Token / Thiết bị: ${record.serviceSerial}` : '',
      record.serviceAccount ? `Tài khoản đăng nhập: ${record.serviceAccount}` : '',
      record.servicePassword ? `Mật khẩu / Mã PIN: ${record.servicePassword}` : '',
      record.servicePortalUrl ? `Cổng dịch vụ: ${record.servicePortalUrl}` : '',
    ].filter(Boolean);
    await copyQuickText(lines.join('\n'), 'tin nhắn bàn giao gửi Zalo');
  };

  const handleFillTodayInvoiceDate = () => {
    if (!canEditInv) {
      showToast('Kỳ lương của hóa đơn này đã Chốt sổ.', 'warning');
      return;
    }
    const targetIso = getDefaultDateInPeriod(selectedPeriod);
    const ym = getYearMonth(targetIso);
    if (isPeriodLocked(ym, lockedPeriods)) {
      showToast(
        `Ngày xuất hóa đơn thuộc kỳ lương tháng ${formatPeriodLabel(ym)} đã Chốt sổ.`,
        'error'
      );
      return;
    }
    const targetVN = formatDateVN(targetIso);
    setInvoiceDateDraft(targetVN);
    void onInlineFieldUpdate(record.id, 'invoiceDate', targetIso);
    showToast(`Đã điền ngày xuất hóa đơn (${targetVN}).`, 'success');
  };

  const handleFillTodayPaymentDate = () => {
    if (!canEditPay) {
      showToast('Kỳ thanh toán của hợp đồng này đã Chốt sổ.', 'warning');
      return;
    }
    if (!m.hasInvoiceDate) {
      showToast('Chưa có ngày hóa đơn — không thể xác nhận thanh toán.', 'warning');
      return;
    }
    const targetIso = getDefaultDateInPeriod(selectedPeriod);
    const ym = getYearMonth(targetIso);
    if (isPeriodLocked(ym, lockedPeriods)) {
      showToast(
        `Ngày thanh toán thuộc kỳ lương tháng ${formatPeriodLabel(ym)} đã Chốt sổ.`,
        'error'
      );
      return;
    }
    const targetVN = formatDateVN(targetIso);
    setPaymentDateDraft(targetVN);
    void onInlineFieldUpdate(record.id, 'paymentDate', targetIso);
    showToast(`Đã điền ngày thanh toán (${targetVN}).`, 'success');
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Chi tiết hợp đồng ${record.customerName}`}
    >
      <div
        className="fixed inset-0 bg-slate-950/35"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="mobile-touch-form animate-drawer-right relative z-10 w-full max-w-[460px] h-[100dvh] sm:h-full bg-white border-l border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Top Navigation Bar */}
        <div className="px-3.5 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canPrev}
              onClick={onPrev}
              title="Hợp đồng trước"
              className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={!canNext}
              onClick={onNext}
              title="Hợp đồng tiếp theo"
              className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 inline-flex items-center justify-center disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <span className="ml-1 text-xs font-semibold text-slate-600 tabular-nums">
              {recordIndex >= 0 ? `STT #${recordIndex + 1} / ${totalCount}` : 'Chi tiết hợp đồng'}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết"
            className="w-9 h-9 sm:w-7 sm:h-7 rounded-lg sm:rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Customer Title & Unboxed Metadata */}
          <div>
            <div className="flex items-center flex-wrap gap-1.5 text-[11px] text-slate-500 tabular-nums">
              <span>Ngày HĐ: {formatDateVN(record.contractDate)}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-semibold ${
                  !m.hasInvoiceDate && !m.isPaid
                    ? 'text-rose-700'
                    : !m.hasInvoiceDate && m.isPaid
                      ? 'text-teal-700'
                      : m.hasInvoiceDate && !m.isPaid
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                }`}
              >
                {m.statusLabel}
              </span>
              {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_UNPAID' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-semibold">
                    Tồn từ T{formatPeriodLabel(getRecordOriginMonth(record))}
                  </span>
                </>
              )}
              {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_PAID_NOW' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 font-semibold">
                    Thu từ T{formatPeriodLabel(m.invoiceMonth || m.contractMonth)} · Tính HH kỳ này
                  </span>
                </>
              )}
              {locked && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                    <Lock className="w-3 h-3" />
                    Đã chốt sổ
                  </span>
                </>
              )}
            </div>

            <div className="mt-1">
              <h2 className="text-base font-bold text-slate-900 leading-snug">
                {record.customerName || 'Khách hàng lẻ'}
              </h2>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-slate-600 font-mono">
              {record.taxId && <span>MST: {record.taxId}</span>}
              {record.subscriberCode && <span>TB: {record.subscriberCode}</span>}
              {record.paymentCode && <span>TT: {record.paymentCode}</span>}
              {record.onebssTransactionCode && (
                <span className="text-[#005aab] font-bold">GD: {record.onebssTransactionCode}</span>
              )}
              {record.onebssCustomerCode && (
                <span className="text-indigo-700 font-bold">KH: {record.onebssCustomerCode}</span>
              )}
            </div>
          </div>

          {/* Primary Quick Actions */}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                onClose();
                onEditFull(record);
              }}
              className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{locked ? 'Xem biểu mẫu' : 'Sửa đầy đủ'}</span>
            </button>

            <button
              type="button"
              disabled={!canEditPay || (!m.isPaid && !m.hasInvoiceDate)}
              onClick={() => void onToggleQuickPayment(record.id)}
              className={`h-9 sm:h-8 px-3 rounded-lg sm:rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                !canEditPay || (!m.isPaid && !m.hasInvoiceDate)
                  ? 'bg-slate-100 text-slate-400 border border-dashed border-slate-300 cursor-not-allowed'
                  : m.isPaid
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                    : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-300 cursor-pointer'
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{m.isPaid ? 'Đã TT' : 'Xác nhận TT'}</span>
            </button>

            {canShowQr && (
              <button
                type="button"
                onClick={() => onOpenQr(record)}
                className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-white hover:bg-blue-50 text-[#005aab] border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Mã QR SHB</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenPaymentNotice(record)}
              className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-white hover:bg-blue-50 text-[#005aab] border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>Giấy báo phí</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenWordExport(record)}
              className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-white hover:bg-indigo-50 text-indigo-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FileSignature className="w-3.5 h-3.5" />
              <span>Xuất Word (.docx)</span>
            </button>

            {onExportFullZipBundle && (
              <button
                type="button"
                disabled={exportingZip}
                onClick={async () => {
                  if (exportingZip) return;
                  setExportingZip(true);
                  try {
                    await onExportFullZipBundle(record);
                  } finally {
                    setExportingZip(false);
                  }
                }}
                className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                title="Đóng gói 1 chạm (.zip): Hợp đồng + Biên bản bàn giao + Giấy báo phí VietQR + Chứng từ"
              >
                {exportingZip ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FolderArchive className="w-3.5 h-3.5" />
                )}
                <span>{exportingZip ? 'Đang tạo .ZIP...' : 'Trọn bộ .ZIP'}</span>
              </button>
            )}

            {onOpenOneBssRelay && (
              <button
                type="button"
                onClick={() => onOpenOneBssRelay(record)}
                className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-sky-50 hover:bg-sky-100 text-[#005aab] border border-sky-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="Mở thanh Copy tuần tự từng ô cho OneBSS (hỗ trợ tách cửa sổ nổi trên tab OneBSS)"
              >
                <ClipboardCheck className="w-3.5 h-3.5" />
                <span>Copy OneBSS</span>
              </button>
            )}

            {onOpenOneBssExtension && (
              <button
                type="button"
                onClick={() => onOpenOneBssExtension(record)}
                className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="Đẩy dữ liệu hợp đồng sang Chrome/Edge Extension để tự điền Form OneBSS 1 chạm"
              >
                <Puzzle className="w-3.5 h-3.5" />
                <span>Auto-Fill OneBSS</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => onOpenAttachments(record)}
              className="h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Paperclip className="w-3.5 h-3.5 text-slate-500" />
              <span>Chứng từ ({attachments.length})</span>
            </button>
          </div>

          {/* Quick Inline Edits */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div className="text-xs font-bold text-slate-800">
              Cập nhật nhanh hóa đơn &amp; hồ sơ
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Số hợp đồng <span className="text-[10px] text-slate-400">(sửa để tự ghi nhớ mẫu gợi ý)</span>
                </label>
                <input
                  type="text"
                  value={contractNumberDraft}
                  disabled={locked}
                  placeholder="VD: 270101-01K/VNPT-CTO-NNM/HD VNPT CA"
                  onChange={(e) => setContractNumberDraft(e.target.value)}
                  onBlur={() => {
                    const clean = contractNumberDraft.trim();
                    if (clean !== (record.contractNumber || '').trim()) {
                      void onInlineFieldUpdate(record.id, 'contractNumber', clean);
                    }
                  }}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 text-xs font-mono text-slate-800 disabled:opacity-60"
                />
              </div>

              <div className="col-span-2">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Trạng thái hồ sơ
                </label>
                <select
                  value={record.docStatus || 'Đủ hồ sơ'}
                  disabled={locked}
                  onChange={(e) => void onInlineFieldUpdate(record.id, 'docStatus', e.target.value)}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-800 disabled:opacity-60"
                >
                  {docStatuses.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-500">Ngày xuất HĐ</label>
                  {canEditInv && (
                    <button
                      type="button"
                      onClick={handleFillTodayInvoiceDate}
                      className="text-[11px] sm:text-[10.5px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <CalendarCheck2 className="w-3 h-3" />
                      <span>Điền ngày</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={invoiceDateDraft}
                  disabled={!canEditInv}
                  maxLength={10}
                  placeholder="dd/mm/yyyy"
                  title={!canEditInv ? undefined : 'Nháy đúp chuột để điền nhanh ngày xuất hóa đơn'}
                  onDoubleClick={handleFillTodayInvoiceDate}
                  onChange={(e) => setInvoiceDateDraft(e.target.value)}
                  onBlur={() => {
                    const current = record.invoiceDate ? formatDateVN(record.invoiceDate) : '';
                    if (invoiceDateDraft !== current) {
                      void onInlineFieldUpdate(record.id, 'invoiceDate', invoiceDateDraft);
                    }
                  }}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 text-xs tabular-nums"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Số hóa đơn
                </label>
                <input
                  type="text"
                  value={invoiceNoDraft}
                  disabled={!canEditInv || !m.hasInvoiceDate}
                  placeholder={m.hasInvoiceDate ? 'Nhập số HĐ' : 'Chưa có ngày HĐ'}
                  onChange={(e) => setInvoiceNoDraft(e.target.value)}
                  onBlur={() => {
                    if (invoiceNoDraft !== (record.invoiceNo || '')) {
                      void onInlineFieldUpdate(record.id, 'invoiceNo', invoiceNoDraft);
                    }
                  }}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 text-xs tabular-nums"
                />
              </div>

              <div className="col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-medium text-slate-500">Ngày thanh toán</label>
                  {canEditPay && (
                    <button
                      type="button"
                      onClick={handleFillTodayPaymentDate}
                      className="text-[11px] sm:text-[10.5px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <CalendarCheck2 className="w-3 h-3" />
                      <span>
                        {selectedPeriod !== 'ALL'
                          ? `Điền ngày T${formatPeriodLabel(selectedPeriod)}`
                          : 'Hôm nay'}
                      </span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={paymentDateDraft}
                  disabled={!canEditPay}
                  maxLength={10}
                  placeholder="dd/mm/yyyy"
                  title={!canEditPay ? undefined : 'Nháy đúp chuột để điền nhanh ngày thanh toán'}
                  onDoubleClick={handleFillTodayPaymentDate}
                  onChange={(e) => setPaymentDateDraft(e.target.value)}
                  onBlur={() => {
                    const current = record.paymentDate ? formatDateVN(record.paymentDate) : '';
                    if (paymentDateDraft !== current) {
                      void onInlineFieldUpdate(record.id, 'paymentDate', paymentDateDraft);
                    }
                  }}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 text-xs tabular-nums"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Mã giao dịch (MA_GD)
                  </label>
                  {maGdDraft.trim() && (
                    <button
                      type="button"
                      onClick={() => void copyQuickText(maGdDraft.trim(), 'Mã giao dịch (MA_GD)')}
                      className="text-[10.5px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Copy className="w-2.5 h-2.5" />
                      <span>Copy</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={maGdDraft}
                  disabled={locked}
                  placeholder="VD: HCM-LD/00981234"
                  onChange={(e) => setMaGdDraft(e.target.value)}
                  onBlur={() => {
                    const current = (record.onebssTransactionCode || '').trim();
                    if (maGdDraft.trim() !== current) {
                      void onInlineFieldUpdate(record.id, 'onebssTransactionCode', maGdDraft.trim());
                    }
                  }}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 text-xs font-mono"
                />
              </div>

              <div>
                <div className="flex items-center justify-between gap-1 mb-1">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Mã KH OneBSS (MA_KH)
                  </label>
                  {maKhDraft.trim() && (
                    <button
                      type="button"
                      onClick={() => void copyQuickText(maKhDraft.trim(), 'Mã KH OneBSS (MA_KH)')}
                      className="text-[10.5px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Copy className="w-2.5 h-2.5" />
                      <span>Copy</span>
                    </button>
                  )}
                </div>
                <input
                  type="text"
                  value={maKhDraft}
                  disabled={locked}
                  placeholder="VD: STG-00012456"
                  onChange={(e) => setMaKhDraft(e.target.value)}
                  onBlur={() => {
                    const current = (record.onebssCustomerCode || '').trim();
                    if (maKhDraft.trim() !== current) {
                      void onInlineFieldUpdate(record.id, 'onebssCustomerCode', maKhDraft.trim());
                    }
                  }}
                  className="w-full h-10 sm:h-8 px-2.5 rounded-lg sm:rounded-md border border-slate-300 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          {/* Financial & Payroll Breakdown */}
          <div className="pt-3 border-t border-slate-200 space-y-2 tabular-nums">
            <div className="text-xs font-bold text-slate-800">Tài chính &amp; Thu nhập</div>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
              <div>
                <dt className="text-[11px] text-slate-500">Phí DV trước thuế</dt>
                <dd className="font-semibold text-slate-900">{formatVND(m.unitFeePreTax)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">SL dịch vụ</dt>
                <dd className="font-semibold text-slate-900">{formatQtyVN(m.serviceQty)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Đơn giá trước thuế (×SL)</dt>
                <dd className="font-semibold text-slate-900">{formatVND(m.feePreTax)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500 mb-0.5">Thuế (% &amp; Tiền thuế đ)</dt>
                <dd className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex items-center gap-0.5">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.5"
                      disabled={locked}
                      value={taxRateDraft}
                      onChange={(e) => setTaxRateDraft(e.target.value)}
                      onBlur={() => {
                        if (taxRateDraft.trim() === '') {
                          setTaxRateDraft(String(m.taxRatePct));
                          return;
                        }
                        const num = Number(taxRateDraft);
                        if (!Number.isFinite(num) || num < 0 || num > 100) {
                          setTaxRateDraft(String(m.taxRatePct));
                          return;
                        }
                        if (num !== m.taxRatePct) {
                          void onInlineFieldUpdate(record.id, 'taxRatePct', String(num));
                        }
                      }}
                      className="w-14 h-6 px-1 rounded border border-slate-300 text-xs font-bold text-amber-700 text-center tabular-nums"
                    />
                    <span className="text-[11px] text-slate-500">%</span>
                  </div>
                  <div className="inline-flex items-center gap-0.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={locked}
                      value={taxAmountDraft}
                      onFocus={(e) => e.currentTarget.select()}
                      onChange={(e) => setTaxAmountDraft(e.target.value)}
                      onBlur={() => {
                        if (taxAmountDraft.trim() === '') {
                          void onInlineFieldUpdate(record.id, 'serviceTaxOverride', '');
                          return;
                        }
                        const parsed = parseVnIntegerInput(taxAmountDraft, -1, 0);
                        if (parsed < 0) {
                          setTaxAmountDraft(formatQtyVN(m.serviceTaxAmount));
                          return;
                        }
                        setTaxAmountDraft(formatQtyVN(parsed));
                        if (parsed !== m.serviceTaxAmount) {
                          void onInlineFieldUpdate(record.id, 'serviceTaxOverride', String(parsed));
                        }
                      }}
                      title="Nhập trực tiếp số tiền thuế (VNĐ) hoặc xóa trống để tính lại theo %"
                      className="w-24 h-6 px-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-800 text-right tabular-nums"
                    />
                    <span className="text-[11px] text-slate-500">₫</span>
                  </div>
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Tổng tiền sau thuế ({m.taxRatePct}%)
                </dt>
                <dd className="font-semibold text-[#005aab]">{formatVND(m.serviceAfterTax)}</dd>
                {m.equipFeePreTax > 0 && (
                  <div className="text-[10px] text-slate-500">
                    Gồm thiết bị: {formatVND(m.feeAfterTax)}
                  </div>
                )}
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Thiết bị ({m.equipQty} TB)
                </dt>
                <dd className="font-medium text-slate-800">{formatVND(m.equipFeePreTax)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Lương ĐG ({Number(record.unitSalaryPct) || 0}%)
                </dt>
                <dd className="font-semibold text-slate-900">{formatVND(m.unitSalaryAmount)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">
                  Hoa hồng ({Number(record.commissionPct) || 0}%)
                </dt>
                <dd className="font-semibold text-slate-900">{formatVND(m.commissionAmount)}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">Tổng thực nhận</dt>
                <dd className="font-bold text-emerald-700 text-sm">
                  {formatVND(m.netIncomeAmount)}
                </dd>
              </div>
            </dl>
          </div>

          {/* Service & Renewal Details */}
          <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
            <div className="text-xs font-bold text-slate-800">Thông tin dịch vụ &amp; gia hạn</div>
            <div className="space-y-1.5">
              <div>
                <span className="text-slate-500">Dịch vụ: </span>
                <span className="font-medium text-slate-900">
                  {services.length > 0 ? services.join(', ') : '-'}
                </span>
              </div>
              <div>
                <span className="text-slate-500">Gói cước: </span>
                <span className="font-medium text-slate-900">{record.packageName || '-'}</span>
              </div>
              <div>
                <span className="text-slate-500">Chu kỳ / Hết hạn: </span>
                <span
                  className={`font-semibold ${
                    rInfo.status === 'EXPIRED'
                      ? 'text-rose-700'
                      : rInfo.status === 'EXPIRING_60'
                        ? 'text-amber-700'
                        : 'text-slate-800'
                  }`}
                >
                  {rInfo.hasCycle
                    ? `${record.cycleMonths} tháng · ${rInfo.expiryVN} (${
                        rInfo.status === 'EXPIRED'
                          ? `Quá hạn ${Math.abs(rInfo.daysLeft ?? 0)} ngày`
                          : `Còn ${rInfo.daysLeft} ngày`
                      })`
                    : 'Không thời hạn'}
                </span>
              </div>
              {(record.handoverContactName ||
                record.handoverContactIdCard ||
                record.handoverContactPhone ||
                record.handoverContactEmail) && (
                <div>
                  <span className="text-slate-500">Đầu mối bàn giao: </span>
                  <span className="text-slate-800 font-medium">
                    {[
                      record.handoverContactName,
                      record.handoverContactTitle,
                      record.handoverContactIdCard
                        ? `CCCD ${record.handoverContactIdCard}${
                            record.handoverContactIdDate
                              ? ` (${formatDateVN(record.handoverContactIdDate)})`
                              : ''
                          }`
                        : '',
                      record.handoverContactPhone,
                      record.handoverContactEmail,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
              )}
              {record.note && (
                <div>
                  <span className="text-slate-500">Ghi chú: </span>
                  <span className="text-slate-700">{record.note}</span>
                </div>
              )}
            </div>
          </div>

          {/* USB Token Serial & Service Account Handover Vault (#46) */}
          {hasHandoverVault && (
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <KeyRound className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                  <span>USB Token &amp; Tài khoản dịch vụ</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyHandoverZalo()}
                  className="h-7 px-2 rounded-md bg-sky-50 hover:bg-sky-100 border border-sky-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy bàn giao Zalo</span>
                </button>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-2.5 space-y-1.5">
                {record.serviceSerial?.trim() && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-slate-500">Serial Token: </span>
                      <span className="font-mono font-semibold text-slate-900 break-all">
                        {record.serviceSerial.trim()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyQuickText(record.serviceSerial!.trim(), 'Serial USB Token')
                      }
                      title="Copy Serial"
                      className="p-1 rounded text-slate-500 hover:text-[#005aab] hover:bg-white cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {record.serviceAccount?.trim() && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-slate-500">Tài khoản: </span>
                      <span className="font-mono font-semibold text-slate-900 break-all">
                        {record.serviceAccount.trim()}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void copyQuickText(record.serviceAccount!.trim(), 'Tài khoản dịch vụ')
                      }
                      title="Copy Tài khoản"
                      className="p-1 rounded text-slate-500 hover:text-[#005aab] hover:bg-white cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {record.servicePassword?.trim() && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-slate-500">Mật khẩu / PIN: </span>
                      <span className="font-mono font-semibold text-slate-900">
                        {showServicePassword ? record.servicePassword.trim() : '••••••••'}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setShowServicePassword((v) => !v)}
                        title={showServicePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="p-1 rounded text-slate-500 hover:text-slate-800 hover:bg-white cursor-pointer"
                      >
                        {showServicePassword ? (
                          <EyeOff className="w-3.5 h-3.5" />
                        ) : (
                          <Eye className="w-3.5 h-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void copyQuickText(record.servicePassword!.trim(), 'Mật khẩu / PIN')
                        }
                        title="Copy Mật khẩu"
                        className="p-1 rounded text-slate-500 hover:text-[#005aab] hover:bg-white cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                {record.servicePortalUrl?.trim() && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <a
                      href={
                        /^https?:\/\//i.test(record.servicePortalUrl.trim())
                          ? record.servicePortalUrl.trim()
                          : `https://${record.servicePortalUrl.trim()}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#005aab] hover:underline font-medium inline-flex items-center gap-1 truncate"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{record.servicePortalUrl.trim()}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        void copyQuickText(record.servicePortalUrl!.trim(), 'Link cổng dịch vụ')
                      }
                      title="Copy Link"
                      className="p-1 rounded text-slate-500 hover:text-[#005aab] hover:bg-white cursor-pointer shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Customer GPS Location & Navigation (#29) */}
          {(hasGeo || effectiveGeoNote) && (
            <div className="pt-3 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <MapPin className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Vị trí GPS khách hàng</span>
                </div>
                {hasGeo && (
                  <div className="flex items-center gap-1.5">
                    <a
                      href={buildGoogleMapsNavUrl(effectiveLat, effectiveLng)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
                    >
                      <Navigation className="w-3 h-3" />
                      <span>Chỉ đường</span>
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        void copyQuickText(
                          buildShareLocationText({
                            customerName: record.customerName,
                            address: record.customerAddress,
                            note: effectiveGeoNote,
                            lat: effectiveLat,
                            lng: effectiveLng,
                          }),
                          'tọa độ & link Google Maps'
                        )
                      }
                      className="h-7 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copy Zalo</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/50 p-2.5 space-y-1">
                {hasGeo && (
                  <div className="font-mono text-[11.5px] font-semibold text-emerald-900 tabular-nums">
                    {formatCoordinates(effectiveLat, effectiveLng)}
                  </div>
                )}
                {effectiveGeoNote && (
                  <div className="text-[11.5px] text-slate-700">
                    Mốc đường: <span className="font-medium">{effectiveGeoNote}</span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Attachments Preview */}
          {attachments.length > 0 && (
            <div className="pt-3 border-t border-slate-200 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-800">
                  Chứng từ đính kèm ({attachments.length})
                </span>
                <button
                  type="button"
                  onClick={() => onOpenAttachments(record)}
                  className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                >
                  Quản lý ảnh
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {attachments.slice(0, 6).map((att) => (
                  <button
                    key={att.id}
                    type="button"
                    onClick={() => onOpenAttachments(record)}
                    title={att.name}
                    className="aspect-square rounded-md border border-slate-200 overflow-hidden bg-slate-50 hover:border-[#005aab] transition cursor-pointer flex items-center justify-center p-1"
                  >
                    {att.kind === 'image' && att.url ? (
                      <img
                        src={att.url}
                        alt={att.name}
                        className="w-full h-full object-cover rounded-sm"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center gap-1 text-slate-600 px-1">
                        <Paperclip className="w-4 h-4 text-[#005aab]" />
                        <span className="text-[10px] font-medium line-clamp-2 break-all text-center">
                          {att.name}
                        </span>
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 pb-safe bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          {!locked ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onDeleteRecord(record);
              }}
              className="h-10 sm:h-8 px-3 rounded-lg sm:rounded-md bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Xóa hợp đồng</span>
            </button>
          ) : (
            <span className="text-[11px] text-slate-500">Kỳ đã khóa chỉnh sửa</span>
          )}

          <button
            type="button"
            onClick={onClose}
            className="h-10 sm:h-8 px-5 sm:px-4 rounded-lg sm:rounded-md bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </aside>
    </div>
  );
};
