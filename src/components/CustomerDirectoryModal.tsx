import React, { useMemo, useState } from 'react';
import {
  Camera,
  Contact,
  Copy,
  FilePlus2,
  Paperclip,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { copyTextValue } from '../utils/ocr';
import {
  ContractAttachment,
  ContractRecord,
  CustomerDirectoryItem,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import { buildCustomerDirectory } from '../utils/formatters';
import { AttachmentsEditor } from './AttachmentsEditor';

interface CustomerDirectoryModalProps {
  open: boolean;
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  onClose: () => void;
  onSaveCustomer: (payload: {
    customerName: string;
    taxId: string;
    customerAddress?: string;
    representativeName?: string;
    representativeTitle?: string;
    representativeIdCard?: string;
    representativeIdDate?: string;
    representativeIdPlace?: string;
    customerPhone?: string;
    customerEmail?: string;
    attachments: ContractAttachment[];
  }) => Promise<void>;
  onDeleteSavedCustomer: (customerId: string) => Promise<void>;
  onCreateContractFromCustomer: (item: CustomerDirectoryItem) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const CustomerDirectoryModal: React.FC<CustomerDirectoryModalProps> = ({
  open,
  records,
  savedCustomers,
  onClose,
  onSaveCustomer,
  onDeleteSavedCustomer,
  onCreateContractFromCustomer,
  showToast,
}) => {
  const [searchKw, setSearchKw] = useState('');
  const [showAddPanel, setShowAddPanel] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [draftTaxId, setDraftTaxId] = useState('');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftRepName, setDraftRepName] = useState('');
  const [draftRepTitle, setDraftRepTitle] = useState('');
  const [draftRepIdCard, setDraftRepIdCard] = useState('');
  const [draftRepIdDate, setDraftRepIdDate] = useState('');
  const [draftRepIdPlace, setDraftRepIdPlace] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<ContractAttachment[]>([]);
  const [saving, setSaving] = useState(false);

  const directory = useMemo(
    () => buildCustomerDirectory(records, savedCustomers),
    [records, savedCustomers]
  );

  const filteredList = useMemo(() => {
    const kw = searchKw.trim().toLowerCase();
    if (!kw) return directory;
    return directory.filter(
      (c) =>
        c.customerName.toLowerCase().includes(kw) ||
        c.taxId.toLowerCase().includes(kw) ||
        (c.customerAddress || '').toLowerCase().includes(kw) ||
        (c.representativeName || '').toLowerCase().includes(kw) ||
        c.lastServices.some((s) => s.toLowerCase().includes(kw))
    );
  }, [directory, searchKw]);

  if (!open) return null;

  const handleSaveNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = draftName.trim();
    const cleanTax = draftTaxId.trim();
    if (!cleanName && !cleanTax) {
      showToast('Vui lòng nhập Tên khách hàng hoặc Mã số thuế.', 'warning');
      return;
    }
    setSaving(true);
    try {
      await onSaveCustomer({
        customerName: cleanName || cleanTax,
        taxId: cleanTax,
        customerAddress: draftAddress.trim() || undefined,
        representativeName: draftRepName.trim() || undefined,
        representativeTitle: draftRepTitle.trim() || undefined,
        representativeIdCard: draftRepIdCard.trim() || undefined,
        representativeIdDate: draftRepIdDate.trim() || undefined,
        representativeIdPlace: draftRepIdPlace.trim() || undefined,
        customerPhone: draftPhone.trim() || undefined,
        attachments: draftAttachments,
      });
      setDraftName('');
      setDraftTaxId('');
      setDraftAddress('');
      setDraftRepName('');
      setDraftRepTitle('');
      setDraftRepIdCard('');
      setDraftRepIdDate('');
      setDraftRepIdPlace('');
      setDraftPhone('');
      setDraftAttachments([]);
      setShowAddPanel(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[92] flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full p-4 sm:p-6 border border-slate-200 my-2 sm:my-auto space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <Contact className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-slate-900">
                  Danh Mục Khách Hàng
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[11px] font-bold tabular-nums">
                  {directory.length} khách hàng
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Quét ĐKKD / CCCD / UNC để lưu MST, Địa chỉ, Người đại diện và tạo hợp đồng nhanh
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

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchKw}
              onChange={(e) => setSearchKw(e.target.value)}
              placeholder="Tìm tên khách hàng, MST / CCCD, địa chỉ..."
              className="w-full h-10 sm:h-9 pl-9 pr-8 rounded-xl border border-slate-300 bg-slate-50 text-xs"
            />
            {searchKw && (
              <button
                type="button"
                onClick={() => setSearchKw('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAddPanel((v) => !v)}
            className="h-10 sm:h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer shrink-0"
          >
            {showAddPanel ? (
              <>
                <X className="w-4 h-4" />
                <span>Đóng khung thêm</span>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4" />
                <span>Chụp ĐKKD / Thêm KH</span>
              </>
            )}
          </button>
        </div>

        {showAddPanel && (
          <form
            onSubmit={(e) => void handleSaveNew(e)}
            className="p-3.5 rounded-2xl bg-blue-50/75 border border-blue-200 space-y-3"
          >
            <div className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-blue-600" />
              <span>Chụp / Up ảnh ĐKKD · CCCD &amp; Tự động bóc tách thông tin</span>
            </div>

            <AttachmentsEditor
              attachments={draftAttachments}
              allRecords={records}
              defaultCustomerName={draftName}
              defaultTaxId={draftTaxId}
              onExtractedCustomer={(info) => {
                if (info.customerName) setDraftName(info.customerName);
                if (info.taxId) setDraftTaxId(info.taxId);
                if (info.address) setDraftAddress(info.address);
                if (info.representativeName) setDraftRepName(info.representativeName);
                if (info.representativeTitle) setDraftRepTitle(info.representativeTitle);
                if (info.representativeIdCard) setDraftRepIdCard(info.representativeIdCard);
                if (info.representativeIdDate) {
                  const m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(
                    info.representativeIdDate.trim()
                  );
                  setDraftRepIdDate(
                    m
                      ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
                      : info.representativeIdDate
                  );
                }
                if (info.representativeIdPlace) setDraftRepIdPlace(info.representativeIdPlace);
                if (info.phone) setDraftPhone(info.phone);
              }}
              onChange={setDraftAttachments}
              showToast={showToast}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Tên khách hàng / Đơn vị <span className="text-red-500">*</span>
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    placeholder="Tự đọc từ ảnh hoặc nhập tên..."
                    className="w-full h-9 pl-3 pr-8 rounded-xl border border-slate-300 bg-white text-xs font-medium"
                  />
                  {draftName.trim() && (
                    <button
                      type="button"
                      title="Copy Tên khách hàng"
                      onClick={async () => {
                        if (await copyTextValue(draftName)) {
                          showToast('Đã copy Tên khách hàng.', 'success');
                        }
                      }}
                      className="absolute right-2 p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Mã số thuế / Số CCCD
                </label>
                <div className="relative flex items-center">
                  <input
                    type="text"
                    value={draftTaxId}
                    onChange={(e) => setDraftTaxId(e.target.value)}
                    placeholder="Tự đọc từ ảnh hoặc nhập MST / CCCD..."
                    className="w-full h-9 pl-3 pr-8 rounded-xl border border-slate-300 bg-white text-xs font-mono"
                  />
                  {draftTaxId.trim() && (
                    <button
                      type="button"
                      title="Copy Mã số thuế"
                      onClick={async () => {
                        if (await copyTextValue(draftTaxId)) {
                          showToast('Đã copy Mã số thuế.', 'success');
                        }
                      }}
                      className="absolute right-2 p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Địa chỉ trụ sở / Thường trú (dùng cho Hợp đồng Word)
                </label>
                <input
                  type="text"
                  value={draftAddress}
                  onChange={(e) => setDraftAddress(e.target.value)}
                  placeholder="Tự đọc từ ĐKKD / CCCD hoặc nhập địa chỉ..."
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Người đại diện pháp luật
                </label>
                <input
                  type="text"
                  value={draftRepName}
                  onChange={(e) => setDraftRepName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Chức vụ
                  </label>
                  <input
                    type="text"
                    value={draftRepTitle}
                    onChange={(e) => setDraftRepTitle(e.target.value)}
                    placeholder="Giám đốc"
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    SĐT liên hệ
                  </label>
                  <input
                    type="text"
                    value={draftPhone}
                    onChange={(e) => setDraftPhone(e.target.value)}
                    placeholder="091..."
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Số CCCD người đại diện
                </label>
                <input
                  type="text"
                  value={draftRepIdCard}
                  onChange={(e) => setDraftRepIdCard(e.target.value)}
                  placeholder="094090013236"
                  className="w-full h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-mono tabular-nums"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Ngày cấp CCCD
                  </label>
                  <input
                    type="date"
                    value={/^\d{4}-\d{2}-\d{2}$/.test(draftRepIdDate) ? draftRepIdDate : ''}
                    onChange={(e) => setDraftRepIdDate(e.target.value)}
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Nơi cấp CCCD
                  </label>
                  <input
                    type="text"
                    value={draftRepIdPlace}
                    onChange={(e) => setDraftRepIdPlace(e.target.value)}
                    placeholder="Cục CSQLHC về TTXH"
                    className="w-full h-9 px-2.5 rounded-xl border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddPanel(false)}
                className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-60"
              >
                {saving ? 'Đang lưu...' : 'Lưu vào Danh mục KH'}
              </button>
            </div>
          </form>
        )}

        <div className="max-h-[55vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {filteredList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Chưa có khách hàng nào trong danh mục khớp tìm kiếm.
            </div>
          ) : (
            filteredList.map((item, idx) => (
              <div
                key={item.id || `${item.taxId}-${item.customerName}-${idx}`}
                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/80 transition"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-bold text-slate-900">
                      {item.customerName || '(Chưa đặt tên)'}
                    </span>
                    {item.taxId && (
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 border border-blue-200/80 text-[11px] font-bold font-mono">
                        MST: {item.taxId}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/80 text-[10px] font-bold">
                      {item.contractCount > 0 ? `${item.contractCount} HĐ` : 'Mới lưu'}
                    </span>
                    {item.savedAttachments && item.savedAttachments.length > 0 && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                        <Paperclip className="w-3 h-3" />
                        <span>{item.savedAttachments.length} ảnh/file</span>
                      </span>
                    )}
                  </div>

                  {(item.representativeName || item.customerAddress) && (
                    <div className="text-[11px] text-slate-600 truncate">
                      {[
                        item.representativeName
                          ? `ĐD: ${item.representativeName}${
                              item.representativeTitle ? ` (${item.representativeTitle})` : ''
                            }`
                          : '',
                        item.representativeIdCard ? `CCCD: ${item.representativeIdCard}` : '',
                        item.customerPhone ? `ĐT: ${item.customerPhone}` : '',
                        item.customerAddress || '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  )}

                  {item.lastServices.length > 0 && (
                    <div className="text-[11px] text-slate-500 truncate">
                      Dịch vụ gần nhất: {item.lastServices.join(', ')}
                    </div>
                  )}

                  {item.savedAttachments && item.savedAttachments.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      {item.savedAttachments.map((att) =>
                        att.kind === 'image' ? (
                          <img
                            key={att.id}
                            src={att.url}
                            alt={att.name}
                            title={att.name}
                            className="w-10 h-10 rounded-lg object-cover border border-slate-200"
                          />
                        ) : (
                          <span
                            key={att.id}
                            className="px-2 py-1 rounded-lg bg-slate-100 border border-slate-200 text-[10px] font-medium text-slate-700 max-w-[140px] truncate"
                          >
                            {att.name}
                          </span>
                        )
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onCreateContractFromCustomer(item)}
                    className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-2xs transition cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Tạo HĐ nhanh</span>
                  </button>
                  {item.fromSavedDirectory && item.id && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSavedCustomer(item.id!)}
                      title="Xóa khỏi danh mục đã lưu"
                      className="h-9 w-9 inline-flex items-center justify-center rounded-xl bg-white hover:bg-red-50 text-red-600 border border-slate-200 hover:border-red-200 transition cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
