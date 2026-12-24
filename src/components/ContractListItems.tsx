import React, { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Edit3,
  FileSignature,
  FileText,
  KeyRound,
  Lock,
  Navigation,
  PanelRightOpen,
  Paperclip,
  Phone,
  QrCode,
  Trash2,
} from 'lucide-react';
import type { ContractRecord, ToastType } from '../types';
import { buildGoogleMapsNavUrl, hasValidCoordinates } from '../utils/geoLocation';
import {
  canEditInvoiceDate,
  canEditPaymentDate,
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatPeriodLabel,
  formatQtyVN,
  formatVND,
  getRecordOriginMonth,
  isRecordLocked,
  parseRecordServices,
  parseVnIntegerInput,
} from '../utils/formatters';

function getRecordStatusTextClass(hasInvoiceDate: boolean, isPaid: boolean): string {
  if (!hasInvoiceDate && !isPaid) return 'text-rose-700';
  if (!hasInvoiceDate && isPaid) return 'text-teal-700';
  if (hasInvoiceDate && !isPaid) return 'text-amber-700';
  return 'text-emerald-700';
}

export interface InlineTextCellProps {
  value: string;
  placeholder: string;
  maxLength?: number;
  disabled?: boolean;
  title?: string;
  className?: string;
  onCommit: (nextVal: string) => void;
  onDoubleClick?: () => string | void;
}

export const InlineTextCell: React.FC<InlineTextCellProps> = memo(
  ({
    value,
    placeholder,
    maxLength,
    disabled,
    title,
    className = '',
    onCommit,
    onDoubleClick,
  }) => {
    const [draft, setDraft] = useState(value);
    const isFocusedRef = useRef(false);

    useEffect(() => {
      if (!isFocusedRef.current) {
        setDraft(value);
      }
    }, [value]);

    const handleBlur = () => {
      isFocusedRef.current = false;
      if (draft !== value) {
        onCommit(draft);
      }
    };

    return (
      <input
        type="text"
        value={draft}
        placeholder={placeholder}
        maxLength={maxLength}
        disabled={disabled}
        title={title}
        onFocus={() => {
          isFocusedRef.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onDoubleClick={(e) => {
          if (disabled || !onDoubleClick) return;
          e.preventDefault();
          e.stopPropagation();
          const nextDraft = onDoubleClick();
          if (typeof nextDraft === 'string') {
            setDraft(nextDraft);
          }
        }}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(value);
            isFocusedRef.current = false;
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className={className}
      />
    );
  }
);

export interface InlineDateQuickCellProps {
  isoValue: string;
  placeholder?: string;
  disabled?: boolean;
  title?: string;
  inputClassName?: string;
  onCommit: (nextVal: string) => void;
  onQuickToday?: () => string | void;
}

export const InlineDateQuickCell: React.FC<InlineDateQuickCellProps> = memo(
  ({
    isoValue,
    placeholder = 'dd/mm/yyyy',
    disabled,
    title,
    inputClassName = '',
    onCommit,
    onQuickToday,
  }) => {
    const formatted = isoValue ? formatDateVN(isoValue) : '';
    const [draft, setDraft] = useState(formatted);
    const [pickerMounted, setPickerMounted] = useState(false);
    const isFocusedRef = useRef(false);
    const dateInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
      if (!isFocusedRef.current) {
        setDraft(formatted);
      }
    }, [formatted]);

    // Mount native <input type="date"> lazily only while user opens calendar, avoiding hundreds of idle Shadow DOM datepickers.
    useLayoutEffect(() => {
      if (!pickerMounted || !dateInputRef.current) return;
      const el = dateInputRef.current as HTMLInputElement & { showPicker?: () => void };
      try {
        if (typeof el.showPicker === 'function') {
          el.showPicker();
        } else {
          el.focus();
          el.click();
        }
      } catch {
        el.focus();
      }
    }, [pickerMounted]);

    const handleBlur = () => {
      isFocusedRef.current = false;
      if (draft !== formatted) {
        onCommit(draft);
      }
    };

    return (
      <div className="relative flex items-center w-full">
        <input
          type="text"
          inputMode="numeric"
          value={draft}
          placeholder={placeholder}
          maxLength={10}
          disabled={disabled}
          title={title}
          onFocus={() => {
            isFocusedRef.current = true;
          }}
          onChange={(e) => setDraft(e.target.value)}
          onDoubleClick={(e) => {
            if (disabled || !onQuickToday) return;
            e.preventDefault();
            e.stopPropagation();
            const next = onQuickToday();
            if (typeof next === 'string') setDraft(next);
          }}
          onBlur={handleBlur}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              (e.currentTarget as HTMLInputElement).blur();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              setDraft(formatted);
              isFocusedRef.current = false;
              (e.currentTarget as HTMLInputElement).blur();
            }
          }}
          className={`${inputClassName} pr-5`}
        />
        {!disabled && (
          <button
            type="button"
            tabIndex={-1}
            title="Chọn ngày trực tiếp trên lịch"
            onClick={(e) => {
              e.stopPropagation();
              setPickerMounted(true);
            }}
            className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#005aab] cursor-pointer p-0.5 flex items-center justify-center"
          >
            <Calendar className="w-3 h-3" />
          </button>
        )}
        {!disabled && pickerMounted && (
          <input
            ref={dateInputRef}
            type="date"
            tabIndex={-1}
            value={isoValue || ''}
            onBlur={() => setPickerMounted(false)}
            onChange={(e) => {
              const iso = e.target.value;
              setPickerMounted(false);
              setDraft(iso ? formatDateVN(iso) : '');
              onCommit(iso);
            }}
            className="sr-only"
          />
        )}
      </div>
    );
  }
);

