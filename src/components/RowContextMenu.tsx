import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Eye,
  FileSignature,
  FileText,
  Paperclip,
  QrCode,
  RotateCcw,
  Trash2,
  UserRoundSearch,
} from 'lucide-react';
import { ContractRecord, RecordMetrics } from '../types';
import { formatVND } from '../utils/formatters';

export interface RowContextMenuState {
  x: number;
  y: number;
  record: ContractRecord;
  metrics: RecordMetrics;
  locked: boolean;
  canEditPayment: boolean;
}

interface RowContextMenuProps {
  menu: RowContextMenuState | null;
  onClose: () => void;
  onTogglePaidToday: (rec: ContractRecord, currentlyPaid: boolean) => void;
  onOpenNotice: (rec: ContractRecord) => void;
  onOpenVietQr: (rec: ContractRecord) => void;
  onOpenCustomer360: (rec: ContractRecord) => void;
  onOpenDetailDrawer: (rec: ContractRecord) => void;
  onOpenWordExport: (rec: ContractRecord) => void;
  onOpenAttachments: (rec: ContractRecord) => void;
  onOpenEditModal: (rec: ContractRecord) => void;
  onDeleteRecord: (rec: ContractRecord) => void;
}

export const RowContextMenu: React.FC<RowContextMenuProps> = ({
  menu,
  onClose,
  onTogglePaidToday,
  onOpenNotice,
  onOpenVietQr,
  onOpenCustomer360,
  onOpenDetailDrawer,
  onOpenWordExport,
  onOpenAttachments,
  onOpenEditModal,
  onDeleteRecord,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const menuWidth = el?.offsetWidth || 260;
    const menuHeight = el?.offsetHeight || 360;
    const margin = 10;

    let left = menu.x;
    let top = menu.y;
    if (left + menuWidth + margin > vw) {
      left = Math.max(margin, vw - menuWidth - margin);
    }
    if (top + menuHeight + margin > vh) {
      top = Math.max(margin, vh - menuHeight - margin);
    }
    setCoords({ left, top });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    const handleScrollOrResize = () => onClose();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const { record, metrics, locked, canEditPayment } = menu;
  const hasInvoiceNo = Boolean(record.invoiceNo && record.invoiceNo.trim());
  const canShowQr = !metrics.isPaid && hasInvoiceNo && Boolean(record.paymentCode && record.paymentCode.trim());
  const attachmentCount = record.attachments?.length || 0;

  const runAction = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Thao tác nhanh cho ${record.customerName}`}
      style={{ left: coords.left, top: coords.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[95] w-[264px] rounded-xl bg-white border border-slate-200/90 shadow-xl py-1.5 text-xs text-slate-700 select-none"
    >
      {/* Compact Header */}
      <div className="px-3 py-2 border-b border-slate-100">
        <div className="font-bold text-slate-900 truncate" title={record.customerName}>
          {record.customerName || 'Khách hàng'}
        </div>
        <div className="flex items-center justify-between gap-2 mt-0.5 text-[11px]">
          <span className="font-mono text-slate-500 truncate">
            {record.taxId || record.paymentCode || 'Chưa có MST'}
          </span>
          <span className="font-bold text-slate-800 tabular-nums shrink-0">
            {formatVND(metrics.feeAfterTax)}
          </span>
        </div>
      </div>

      {/* Primary Payment Action */}
      <div className="py-1 border-b border-slate-100">
        <button
          type="button"
          role="menuitem"
          disabled={!canEditPayment}
          onClick={() => runAction(() => onTogglePaidToday(record, metrics.isPaid))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          {metrics.isPaid ? (
            <>
              <RotateCcw className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              <span className="font-medium text-amber-700">Hủy đánh dấu Đã thu</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span className="font-semibold text-emerald-700">Đánh dấu Đã thu hôm nay</span>
            </>
          )}
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onOpenNotice(record))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
        >
          <FileText className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
          <span className="font-medium">Giấy báo phí / Ảnh Zalo</span>
        </button>

        {canShowQr && (
          <button
            type="button"
            role="menuitem"
            onClick={() => runAction(() => onOpenVietQr(record))}
            className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
          >
            <QrCode className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
            <span className="font-medium">Mã VietQR thanh toán</span>
          </button>
        )}
      </div>

      {/* Inspection & Documents */}
      <div className="py-1 border-b border-slate-100">
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onOpenCustomer360(record))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
        >
          <UserRoundSearch className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="font-medium">Hồ sơ Khách hàng 360°</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onOpenDetailDrawer(record))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
        >
          <Eye className="w-3.5 h-3.5 text-slate-500 shrink-0" />
          <span className="font-medium">Xem chi tiết & Sửa nhanh</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onOpenWordExport(record))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 cursor-pointer transition-colors"
        >
          <FileSignature className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
          <span className="font-medium">Xuất Hợp đồng Word (.docx)</span>
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onOpenAttachments(record))}
          className="w-full px-3 py-1.5 text-left flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer transition-colors"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Paperclip className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="font-medium truncate">Chứng từ đính kèm (UNC)</span>
          </span>
          {attachmentCount > 0 && (
            <span className="text-[10.5px] font-bold text-[#005aab] tabular-nums shrink-0">
              {attachmentCount}
            </span>
          )}
        </button>
      </div>

      {/* Edit & Trash */}
      <div className="pt-1">
        <button
          type="button"
          role="menuitem"
          disabled={locked}
          onClick={() => runAction(() => onOpenEditModal(record))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <Edit3 className="w-3.5 h-3.5 text-slate-600 shrink-0" />
          <span className="font-medium">Chỉnh sửa đầy đủ</span>
        </button>

        <button
          type="button"
          role="menuitem"
          disabled={locked}
          onClick={() => runAction(() => onDeleteRecord(record))}
          className="w-full px-3 py-1.5 text-left flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5 shrink-0" />
          <span className="font-medium">Chuyển vào Thùng rác</span>
        </button>
      </div>
    </div>
  );
};
