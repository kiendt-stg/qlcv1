import React, { useEffect, useState } from 'react';
import { Lock, Paperclip, Save, X } from 'lucide-react';
import { ContractAttachment, ContractRecord, ToastType } from '../types';
import { AttachmentsEditor } from './AttachmentsEditor';

interface RecordAttachmentsModalProps {
  open: boolean;
  record: ContractRecord | null;
  allRecords: ContractRecord[];
  isLocked: boolean;
  onClose: () => void;
  onSaveAttachments: (recordId: string, attachments: ContractAttachment[]) => Promise<void>;
  onLinkCustomer?: (payload: {
    customerName: string;
    taxId: string;
    attachments: ContractAttachment[];
  }) => Promise<void> | void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const RecordAttachmentsModal: React.FC<RecordAttachmentsModalProps> = ({
  open,
  record,
  allRecords,
  isLocked,
  onClose,
  onSaveAttachments,
  onLinkCustomer,
  showToast,
}) => {
  const [items, setItems] = useState<ContractAttachment[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !record) return;
    setItems(Array.isArray(record.attachments) ? record.attachments : []);
  }, [open, record]);

  if (!open || !record) return null;

  const handleSave = async () => {
    if (isLocked) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onSaveAttachments(record.id, items);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[94] flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-4 sm:p-6 border border-slate-200 my-2 sm:my-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Paperclip className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base font-extrabold text-slate-900 truncate">
                Chứng Từ & Ảnh Chuyển Khoản (UNC)
              </h3>
              <p className="text-xs text-slate-500 truncate">
                {record.customerName} · Mã TT: <strong>{record.paymentCode || '-'}</strong>
                {record.invoiceNo ? ` · Số HĐ: ${record.invoiceNo}` : ''}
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

        {isLocked && (
          <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Hợp đồng thuộc kỳ đã Chốt sổ: chỉ xem và tải về chứng từ.</span>
          </div>
        )}

        <AttachmentsEditor
          attachments={items}
          allRecords={allRecords}
          currentRecordId={record.id}
          readOnly={isLocked}
          defaultCustomerName={record.customerName || ''}
          defaultTaxId={record.taxId || ''}
          onLinkCustomer={onLinkCustomer}
          onChange={setItems}
          showToast={showToast}
        />

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
          {!isLocked && (
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Đang lưu...' : 'Lưu chứng từ'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