export interface InlineNumberCellProps {
  value: number;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number | string;
  formatThousands?: boolean;
  allowEmptyClear?: boolean;
  title?: string;
  className?: string;
  onCommit: (nextVal: string) => void;
}

export const InlineNumberCell: React.FC<InlineNumberCellProps> = memo(
  ({
    value,
    disabled,
    min = 0,
    max = 100,
    step = '0.5',
    formatThousands = false,
    allowEmptyClear = false,
    title,
    className = '',
    onCommit,
  }) => {
    const [draft, setDraft] = useState(
      formatThousands ? formatQtyVN(value) : String(value)
    );
    const isFocusedRef = useRef(false);

    useEffect(() => {
      if (!isFocusedRef.current) {
        setDraft(formatThousands ? formatQtyVN(value) : String(value));
      }
    }, [value, formatThousands]);

    return (
      <input
        type={formatThousands ? 'text' : 'number'}
        inputMode={formatThousands ? 'numeric' : undefined}
        step={formatThousands ? undefined : step}
        min={formatThousands ? undefined : min}
        max={formatThousands ? undefined : max}
        title={title}
        value={draft}
        disabled={disabled}
        onFocus={(e) => {
          isFocusedRef.current = true;
          if (formatThousands) {
            e.currentTarget.select();
          }
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          isFocusedRef.current = false;
          if (formatThousands) {
            if (allowEmptyClear && draft.trim() === '') {
              setDraft(formatQtyVN(value));
              onCommit('');
              return;
            }
            const parsed = parseVnIntegerInput(draft, -1, 0);
            if (parsed < min) {
              setDraft(formatQtyVN(value));
              if (draft.trim() !== '' && draft.trim() !== formatQtyVN(value)) {
                onCommit(draft);
              }
            } else {
              setDraft(formatQtyVN(parsed));
              if (parsed !== value) {
                onCommit(String(parsed));
              }
            }
          } else {
            if (draft.trim() === '') {
              setDraft(String(value));
              return;
            }
            if (draft !== String(value)) {
              onCommit(draft);
            }
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className={className}
      />
    );
  }
);

export interface ContractTableRowProps {
  rec: ContractRecord;
  index: number;
  selectedPeriod: string;
  compactFocusMode: boolean;
  docStatuses: string[];
  lockedPeriods: Record<string, boolean>;
  onOpenEditModal: (rec: ContractRecord) => void;
  onSttTouchEnd: (e: React.TouchEvent, rec: ContractRecord) => void;
  onInlineFieldUpdate: (
    recordId: string,
    field: keyof ContractRecord,
    rawValue: string
  ) => void;
  onPaymentCodeClick: (rec: ContractRecord) => void;
  onOpenDetailDrawer: (recordId: string) => void;
  onQuickFillTodayInvoiceDate: (rec: ContractRecord) => string | void;
  onQuickFillTodayPaymentDate: (rec: ContractRecord) => string | void;
  onToggleQuickPayment: (recordId: string) => void;
  onOpenNotice: (rec: ContractRecord) => void;
  onOpenWordExport: (rec: ContractRecord) => void;
  onOpenAttachments: (rec: ContractRecord) => void;
  onDeleteRecord: (rec: ContractRecord) => void;
}

export const ContractTableRow: React.FC<ContractTableRowProps> = memo(
  ({
    rec,
    index,
    selectedPeriod,
    compactFocusMode,
    docStatuses,
    lockedPeriods,
    onOpenEditModal,
    onSttTouchEnd,
    onInlineFieldUpdate,
    onPaymentCodeClick,
    onOpenDetailDrawer,
    onQuickFillTodayInvoiceDate,
    onQuickFillTodayPaymentDate,
    onToggleQuickPayment,
    onOpenNotice,
    onOpenWordExport,
    onOpenAttachments,
    onDeleteRecord,
  }) => {
    const m = computeRecordMetrics(rec, selectedPeriod);
    const locked = isRecordLocked(rec, lockedPeriods);
    const canEditInv = canEditInvoiceDate(rec, lockedPeriods);
    const canEditPay = canEditPaymentDate(rec, lockedPeriods);
    const recServices = parseRecordServices(rec);
    const rInfo = computeRenewalInfo(rec);
    const hasInvoiceNo = Boolean(rec.invoiceNo && rec.invoiceNo.trim());
    const canShowPaymentQr = hasInvoiceNo && Boolean(rec.paymentCode && rec.paymentCode.trim());
    const originMonth = getRecordOriginMonth(rec);

    return (
      <tr className={`data-row ${m.rowClass}`}>
        <td
          onDoubleClick={() => onOpenEditModal(rec)}
          onTouchEnd={(e) => onSttTouchEnd(e, rec)}
          title={
            locked
              ? 'Kỳ đã chốt sổ'
              : 'Chạm 2 lần vào STT để mở bảng chỉnh sửa hợp đồng'
          }
          className="sticky-col-stt px-2 py-2 text-center font-semibold border-r border-slate-200 select-none cursor-pointer group"
        >
          <div className="inline-flex items-center justify-center gap-1">
            <span className="inline-flex items-center justify-center min-w-[22px] px-1 py-0.5 rounded group-hover:bg-blue-600/10 group-hover:text-[#005aab]">
              {index + 1}
            </span>
            {locked && (
              <span title="Kỳ đã chốt sổ">
                <Lock className="w-3 h-3 text-slate-500" />
              </span>
            )}
          </div>
        </td>
        <td className="px-2 py-2 2xl:px-2.5 whitespace-nowrap border-r border-slate-200">
          <div className="font-medium text-slate-900">{formatDateVN(rec.contractDate)}</div>
          <div
            className={`text-[10px] font-semibold mt-0.5 ${getRecordStatusTextClass(
              m.hasInvoiceDate,
              m.isPaid
            )}`}
          >
            {m.statusLabel}
          </div>
          {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_UNPAID' && (
            <div
              title="Chuyển tự động từ tháng trước do khách chưa thanh toán — xác nhận TT trong tháng này để tự tính Hoa hồng"
              className="inline-block text-[9.5px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 rounded px-1 py-0.5 mt-0.5"
            >
              Tồn từ T{formatPeriodLabel(originMonth)}
            </div>
          )}
          {selectedPeriod !== 'ALL' &&
            m.hasInvoiceDate &&
            m.invoiceMonth === selectedPeriod &&
            m.contractMonth !== selectedPeriod && (
              <div className="text-[10px] font-medium text-indigo-700 mt-0.5">
                Xuất HĐ kỳ {formatPeriodLabel(m.invoiceMonth)}
              </div>
            )}
          {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_PAID_NOW' && (
            <div
              title="Hợp đồng tháng trước đã thanh toán trong tháng này — Hoa hồng được tính vào kỳ này"
              className="inline-block text-[9.5px] font-semibold text-purple-800 bg-purple-100 border border-purple-200 rounded px-1 py-0.5 mt-0.5"
            >
              Thu từ T{formatPeriodLabel(m.invoiceMonth || m.contractMonth)} · Tính HH
            </div>
          )}
        </td>
        {!compactFocusMode && (
          <td className="px-2 py-2 border-r border-slate-200">
            <select
              value={rec.docStatus || 'Đủ hồ sơ'}
              disabled={locked}
              onChange={(e) => onInlineFieldUpdate(rec.id, 'docStatus', e.target.value)}
              className="cell-input font-medium min-w-[110px]"
            >
              {docStatuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </td>
        )}
        <td className="px-2 py-2 2xl:px-2.5 font-medium whitespace-nowrap border-r border-slate-200">
          {canShowPaymentQr ? (
            <button
              type="button"
              onClick={() => onPaymentCodeClick(rec)}
              title={
                m.isPaid
                  ? 'Khách đã thanh toán, không cần tạo mã'
                  : `Nhấn để tạo mã QR thanh toán SHB (Số HĐ: ${rec.invoiceNo})`
              }
              className={
                m.isPaid
                  ? 'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded hover:bg-emerald-50 text-emerald-700 border border-transparent hover:border-emerald-200 font-semibold cursor-pointer'
                  : 'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-blue-50/60 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200/70 hover:border-[#005aab] font-semibold cursor-pointer'
              }
            >
              <span className="font-mono text-[10.5px]">{rec.paymentCode}</span>
              {m.isPaid ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
              ) : (
                <QrCode className="w-3.5 h-3.5 shrink-0" />
              )}
            </button>
          ) : (
            <span className="font-mono text-[10.5px] text-slate-700 px-1.5">
              {rec.paymentCode || '-'}
            </span>
          )}
        </td>
        {!compactFocusMode && (
          <td className="px-2 py-2 2xl:px-2.5 font-mono text-[10.5px] font-medium whitespace-nowrap border-r border-slate-200">
            {rec.subscriberCode}
          </td>
        )}
        <td
          title={recServices.length > 0 ? recServices.join(', ') : undefined}
          className="px-2 py-2 2xl:px-2.5 border-r border-slate-200 text-slate-700 font-medium min-w-[130px] max-w-[185px] leading-snug"
        >
          <div className="line-clamp-2">
            {recServices.length > 0 ? recServices.join(', ') : '-'}
          </div>
        </td>
        {!compactFocusMode && (
          <td className="px-2 py-2 2xl:px-2.5 font-mono text-[10.5px] font-medium whitespace-nowrap border-r border-slate-200 text-slate-700">
            {rec.taxId || '-'}
          </td>
        )}
        <td
          title={[rec.customerName, rec.note].filter(Boolean).join(' — ')}
          className="sticky-col-customer px-2 py-2 2xl:px-2.5 font-semibold border-r border-slate-200 text-slate-900 min-w-[180px] max-w-[260px] leading-snug"
        >
          <button
            type="button"
            onClick={() => onOpenDetailDrawer(rec.id)}
            title="Mở bảng chi tiết & cập nhật nhanh ở cạnh phải"
            className="group/cust w-full text-left flex items-start justify-between gap-1 cursor-pointer hover:text-[#005aab]"
          >
            <span className="line-clamp-2 flex-1">{rec.customerName}</span>
            <PanelRightOpen className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400 opacity-0 group-hover/cust:opacity-100 group-hover/cust:text-[#005aab]" />
          </button>
          {compactFocusMode && rec.taxId && (
            <div className="text-[10px] font-mono font-normal text-slate-500 mt-0.5">
              MST: {rec.taxId}
            </div>
          )}
          {rec.note && (
            <div className="text-[10px] font-normal text-slate-500 mt-0.5 line-clamp-1">
              {rec.note}
            </div>
          )}
        </td>
        {!compactFocusMode && (
          <>
            <td
              title={rec.packageName || undefined}
              className="px-2 py-2 2xl:px-2.5 font-medium border-r border-slate-200 text-slate-700 min-w-[110px] max-w-[160px] leading-snug"
            >
              <div className="line-clamp-2">{rec.packageName || '-'}</div>
            </td>
            <td className="px-2 py-2 2xl:px-2.5 text-right font-medium whitespace-nowrap border-r border-slate-200 tabular-nums">
              {formatVND(m.unitFeePreTax)}
            </td>
            <td className="px-1.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
              <InlineNumberCell
                value={m.serviceQty}
                min={1}
                max={100000000}
                step={1}
                formatThousands
                disabled={locked}
                title={
                  locked
                    ? 'Kỳ đã chốt sổ'
                    : 'Nhập số lượng dịch vụ khách hàng sử dụng (VD: 20.000 hoặc 100.000)'
                }
                onCommit={(val) => onInlineFieldUpdate(rec.id, 'serviceQty', val)}
                className="cell-input w-[90px] min-w-[82px] text-center font-semibold tabular-nums"
              />
            </td>
            <td className="px-2 py-2 2xl:px-2.5 text-right font-semibold whitespace-nowrap border-r border-slate-200 tabular-nums">
              {formatVND(m.feePreTax)}
            </td>
          </>
        )}
        <td
          title={`Thuế ${m.taxRatePct}%: ${formatVND(m.serviceTaxAmount)} (Sửa thuế trong bảng chi tiết hoặc Sửa hợp đồng)`}
          className="px-2 py-2 2xl:px-2.5 text-right whitespace-nowrap border-r border-slate-200 tabular-nums"
        >
          <div className="font-bold text-[#005aab]">{formatVND(m.serviceAfterTax)}</div>
          {m.equipFeePreTax > 0 && (
            <div className="text-[10px] font-medium text-slate-500 mt-0.5">
              Gồm TB: {formatVND(m.feeAfterTax)}
            </div>
          )}
        </td>
        {!compactFocusMode && (
          <>
            <td className="px-2 py-2 2xl:px-2.5 text-right font-medium whitespace-nowrap border-r border-slate-200 tabular-nums">
              {formatVND(m.equipFeePreTax)}
            </td>
            <td className="px-2 py-2 text-center font-medium border-r border-slate-200">
              {m.equipQty}
            </td>
          </>
        )}
        <td
          title={
            !canEditInv
              ? 'Kỳ hóa đơn đã chốt sổ'
              : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'
          }
          className="px-1.5 py-2 whitespace-nowrap border-r border-slate-200"
        >
          <InlineDateQuickCell
            isoValue={rec.invoiceDate || ''}
            placeholder="dd/mm/yyyy"
            disabled={!canEditInv}
            title={
              !canEditInv
                ? 'Kỳ hóa đơn đã chốt sổ'
                : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'
            }
            onQuickToday={() => onQuickFillTodayInvoiceDate(rec)}
            onCommit={(val) => onInlineFieldUpdate(rec.id, 'invoiceDate', val)}
            inputClassName="cell-input w-[104px] text-center"
          />
        </td>
        <td className="px-1.5 py-2 whitespace-nowrap border-r border-slate-200">
          <InlineTextCell
            value={rec.invoiceNo || ''}
            placeholder="Nhập số HĐ"
            disabled={!canEditInv}
            title={
              !canEditInv
                ? 'Kỳ hóa đơn đã chốt sổ'
                : 'Nhập trực tiếp số hóa đơn (tự điền ngày xuất HĐ nếu chưa có)'
            }
            onCommit={(val) => onInlineFieldUpdate(rec.id, 'invoiceNo', val)}
            className="cell-input w-[92px] font-mono text-[11px]"
          />
        </td>
        <td
          title={
            !canEditPay
              ? 'Kỳ thanh toán đã chốt sổ'
              : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'
          }
          className="px-1.5 py-2 whitespace-nowrap border-r border-slate-200"
        >
          <InlineDateQuickCell
            isoValue={rec.paymentDate || ''}
            placeholder="dd/mm/yyyy"
            disabled={!canEditPay}
            title={
              !canEditPay
                ? 'Kỳ thanh toán đã chốt sổ'
                : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'
            }
            onQuickToday={() => onQuickFillTodayPaymentDate(rec)}
            onCommit={(val) => onInlineFieldUpdate(rec.id, 'paymentDate', val)}
            inputClassName="cell-input w-[104px] text-center"
          />
        </td>
        <td className="px-2 py-2 text-center whitespace-nowrap border-r border-slate-200">
          <button
            type="button"
            disabled={!canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)}
            onClick={() => onToggleQuickPayment(rec.id)}
            title={
              !canEditPay
                ? 'Kỳ thanh toán đã chốt sổ'
                : m.isPaid
                  ? 'Nhấn để chuyển về Chưa TT'
                  : selectedPeriod !== 'ALL'
                    ? `Nhấn để xác nhận Đã TT trong T${formatPeriodLabel(selectedPeriod)} (tự tính Hoa hồng)`
                    : 'Nhấn để xác nhận Đã TT hôm nay'
            }
            className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
              !canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)
                ? 'bg-slate-100 text-slate-400 border border-dashed border-slate-300 cursor-not-allowed'
                : m.isPaid
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-300 cursor-pointer'
            }`}
          >
            {m.isPaid ? 'Đã TT' : 'Chưa TT'}
          </button>
        </td>
        {!compactFocusMode && (
          <>
            <td className="px-2.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
              {!rInfo.hasCycle ? (
                <span className="text-[11px] text-slate-400">Không TH</span>
              ) : rInfo.status === 'EXPIRED' ? (
                <div className="inline-flex flex-col items-center">
                  <span className="text-[10.5px] font-semibold text-rose-700">
                    Hết hạn ({Math.abs(rInfo.daysLeft ?? 0)}n)
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5">{rInfo.expiryVN}</span>
                </div>
              ) : rInfo.status === 'EXPIRING_60' ? (
                <div className="inline-flex flex-col items-center">
                  <span className="text-[10.5px] font-semibold text-amber-700">
                    Còn {rInfo.daysLeft} ngày
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5">{rInfo.expiryVN}</span>
                </div>
              ) : (
                <div className="inline-flex flex-col items-center">
                  <span className="text-[10.5px] font-medium text-emerald-700">
                    {rec.cycleMonths}T · Còn {rInfo.daysLeft}n
                  </span>
                  <span className="text-[10px] text-slate-500 mt-0.5">{rInfo.expiryVN}</span>
                </div>
              )}
            </td>
            <td className="px-1.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
              <InlineNumberCell
                value={Number(rec.unitSalaryPct) || 0}
                disabled={locked}
                onCommit={(val) => onInlineFieldUpdate(rec.id, 'unitSalaryPct', val)}
                className="cell-input w-[44px] text-center font-semibold"
              />
            </td>
          </>
        )}
        <td className="px-2 py-2 2xl:px-2.5 text-right font-semibold whitespace-nowrap border-r border-slate-200">
          {formatVND(m.unitSalaryAmount)}
        </td>
        {!compactFocusMode && (
          <td className="px-1.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
            <InlineNumberCell
              value={Number(rec.commissionPct) || 0}
              disabled={locked}
              onCommit={(val) => onInlineFieldUpdate(rec.id, 'commissionPct', val)}
              className="cell-input w-[44px] text-center font-semibold"
            />
          </td>
        )}
        <td className="px-2 py-2 2xl:px-2.5 text-right font-semibold whitespace-nowrap border-r border-slate-200">
          {formatVND(m.commissionAmount)}
        </td>
        <td className="px-2 py-2 text-center whitespace-nowrap">
          <div className="inline-flex items-center justify-center gap-1">
            <button
              type="button"
              onClick={() => onOpenNotice(rec)}
              title="Xuất Giấy báo phí / Đề nghị thanh toán A4"
              className="p-1.5 rounded-md bg-white hover:bg-[#005aab] text-[#005aab] hover:text-white border border-slate-200 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenWordExport(rec)}
              title="Xuất Hợp đồng / Biên bản bàn giao Word (.docx)"
              className="p-1.5 rounded-md bg-white hover:bg-indigo-600 text-indigo-700 hover:text-white border border-slate-200 cursor-pointer"
            >
              <FileSignature className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onOpenAttachments(rec)}
              title={
                (rec.attachments?.length || 0) > 0
                  ? `Xem / quản lý ${rec.attachments?.length} chứng từ (UNC)`
                  : 'Đính kèm ảnh chuyển khoản (UNC) / chứng từ'
              }
              className={`inline-flex items-center gap-0.5 p-1.5 rounded-md border cursor-pointer ${
                (rec.attachments?.length || 0) > 0
                  ? 'bg-white hover:bg-[#005aab] text-[#005aab] hover:text-white border-slate-200'
                  : 'bg-white hover:bg-slate-100 text-slate-500 border-slate-200'
              }`}
            >
              <Paperclip className="w-3.5 h-3.5" />
              {(rec.attachments?.length || 0) > 0 && (
                <span className="text-[10px] font-bold tabular-nums">
                  {rec.attachments?.length}
                </span>
              )}
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => onDeleteRecord(rec)}
              className="p-1.5 rounded-md bg-white hover:bg-red-600 text-red-600 hover:text-white border border-slate-200 cursor-pointer disabled:opacity-40"
              title="Xóa hợp đồng"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </td>
      </tr>
    );
  }
);

export interface ContractCardItemProps {
  rec: ContractRecord;
  index: number;
  selectedPeriod: string;
  lockedPeriods: Record<string, boolean>;
  customerPhone: string;
  customerGeo?: { lat?: number; lng?: number; note?: string };
  isExpanded: boolean;
  onOpenEditModal: (rec: ContractRecord) => void;
  onOpenDetailDrawer: (recordId: string) => void;
  onInlineFieldUpdate: (
    recordId: string,
    field: keyof ContractRecord,
    rawValue: string
  ) => void;
  onQuickFillTodayPaymentDate: (rec: ContractRecord) => string | void;
  onToggleQuickPayment: (recordId: string) => void;
  onPaymentCodeClick: (rec: ContractRecord) => void;
  onToggleExpand: (recordId: string) => void;
  onOpenNotice: (rec: ContractRecord) => void;
  onOpenWordExport: (rec: ContractRecord) => void;
  onOpenAttachments: (rec: ContractRecord) => void;
  onDeleteRecord: (rec: ContractRecord) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const ContractCardItem: React.FC<ContractCardItemProps> = memo(
  ({
    rec,
    index,
    selectedPeriod,
    lockedPeriods,
    customerPhone,
    customerGeo,
    isExpanded,
    onOpenEditModal,
    onOpenDetailDrawer,
    onInlineFieldUpdate,
    onQuickFillTodayPaymentDate,
    onToggleQuickPayment,
    onPaymentCodeClick,
    onToggleExpand,
    onOpenNotice,
    onOpenWordExport,
    onOpenAttachments,
    onDeleteRecord,
    showToast,
  }) => {
    const m = computeRecordMetrics(rec, selectedPeriod);
    const locked = isRecordLocked(rec, lockedPeriods);
    const canEditInv = canEditInvoiceDate(rec, lockedPeriods);
    const canEditPay = canEditPaymentDate(rec, lockedPeriods);
    const originMonth = getRecordOriginMonth(rec);
    const recServices = parseRecordServices(rec);
    const rInfo = computeRenewalInfo(rec);
    const hasInvoiceNo = Boolean(rec.invoiceNo && rec.invoiceNo.trim());
    const hasPaymentCode = Boolean(rec.paymentCode && rec.paymentCode.trim());
    const telHref = customerPhone ? `tel:${customerPhone.replace(/[^\d+]/g, '')}` : '';
    const effectiveLat = hasValidCoordinates(rec.customerLat, rec.customerLng)
      ? rec.customerLat
      : hasValidCoordinates(customerGeo?.lat, customerGeo?.lng)
        ? customerGeo?.lat
        : undefined;
    const effectiveLng = hasValidCoordinates(rec.customerLat, rec.customerLng)
      ? rec.customerLng
      : hasValidCoordinates(customerGeo?.lat, customerGeo?.lng)
        ? customerGeo?.lng
        : undefined;
    const hasGeo = hasValidCoordinates(effectiveLat, effectiveLng);
    const serviceSummary =
      recServices.length > 1
        ? `${recServices[0]} +${recServices.length - 1}`
        : recServices[0] || 'Chưa chọn dịch vụ';

    return (
      <div
        className={`mobile-contract-card studio-card-item p-3 sm:p-3.5 border space-y-2.5 h-full ${m.cardClass}`}
      >
        {/* Compact Header Row: Meta + Customer Name + Amount */}
        <div className="flex items-start justify-between gap-2 font-sans tabular-nums">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
              <button
                type="button"
                onClick={() => onOpenEditModal(rec)}
                title={locked ? 'Kỳ đã chốt sổ' : 'Chạm để mở chỉnh sửa'}
                className="font-mono font-semibold text-slate-700 hover:text-[#005aab] cursor-pointer"
              >
                #{index + 1}
              </button>
              <span>·</span>
              <span className="font-medium text-slate-700">
                {formatDateVN(rec.contractDate)}
              </span>
              <span>·</span>
              <span
                className={`font-semibold ${getRecordStatusTextClass(
                  m.hasInvoiceDate,
                  m.isPaid
                )}`}
              >
                {m.statusLabel}
              </span>
              {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_UNPAID' && (
                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                  Tồn từ T{formatPeriodLabel(originMonth)}
                </span>
              )}
              {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_PAID_NOW' && (
                <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-semibold">
                  Thu từ T{formatPeriodLabel(m.invoiceMonth || m.contractMonth)} · HH
                </span>
              )}
              {locked && <Lock className="w-3 h-3 text-slate-400" />}
            </div>

            <button
              type="button"
              onClick={() => onOpenDetailDrawer(rec.id)}
              title="Mở bảng chi tiết hợp đồng"
              className="text-left block w-full text-[13.5px] font-bold text-slate-900 hover:text-[#005aab] mt-0.5 leading-snug cursor-pointer"
            >
              {rec.customerName}
            </button>

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
              <span className="truncate">
                {serviceSummary}
                {rec.taxId ? ` · MST ${rec.taxId}` : ''}
              </span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="font-bold text-[13.5px] text-[#005aab] leading-tight">
              {formatVND(m.serviceAfterTax)}
            </div>
            <div className="text-[10.5px] font-semibold text-emerald-700 mt-0.5">
              TN: {formatVND(m.netIncomeAmount)}
            </div>
          </div>
        </div>

        {/* Inline Quick Edit on pending cards; clean 1-line metadata strip on paid/locked cards */}
        {!m.isPaid && !locked ? (
          <div className="mobile-touch-form grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px] tabular-nums">
            <div>
              <div className="text-[10.5px] font-medium text-slate-500 mb-0.5">Số hóa đơn</div>
              <InlineTextCell
                value={rec.invoiceNo || ''}
                placeholder="Nhập số HĐ"
                disabled={!canEditInv}
                onCommit={(val) => onInlineFieldUpdate(rec.id, 'invoiceNo', val)}
                className="cell-input w-full h-9 sm:h-8 px-2 font-mono text-[13px] sm:text-[11.5px] bg-white border border-slate-200 rounded-lg"
              />
            </div>
            <div>
              <div className="flex items-center justify-between gap-1 mb-0.5">
                <span className="text-[10.5px] font-medium text-slate-500 truncate">Ngày TT</span>
                {canEditPay && (
                  <button
                    type="button"
                    onClick={() => onQuickFillTodayPaymentDate(rec)}
                    className="text-[10.5px] font-semibold text-emerald-700 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Hôm nay
                  </button>
                )}
              </div>
              <InlineDateQuickCell
                isoValue={rec.paymentDate || ''}
                placeholder="dd/mm/yyyy"
                disabled={!canEditPay}
                onQuickToday={() => onQuickFillTodayPaymentDate(rec)}
                onCommit={(val) => onInlineFieldUpdate(rec.id, 'paymentDate', val)}
                inputClassName="cell-input w-full h-9 sm:h-8 px-2 text-[13px] sm:text-[11.5px] bg-white border border-slate-200 rounded-lg"
              />
            </div>
          </div>
        ) : (
          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 tabular-nums">
            <span>
              Số HĐ:{' '}
              <strong className="font-mono font-semibold text-slate-700">
                {rec.invoiceNo || '—'}
              </strong>
            </span>
            {rec.invoiceDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>XHĐ: {formatDateVN(rec.invoiceDate)}</span>
              </>
            )}
            {rec.paymentDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 font-semibold">
                  TT: {formatDateVN(rec.paymentDate)}
                </span>
              </>
            )}
          </div>
        )}

        {/* 1-Tap Field Action Bar: Đã thu | VietQR | Gọi | Thêm */}
        <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={!canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)}
            onClick={() => onToggleQuickPayment(rec.id)}
            className={`min-h-[42px] sm:min-h-[38px] px-1.5 rounded-lg text-[11.5px] sm:text-[11px] font-bold inline-flex items-center justify-center gap-1 ${
              !canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)
                ? 'bg-slate-100 text-slate-400 border border-dashed border-slate-300 cursor-not-allowed'
                : m.isPaid
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-300 cursor-pointer'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{m.isPaid ? 'Đã thu' : 'Thu tiền'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!hasPaymentCode || !hasInvoiceNo) {
                showToast(
                  !hasPaymentCode
                    ? 'Hợp đồng chưa có Mã thanh toán để tạo mã VietQR.'
                    : 'Vui lòng nhập Số hóa đơn ở ô trên để mở mã VietQR.',
                  'warning'
                );
                return;
              }
              onPaymentCodeClick(rec);
            }}
            className={`min-h-[42px] sm:min-h-[38px] px-1.5 rounded-lg border text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
              hasPaymentCode && hasInvoiceNo && !m.isPaid
                ? 'bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border-blue-200'
                : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            <QrCode className="w-3.5 h-3.5 shrink-0" />
            <span>VietQR</span>
          </button>

          {telHref ? (
            <a
              href={telHref}
              title={`Gọi khách hàng: ${customerPhone}`}
              className="min-h-[42px] sm:min-h-[38px] px-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>Gọi</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={() => {
                showToast('Khách hàng chưa lưu SĐT. Đang mở chỉnh sửa để bổ sung SĐT.', 'info');
                onOpenEditModal(rec);
              }}
              className="min-h-[42px] sm:min-h-[38px] px-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-500 border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
            >
              <Phone className="w-3.5 h-3.5 shrink-0" />
              <span>Gọi</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleExpand(rec.id)}
            aria-expanded={isExpanded}
            className="min-h-[42px] sm:min-h-[38px] px-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <span>{isExpanded ? 'Gọn' : 'Thêm'}</span>
            {isExpanded ? (
              <ChevronUp className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>
        </div>

        {/* Expandable Full Details & Secondary Document Actions */}
        {isExpanded && (
          <div className="pt-2.5 border-t border-slate-100 text-[11px] tabular-nums space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-[10px] text-slate-500">
                  Trước thuế (SL: {formatQtyVN(m.serviceQty)})
                </div>
                <div className="font-semibold text-slate-800">{formatVND(m.feePreTax)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Mã thanh toán</div>
                <div className="font-mono font-medium text-slate-800 truncate">
                  {rec.paymentCode || '-'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Ngày xuất HĐ</div>
                <div className="font-medium text-slate-800">
                  {rec.invoiceDate ? formatDateVN(rec.invoiceDate) : 'Chưa xuất HĐ'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Chu kỳ / Hết hạn</div>
                <div className="font-medium text-slate-800">
                  {rInfo.hasCycle ? `${rec.cycleMonths}T · ${rInfo.expiryVN}` : 'Không thời hạn'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">SĐT liên hệ</div>
                <div className="font-medium text-slate-800">{customerPhone || 'Chưa lưu'}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Hồ sơ</div>
                <div className="font-medium text-slate-800">{rec.docStatus || 'Đủ hồ sơ'}</div>
              </div>
            </div>

            {(rec.serviceSerial?.trim() || rec.serviceAccount?.trim()) && (
              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-slate-100 text-[11px]">
                <div className="flex items-center gap-1.5 min-w-0 text-slate-700">
                  <KeyRound className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                  <span className="truncate font-mono">
                    {[
                      rec.serviceSerial?.trim() ? `SN: ${rec.serviceSerial.trim()}` : '',
                      rec.serviceAccount?.trim() ? `TK: ${rec.serviceAccount.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const txt = [
                      rec.serviceSerial?.trim() ? `Serial: ${rec.serviceSerial.trim()}` : '',
                      rec.serviceAccount?.trim() ? `Tài khoản: ${rec.serviceAccount.trim()}` : '',
                      rec.servicePassword?.trim() ? `Mật khẩu: ${rec.servicePassword.trim()}` : '',
                      rec.servicePortalUrl?.trim() ? `Cổng DV: ${rec.servicePortalUrl.trim()}` : '',
                    ]
                      .filter(Boolean)
                      .join('\n');
                    try {
                      await navigator.clipboard.writeText(txt);
                      showToast('Đã copy thông tin Token & Tài khoản bàn giao.', 'success');
                    } catch {
                      showToast('Không copy tự động được — hãy mở chi tiết hợp đồng.', 'warning');
                    }
                  }}
                  className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-[#005aab] border border-sky-200 text-[10.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy bàn giao</span>
                </button>
              </div>
            )}

            {rec.note && (
              <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                Ghi chú: {rec.note}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100">
              {hasGeo && (
                <a
                  href={buildGoogleMapsNavUrl(effectiveLat, effectiveLng)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={
                    rec.customerLocationNote || customerGeo?.note || 'Chỉ đường đến khách hàng'
                  }
                  className="min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg sm:rounded-md bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white border border-emerald-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 transition"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Chỉ đường</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => onOpenNotice(rec)}
                className="min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg sm:rounded-md bg-white text-[#005aab] hover:bg-blue-50 border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Giấy báo phí</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenWordExport(rec)}
                className="min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg sm:rounded-md bg-white text-indigo-700 hover:bg-indigo-50 border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <FileSignature className="w-3.5 h-3.5" />
                <span>Word HĐ</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenAttachments(rec)}
                className="min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg sm:rounded-md bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>UNC ({rec.attachments?.length || 0})</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenEditModal(rec)}
                className="min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 rounded-lg sm:rounded-md bg-white text-slate-700 hover:text-[#005aab] border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Sửa</span>
              </button>
              {!locked && (
                <button
                  type="button"
                  onClick={() => onDeleteRecord(rec)}
                  aria-label="Xóa hợp đồng"
                  className="min-h-[38px] sm:min-h-0 sm:h-8 px-2.5 sm:px-2 rounded-lg sm:rounded-md bg-white text-red-600 hover:bg-red-50 border border-slate-200 text-[11.5px] sm:text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);
