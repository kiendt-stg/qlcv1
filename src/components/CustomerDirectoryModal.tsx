import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Contact,
  Copy,
  Crosshair,
  FilePlus2,
  FileSignature,
  Globe,
  Loader2,
  MapPin,
  Navigation,
  Paperclip,
  Pencil,
  Plus,
  QrCode,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { copyTextValue } from '../utils/ocr';
import {
  TaxMatchCheckResult,
  isEnterpriseTaxIdFormat,
  lookupEnterpriseByTaxId,
  verifySingleTaxMatch,
} from '../utils/taxLookup';
import {
  ContractAttachment,
  ContractRecord,
  CustomerDirectoryItem,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import { buildCustomerDirectory } from '../utils/formatters';
import { AttachmentsEditor } from './AttachmentsEditor';
import {
  CCCD_ISSUE_PLACE_SUGGESTIONS,
  DateTextWithPicker,
} from './DateTextWithPicker';
import { QrMultiScanModal } from './QrMultiScanModal';
import { ParsedQrResult } from '../utils/qrScanner';
import {
  buildGoogleMapsNavUrl,
  buildShareLocationText,
  formatCoordinates,
  hasValidCoordinates,
  parseCoordinatesFromInput,
  requestCurrentGpsPosition,
} from '../utils/geoLocation';

export interface SaveCustomerDirectoryPayload {
  id?: string;
  replaceEmptyFields?: boolean;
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
  customerWebsite?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  authorizationDoc?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  customerLat?: number;
  customerLng?: number;
  customerLocationNote?: string;
  onebssCustomerCode?: string;
  note?: string;
  attachments: ContractAttachment[];
}

interface CustomerDirectoryModalProps {
  open: boolean;
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  onClose: () => void;
  onSaveCustomer: (payload: SaveCustomerDirectoryPayload) => Promise<void>;
  onDeleteSavedCustomer: (customerId: string) => Promise<void>;
  onCreateContractFromCustomer: (item: CustomerDirectoryItem) => void;
  onExportDraftContractForCustomer?: (item: CustomerDirectoryItem) => void;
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
  onExportDraftContractForCustomer,
  showToast,
}) => {
  const [searchKw, setSearchKw] = useState('');
  const [showEditorPanel, setShowEditorPanel] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | undefined>(undefined);
  const [editingContractCount, setEditingContractCount] = useState(0);
  const [editingLastServices, setEditingLastServices] = useState<string[]>([]);

  const [draftCategory, setDraftCategory] = useState<'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL'>(
    'INDIVIDUAL_IN_ORG'
  );
  const [draftName, setDraftName] = useState('');
  const [draftTaxId, setDraftTaxId] = useState('');
  const [draftAddress, setDraftAddress] = useState('');
  const [draftRepName, setDraftRepName] = useState('');
  const [draftRepTitle, setDraftRepTitle] = useState('');
  const [draftRepIdCard, setDraftRepIdCard] = useState('');
  const [draftRepIdDate, setDraftRepIdDate] = useState('');
  const [draftRepIdPlace, setDraftRepIdPlace] = useState('');
  const [draftPhone, setDraftPhone] = useState('');
  const [draftEmail, setDraftEmail] = useState('');
  const [draftWebsite, setDraftWebsite] = useState('');
  const [draftBankAccount, setDraftBankAccount] = useState('');
  const [draftBankName, setDraftBankName] = useState('');
  const [draftBizLicense, setDraftBizLicense] = useState('');
  const [draftAuthDoc, setDraftAuthDoc] = useState('');
  const [draftHandoverName, setDraftHandoverName] = useState('');
  const [draftHandoverTitle, setDraftHandoverTitle] = useState('');
  const [draftHandoverIdCard, setDraftHandoverIdCard] = useState('');
  const [draftHandoverIdDate, setDraftHandoverIdDate] = useState('');
  const [draftHandoverPhone, setDraftHandoverPhone] = useState('');
  const [draftHandoverEmail, setDraftHandoverEmail] = useState('');
  const [draftLat, setDraftLat] = useState<number | undefined>(undefined);
  const [draftLng, setDraftLng] = useState<number | undefined>(undefined);
  const [draftLocationNote, setDraftLocationNote] = useState('');
  const [draftGpsInput, setDraftGpsInput] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [qrScanOpen, setQrScanOpen] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [draftAttachments, setDraftAttachments] = useState<ContractAttachment[]>([]);
  const [showExtraDetails, setShowExtraDetails] = useState(false);
  const [saving, setSaving] = useState(false);
  const [taxLookingUp, setTaxLookingUp] = useState(false);
  const [taxLookupSource, setTaxLookupSource] = useState<{
    source?: string;
    status?: string;
  } | null>(null);
  const [dirTaxCheck, setDirTaxCheck] = useState<{
    loading: boolean;
    result: TaxMatchCheckResult | null;
  }>({ loading: false, result: null });

  useEffect(() => {
    if (!open || !showEditorPanel || !isEnterpriseTaxIdFormat(draftTaxId)) {
      setDirTaxCheck({ loading: false, result: null });
      return;
    }
    let cancelled = false;
    setDirTaxCheck((prev) => ({ ...prev, loading: true }));
    const timer = window.setTimeout(() => {
      void verifySingleTaxMatch(draftTaxId, draftName.trim()).then((res) => {
        if (!cancelled) {
          setDirTaxCheck({ loading: false, result: res });
        }
      });
    }, 550);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, showEditorPanel, draftTaxId, draftName]);

  const extraFieldsFilledCount = useMemo(() => {
    const extras = [
      draftBizLicense,
      draftAuthDoc,
      draftWebsite,
      draftBankAccount,
      draftBankName,
      draftHandoverName,
      draftHandoverTitle,
      draftHandoverIdCard,
      draftHandoverIdDate,
      draftHandoverPhone,
      draftHandoverEmail,
      draftNote,
    ];
    return extras.filter((v) => v.trim().length > 0).length;
  }, [
    draftBizLicense,
    draftAuthDoc,
    draftWebsite,
    draftBankAccount,
    draftBankName,
    draftHandoverName,
    draftHandoverTitle,
    draftHandoverIdCard,
    draftHandoverIdDate,
    draftHandoverPhone,
    draftHandoverEmail,
    draftNote,
  ]);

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
        (c.customerPhone || '').toLowerCase().includes(kw) ||
        c.lastServices.some((s) => s.toLowerCase().includes(kw))
    );
  }, [directory, searchKw]);

  if (!open) return null;

  const resetDraftFields = () => {
    setEditingCustomerId(undefined);
    setEditingContractCount(0);
    setEditingLastServices([]);
    setDraftCategory('INDIVIDUAL_IN_ORG');
    setDraftName('');
    setDraftTaxId('');
    setDraftAddress('');
    setDraftRepName('');
    setDraftRepTitle('');
    setDraftRepIdCard('');
    setDraftRepIdDate('');
    setDraftRepIdPlace('');
    setDraftPhone('');
    setDraftEmail('');
    setDraftWebsite('');
    setDraftBankAccount('');
    setDraftBankName('');
    setDraftBizLicense('');
    setDraftAuthDoc('');
    setDraftHandoverName('');
    setDraftHandoverTitle('');
    setDraftHandoverIdCard('');
    setDraftHandoverIdDate('');
    setDraftHandoverPhone('');
    setDraftHandoverEmail('');
    setDraftLat(undefined);
    setDraftLng(undefined);
    setDraftLocationNote('');
    setDraftGpsInput('');
    setDraftNote('');
    setDraftAttachments([]);
    setShowExtraDetails(false);
    setTaxLookupSource(null);
  };

  const openAddPanel = () => {
    resetDraftFields();
    setShowEditorPanel(true);
  };

  const openEditPanel = (item: CustomerDirectoryItem) => {
    setEditingCustomerId(item.id);
    setEditingContractCount(item.contractCount || 0);
    setEditingLastServices(item.lastServices || []);
    setDraftCategory(item.customerCategory || 'INDIVIDUAL_IN_ORG');
    setDraftName(item.customerName || '');
    setDraftTaxId(item.taxId || '');
    setDraftAddress(item.customerAddress || '');
    setDraftRepName(item.representativeName || '');
    setDraftRepTitle(item.representativeTitle || '');
    setDraftRepIdCard(item.representativeIdCard || '');
    setDraftRepIdDate(item.representativeIdDate || '');
    setDraftRepIdPlace(item.representativeIdPlace || '');
    setDraftPhone(item.customerPhone || '');
    setDraftEmail(item.customerEmail || '');
    setDraftWebsite(item.customerWebsite || '');
    setDraftBankAccount(item.customerBankAccount || '');
    setDraftBankName(item.customerBankName || '');
    setDraftBizLicense(item.businessLicenseNo || '');
    setDraftAuthDoc(item.authorizationDoc || '');
    setDraftHandoverName(item.handoverContactName || '');
    setDraftHandoverTitle(item.handoverContactTitle || '');
    setDraftHandoverIdCard(item.handoverContactIdCard || '');
    setDraftHandoverIdDate(item.handoverContactIdDate || '');
    setDraftHandoverPhone(item.handoverContactPhone || '');
    setDraftHandoverEmail(item.handoverContactEmail || '');
    if (hasValidCoordinates(item.customerLat, item.customerLng)) {
      setDraftLat(item.customerLat);
      setDraftLng(item.customerLng);
      setDraftGpsInput(formatCoordinates(item.customerLat, item.customerLng));
    } else {
      setDraftLat(undefined);
      setDraftLng(undefined);
      setDraftGpsInput('');
    }
    setDraftLocationNote(item.customerLocationNote || '');
    setDraftNote(item.note || '');
    setDraftAttachments(item.savedAttachments ? [...item.savedAttachments] : []);
    setShowExtraDetails(
      Boolean(
        item.businessLicenseNo ||
          item.authorizationDoc ||
          item.customerWebsite ||
          item.customerBankAccount ||
          item.customerBankName ||
          item.handoverContactName ||
          item.handoverContactIdCard ||
          item.handoverContactIdDate ||
          item.handoverContactPhone ||
          item.handoverContactEmail ||
          item.note
      )
    );
    setShowEditorPanel(true);
  };

  const buildPayloadFromDraft = (): SaveCustomerDirectoryPayload => {
    const cleanName = draftName.trim();
    const cleanTax = draftTaxId.trim();
    return {
      id: editingCustomerId,
      replaceEmptyFields: Boolean(editingCustomerId),
      customerName: cleanName || cleanTax,
      taxId: cleanTax,
      customerAddress: draftAddress.trim() || undefined,
      representativeName: draftRepName.trim() || undefined,
      representativeTitle: draftRepTitle.trim() || undefined,
      representativeIdCard: draftRepIdCard.trim() || undefined,
      representativeIdDate: draftRepIdDate.trim() || undefined,
      representativeIdPlace: draftRepIdPlace.trim() || undefined,
      customerPhone: draftPhone.trim() || undefined,
      customerEmail: draftEmail.trim() || undefined,
      customerWebsite: draftWebsite.trim() || undefined,
      customerBankAccount: draftBankAccount.trim() || undefined,
      customerBankName: draftBankName.trim() || undefined,
      businessLicenseNo: draftBizLicense.trim() || undefined,
      authorizationDoc: draftAuthDoc.trim() || undefined,
      customerCategory: draftCategory,
      handoverContactName: draftHandoverName.trim() || undefined,
      handoverContactTitle: draftHandoverTitle.trim() || undefined,
      handoverContactIdCard: draftHandoverIdCard.trim() || undefined,
      handoverContactIdDate: draftHandoverIdDate.trim() || undefined,
      handoverContactPhone: draftHandoverPhone.trim() || undefined,
      handoverContactEmail: draftHandoverEmail.trim() || undefined,
      customerLat: hasValidCoordinates(draftLat, draftLng) ? draftLat : undefined,
      customerLng: hasValidCoordinates(draftLat, draftLng) ? draftLng : undefined,
      customerLocationNote: draftLocationNote.trim() || undefined,
      note: draftNote.trim() || undefined,
      attachments: draftAttachments,
    };
  };

  const handleSaveCustomerOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftName.trim() && !draftTaxId.trim()) {
      showToast('Vui lòng nhập Tên khách hàng hoặc Mã số thuế.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayloadFromDraft();
      await onSaveCustomer(payload);
      resetDraftFields();
      setShowEditorPanel(false);
    } finally {
      setSaving(false);
    }
  };

  const handleOnlineTaxLookup = async () => {
    if (taxLookingUp) return;
    if (!draftTaxId.trim()) {
      showToast('Vui lòng nhập Mã số thuế doanh nghiệp cần tra cứu.', 'warning');
      return;
    }
    setTaxLookingUp(true);
    setTaxLookupSource(null);
    try {
      const res = await lookupEnterpriseByTaxId(draftTaxId);
      setDraftTaxId(res.taxId || draftTaxId.trim());
      if (res.customerName) {
        setDraftName(res.customerName);
      }
      if (res.address) {
        setDraftAddress(res.address);
      }
      if (res.representativeName) {
        setDraftRepName((prev) => prev.trim() || res.representativeName || '');
      }
      if (res.businessLicenseNo) {
        setDraftBizLicense((prev) => prev.trim() || res.businessLicenseNo || '');
      }
      if (draftCategory === 'INDIVIDUAL') {
        setDraftCategory('INDIVIDUAL_IN_ORG');
      }
      setTaxLookupSource({ source: res.source, status: res.status });
      const lowerStatus = (res.status || '').toLowerCase();
      if (lowerStatus.includes('ngừng') || lowerStatus.includes('tạm') || lowerStatus.includes('khóa')) {
        showToast(
          `Đã điền "${res.customerName}". Lưu ý trạng thái thuế: ${res.status}`,
          'warning'
        );
      } else {
        showToast(`Đã tra cứu MST ${res.taxId}: ${res.customerName}`, 'success');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không tra cứu được thông tin MST này.',
        'error'
      );
    } finally {
      setTaxLookingUp(false);
    }
  };

  const handleCaptureGps = async () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    try {
      const pos = await requestCurrentGpsPosition();
      setDraftLat(pos.lat);
      setDraftLng(pos.lng);
      setDraftGpsInput(formatCoordinates(pos.lat, pos.lng));
      showToast(
        `Đã ghim tọa độ GPS (${formatCoordinates(pos.lat, pos.lng)} · sai số ~${pos.accuracy}m).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không lấy được vị trí GPS hiện tại.',
        'error'
      );
    } finally {
      setGpsLoading(false);
    }
  };

  const handleQrDecoded = (res: ParsedQrResult) => {
    if (res.kind === 'CCCD') {
      if (res.idCard) setDraftRepIdCard(res.idCard);
      if (res.fullName) setDraftRepName(res.fullName);
      if (res.issueDateISO) setDraftRepIdDate(res.issueDateISO);
      if (!draftRepIdPlace.trim()) {
        setDraftRepIdPlace(res.issuePlace || 'Cục Cảnh sát QLHC về TTXH');
      }
      if (res.address && (!draftAddress.trim() || draftCategory === 'INDIVIDUAL')) {
        setDraftAddress(res.address);
      }
      if (!draftName.trim() && res.fullName) setDraftName(res.fullName);
      if (!draftTaxId.trim() && res.idCard) {
        setDraftTaxId(res.idCard);
        if (!draftName.trim()) setDraftCategory('INDIVIDUAL');
      }
      showToast('Đã quét QR CCCD và điền thông tin — không tốn AI!', 'success');
      return;
    }

    if ((res.kind === 'GPKD_MST' || res.kind === 'EINVOICE') && res.taxId) {
      const nextTax = res.taxId;
      setDraftTaxId(nextTax);
      setDraftBizLicense((prev) => prev.trim() || nextTax);
      if (isEnterpriseTaxIdFormat(nextTax)) {
        setTaxLookingUp(true);
        void lookupEnterpriseByTaxId(nextTax)
          .then((info) => {
            if (info.taxId) setDraftTaxId(info.taxId);
            if (info.customerName) setDraftName(info.customerName);
            if (info.address) setDraftAddress(info.address);
            if (info.representativeName) {
              setDraftRepName((prev) => prev.trim() || info.representativeName || '');
            }
            if (draftCategory === 'INDIVIDUAL') setDraftCategory('INDIVIDUAL_IN_ORG');
            setTaxLookupSource({ source: info.source, status: info.status });
            showToast(`QR MST ${nextTax} → Đã điền: ${info.customerName}`, 'success');
          })
          .catch(() => {
            showToast(`Đã điền MST ${nextTax} từ QR.`, 'info');
          })
          .finally(() => setTaxLookingUp(false));
      } else {
        showToast(`Đã điền MST ${nextTax} từ QR.`, 'success');
      }
      return;
    }

    showToast('Đã đọc mã QR nhưng chưa khớp mẫu CCCD hoặc GPKD/MST.', 'info');
  };

  const handleSaveAndExportDraft = async () => {
    if (!draftName.trim() && !draftTaxId.trim()) {
      showToast('Vui lòng nhập Tên khách hàng hoặc Mã số thuế trước khi xuất hợp đồng.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const payload = buildPayloadFromDraft();
      await onSaveCustomer(payload);
      const item: CustomerDirectoryItem = {
        id: payload.id,
        customerName: payload.customerName,
        taxId: payload.taxId,
        customerAddress: payload.customerAddress,
        representativeName: payload.representativeName,
        representativeTitle: payload.representativeTitle,
        representativeIdCard: payload.representativeIdCard,
        representativeIdDate: payload.representativeIdDate,
        representativeIdPlace: payload.representativeIdPlace,
        customerPhone: payload.customerPhone,
        customerEmail: payload.customerEmail,
        customerWebsite: payload.customerWebsite,
        customerBankAccount: payload.customerBankAccount,
        customerBankName: payload.customerBankName,
        businessLicenseNo: payload.businessLicenseNo,
        authorizationDoc: payload.authorizationDoc,
        customerCategory: payload.customerCategory,
        handoverContactName: payload.handoverContactName,
        handoverContactTitle: payload.handoverContactTitle,
        handoverContactIdCard: payload.handoverContactIdCard,
        handoverContactIdDate: payload.handoverContactIdDate,
        handoverContactPhone: payload.handoverContactPhone,
        handoverContactEmail: payload.handoverContactEmail,
        customerLat: payload.customerLat,
        customerLng: payload.customerLng,
        customerLocationNote: payload.customerLocationNote,
        note: payload.note,
        contractCount: editingContractCount,
        lastDate: new Date().toISOString().slice(0, 10),
        lastServices: editingLastServices,
        savedAttachments: payload.attachments,
        fromSavedDirectory: true,
      };
      resetDraftFields();
      setShowEditorPanel(false);
      if (onExportDraftContractForCustomer) {
        onExportDraftContractForCustomer(item);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[92] flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-4xl w-full p-4 sm:p-6 border border-slate-200 my-2 sm:my-auto space-y-4"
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
                Sửa đầy đủ hồ sơ Bên A, xuất nhanh hợp đồng mẫu đi ký trước khi tạo công việc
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
              placeholder="Tìm tên khách hàng, MST / CCCD, SĐT, địa chỉ..."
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

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (showEditorPanel) {
                  resetDraftFields();
                  setShowEditorPanel(false);
                } else {
                  openAddPanel();
                }
              }}
              className="h-10 sm:h-9 px-3.5 rounded-xl bg-[#005aab] hover:bg-[#004687] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              {showEditorPanel ? (
                <>
                  <X className="w-4 h-4" />
                  <span>Đóng khung chỉnh sửa</span>
                </>
              ) : (
                <>
                  <Camera className="w-4 h-4" />
                  <span>Chụp ĐKKD / Thêm KH</span>
                </>
              )}
            </button>
          </div>
        </div>

        {showEditorPanel && (
          <form
            onSubmit={(e) => void handleSaveCustomerOnly(e)}
            className="rounded-xl bg-slate-50/75 border border-slate-200 overflow-hidden"
          >
            {/* Sticky Editor Top Bar */}
            <div className="px-3.5 py-2.5 bg-white border-b border-slate-200 flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                {editingCustomerId || draftName || draftTaxId ? (
                  <Pencil className="w-3.5 h-3.5 text-[#005aab]" />
                ) : (
                  <Plus className="w-3.5 h-3.5 text-[#005aab]" />
                )}
                <span>
                  {editingCustomerId
                    ? 'Chỉnh sửa hồ sơ Khách hàng (Bên A)'
                    : 'Thêm mới / Bổ sung hồ sơ Khách hàng'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setQrScanOpen(true)}
                  className="h-7 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Quét QR CCCD / GPKD</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetDraftFields();
                    setShowEditorPanel(false);
                  }}
                  className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Thu gọn
                </button>
              </div>
            </div>

            {/* Scrollable Organized Sections */}
            <div className="p-3.5 space-y-3 max-h-[58vh] overflow-y-auto">
              {/* Quét / Đính kèm GPKD / CCCD */}
              <AttachmentsEditor
                attachments={draftAttachments}
                allRecords={records}
                defaultCustomerName={draftName}
                defaultTaxId={draftTaxId}
                onExtractedCustomer={(info) => {
                  const isCccdForExistingOrg =
                    info.docType === 'CCCD' &&
                    draftTaxId.trim().length > 0 &&
                    draftName.trim().length > 0 &&
                    draftTaxId.trim() !== info.taxId;

                  if (!isCccdForExistingOrg && info.customerName) {
                    setDraftName((prev) => prev.trim() || info.customerName);
                  }
                  if (!isCccdForExistingOrg && info.taxId) {
                    setDraftTaxId((prev) => prev.trim() || info.taxId);
                  }
                  if (!isCccdForExistingOrg && info.address) {
                    setDraftAddress((prev) => prev.trim() || info.address || '');
                  }
                  const isPureIndividualCccd =
                    info.docType === 'CCCD' &&
                    !isCccdForExistingOrg &&
                    (!info.representativeIdCard || !info.taxId || info.representativeIdCard === info.taxId);
                  if (isPureIndividualCccd) {
                    setDraftCategory('INDIVIDUAL');
                  } else if (info.docType === 'DKKD') {
                    setDraftCategory('INDIVIDUAL_IN_ORG');
                  }
                  if (info.representativeName) {
                    setDraftRepName((prev) => prev.trim() || info.representativeName || '');
                  }
                  if (info.representativeTitle) {
                    setDraftRepTitle((prev) => prev.trim() || info.representativeTitle || '');
                  }
                  const scannedIdCard =
                    info.representativeIdCard || (info.docType === 'CCCD' ? info.taxId : '');
                  if (scannedIdCard) {
                    setDraftRepIdCard((prev) => prev.trim() || scannedIdCard);
                  }
                  if (info.representativeIdDate) {
                    const m = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(
                      info.representativeIdDate.trim()
                    );
                    const formattedDate = m
                      ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
                      : info.representativeIdDate;
                    setDraftRepIdDate((prev) => prev.trim() || formattedDate);
                  }
                  if (info.representativeIdPlace) {
                    setDraftRepIdPlace((prev) => prev.trim() || info.representativeIdPlace || '');
                  }
                  if (info.phone) setDraftPhone((prev) => prev.trim() || info.phone || '');
                  if (info.email) setDraftEmail((prev) => prev.trim() || info.email || '');
                  if (info.businessLicenseNo) {
                    setDraftBizLicense((prev) => prev.trim() || info.businessLicenseNo || '');
                  }
                  if (info.customerBankAccount) {
                    setDraftBankAccount((prev) => prev.trim() || info.customerBankAccount || '');
                  }
                  if (info.customerBankName) {
                    setDraftBankName((prev) => prev.trim() || info.customerBankName || '');
                  }
                }}
                onChange={setDraftAttachments}
                showToast={showToast}
              />

              {/* Nhóm 1: Thông tin định danh & Liên hệ chính */}
              <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  1. Thông tin định danh &amp; Liên hệ
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Mã số thuế / Số CCCD
                    </label>
                    <div className="flex items-center gap-1.5">
                      <div className="relative flex-1 flex items-center min-w-0">
                        <input
                          type="text"
                          value={draftTaxId}
                          onChange={(e) => {
                            setDraftTaxId(e.target.value);
                            setTaxLookupSource(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && isEnterpriseTaxIdFormat(draftTaxId)) {
                              e.preventDefault();
                              void handleOnlineTaxLookup();
                            }
                          }}
                          placeholder="Nhập MST hoặc CCCD..."
                          className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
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
                            className="absolute right-2 p-1 rounded text-slate-400 hover:text-[#005aab] cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={taxLookingUp}
                        onClick={() => void handleOnlineTaxLookup()}
                        title="Tra cứu tên & địa chỉ doanh nghiệp từ cổng thuế theo MST"
                        className={`h-9 px-2.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                          isEnterpriseTaxIdFormat(draftTaxId)
                            ? 'bg-[#005aab] hover:bg-[#004687] text-white border-[#005aab]'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-300'
                        }`}
                      >
                        {taxLookingUp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                        <span>Tra MST</span>
                      </button>
                    </div>
                    {taxLookupSource && (
                      <p className="mt-1 text-[10.5px] text-emerald-700 font-medium leading-snug">
                        {taxLookupSource.source || 'Cổng thuế'}
                        {taxLookupSource.status ? ` · ${taxLookupSource.status}` : ''}
                      </p>
                    )}
                  </div>

                  <div className="md:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Tên khách hàng / Cơ quan / Tổ chức <span className="text-red-500">*</span>
                    </label>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        value={draftName}
                        onChange={(e) => setDraftName(e.target.value)}
                        placeholder="Tự điền khi Tra MST / Quét ảnh hoặc nhập tên..."
                        className="w-full h-9 pl-3 pr-8 rounded-lg border border-slate-300 bg-white text-xs font-medium"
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
                          className="absolute right-2 p-1 rounded text-slate-400 hover:text-[#005aab] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Đối tượng KH
                    </label>
                    <select
                      value={draftCategory}
                      onChange={(e) =>
                        setDraftCategory(
                          e.target.value as 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL'
                        )
                      }
                      className="w-full h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="INDIVIDUAL_IN_ORG">CN thuộc TC-DN</option>
                      <option value="ORG">Tổ chức / DN</option>
                      <option value="INDIVIDUAL">Cá nhân riêng lẻ</option>
                    </select>
                  </div>
                </div>

                {(dirTaxCheck.loading ||
                  (dirTaxCheck.result &&
                    dirTaxCheck.result.verdict !== 'MATCH' &&
                    dirTaxCheck.result.verdict !== 'SKIPPED')) && (
                  <div>
                    {dirTaxCheck.loading ? (
                      <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005aab] shrink-0" />
                        <span>Đang đối soát MST với Trang Tổng cục Thuế...</span>
                      </div>
                    ) : (
                      dirTaxCheck.result && (
                        <div
                          className={`px-3 py-2 rounded-lg border text-[11.5px] flex flex-wrap items-center justify-between gap-2 ${
                            dirTaxCheck.result.verdict === 'MISMATCH' ||
                            dirTaxCheck.result.verdict === 'NOT_FOUND'
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                          }`}
                        >
                          <div className="flex items-start gap-2 min-w-0 flex-1">
                            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-bold">
                                Cảnh báo đối soát Thuế: {dirTaxCheck.result.reason}
                              </div>
                              {dirTaxCheck.result.officialName && (
                                <div className="text-[11px]">
                                  Gợi ý tên đúng trên trang Thuế:{' '}
                                  <strong>{dirTaxCheck.result.officialName}</strong>
                                </div>
                              )}
                            </div>
                          </div>
                          {dirTaxCheck.result.officialName &&
                            dirTaxCheck.result.officialName !== draftName && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = dirTaxCheck.result!;
                                  setDraftName(res.officialName);
                                  if (res.officialAddress && !draftAddress.trim()) {
                                    setDraftAddress(res.officialAddress);
                                  }
                                  showToast(
                                    `Đã cập nhật tên chuẩn từ trang thuế: ${res.officialName}`,
                                    'success'
                                  );
                                }}
                                className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                                <span>Dùng tên đúng từ Thuế</span>
                              </button>
                            )}
                        </div>
                      )
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <div className="md:col-span-6">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Địa chỉ trụ sở / Thường trú
                    </label>
                    <input
                      type="text"
                      value={draftAddress}
                      onChange={(e) => setDraftAddress(e.target.value)}
                      placeholder="Tự đọc từ ĐKKD / CCCD / MST hoặc nhập địa chỉ..."
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      SĐT khách hàng
                    </label>
                    <input
                      type="text"
                      value={draftPhone}
                      onChange={(e) => setDraftPhone(e.target.value)}
                      placeholder="091..."
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Email giao dịch / HĐĐT
                    </label>
                    <input
                      type="email"
                      value={draftEmail}
                      onChange={(e) => setDraftEmail(e.target.value)}
                      placeholder="ketoan@congty.vn"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>

                {/* GPS Location Capture (#29) */}
                <div className="p-2.5 rounded-lg bg-sky-50/70 border border-sky-200/80 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[#005aab] inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Tọa độ GPS khách hàng (chỉ đường)</span>
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={gpsLoading}
                        onClick={() => void handleCaptureGps()}
                        className="h-7 px-2.5 rounded-md bg-[#005aab] hover:bg-[#004687] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {gpsLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Crosshair className="w-3 h-3" />
                        )}
                        <span>{gpsLoading ? 'Đang định vị...' : 'Lấy GPS hiện tại'}</span>
                      </button>
                      {hasValidCoordinates(draftLat, draftLng) && (
                        <>
                          <a
                            href={buildGoogleMapsNavUrl(draftLat, draftLng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <Navigation className="w-3 h-3" />
                            <span>Chỉ đường</span>
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              setDraftLat(undefined);
                              setDraftLng(undefined);
                              setDraftGpsInput('');
                              setDraftLocationNote('');
                            }}
                            title="Xóa tọa độ GPS"
                            className="h-7 w-7 rounded-md bg-white hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={draftGpsInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDraftGpsInput(val);
                        const parsed = parseCoordinatesFromInput(val);
                        if (parsed) {
                          setDraftLat(parsed.lat);
                          setDraftLng(parsed.lng);
                        } else if (!val.trim()) {
                          setDraftLat(undefined);
                          setDraftLng(undefined);
                        }
                      }}
                      placeholder="Dán tọa độ (10.045, 105.746) hoặc link Google Maps..."
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                    />
                    <input
                      type="text"
                      value={draftLocationNote}
                      onChange={(e) => setDraftLocationNote(e.target.value)}
                      placeholder="Ghi chú mốc đường (gần chợ, cổng màu xanh...)"
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Nhóm 2: Người đại diện ký & CCCD */}
              <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  2. Người đại diện ký hợp đồng &amp; CCCD
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                  <div className="sm:col-span-5">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Họ tên Người đại diện
                    </label>
                    <input
                      type="text"
                      value={draftRepName}
                      onChange={(e) => setDraftRepName(e.target.value)}
                      placeholder="VD: Nguyễn Văn A"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Chức vụ
                    </label>
                    <input
                      type="text"
                      value={draftRepTitle}
                      onChange={(e) => setDraftRepTitle(e.target.value)}
                      placeholder="Giám đốc"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Số CCCD người đại diện
                    </label>
                    <input
                      type="text"
                      value={draftRepIdCard}
                      onChange={(e) => setDraftRepIdCard(e.target.value)}
                      placeholder="094090013236"
                      className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                  <div className="sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Ngày cấp CCCD
                    </label>
                    <DateTextWithPicker
                      value={draftRepIdDate}
                      onChange={setDraftRepIdDate}
                      ariaLabel="Ngày cấp CCCD"
                      inputClassName="h-9 text-xs rounded-lg"
                    />
                  </div>
                  <div className="sm:col-span-8">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Nơi cấp CCCD
                    </label>
                    <input
                      type="text"
                      list="cust-dir-id-places"
                      value={draftRepIdPlace}
                      onChange={(e) => setDraftRepIdPlace(e.target.value)}
                      placeholder="Chọn nhanh bên dưới hoặc nhập nơi cấp..."
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <datalist id="cust-dir-id-places">
                      {CCCD_ISSUE_PLACE_SUGGESTIONS.map((place) => (
                        <option key={place} value={place} />
                      ))}
                    </datalist>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      {CCCD_ISSUE_PLACE_SUGGESTIONS.map((place) => {
                        const active = draftRepIdPlace.trim() === place;
                        return (
                          <button
                            key={place}
                            type="button"
                            onClick={() => setDraftRepIdPlace(place)}
                            className={`px-2 py-0.5 rounded border text-[10px] font-medium transition cursor-pointer ${
                              active
                                ? 'bg-blue-50 border-[#005aab] text-[#005aab] font-semibold'
                                : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-600'
                            }`}
                          >
                            {place === 'Cục Cảnh sát ĐKQL cư trú và DLQG về dân cư'
                              ? 'Cục ĐKQL cư trú (cũ)'
                              : place}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Nhóm 3: Thông tin mở rộng (Thu gọn/Mở rộng) */}
              <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowExtraDetails((prev) => !prev)}
                  className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 transition cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 truncate">
                      3. Thông tin mở rộng (ĐKKD · Ngân hàng · Đầu mối bàn giao · Ghi chú)
                    </span>
                    {extraFieldsFilledCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#005aab] border border-blue-200 text-[10px] font-bold tabular-nums shrink-0">
                        {extraFieldsFilledCount} mục đã nhập
                      </span>
                    )}
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#005aab] shrink-0">
                    <span>{showExtraDetails ? 'Thu gọn' : 'Mở thêm'}</span>
                    {showExtraDetails ? (
                      <ChevronUp className="w-3.5 h-3.5" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5" />
                    )}
                  </span>
                </button>

                {showExtraDetails && (
                  <div className="p-3 pt-2.5 border-t border-slate-100 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Số GCN ĐKDN / ĐKHKD / QĐ
                        </label>
                        <input
                          type="text"
                          value={draftBizLicense}
                          onChange={(e) => setDraftBizLicense(e.target.value)}
                          placeholder="2200822628"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Theo giấy ủy quyền số
                        </label>
                        <input
                          type="text"
                          value={draftAuthDoc}
                          onChange={(e) => setDraftAuthDoc(e.target.value)}
                          placeholder="Bỏ trống nếu ĐDPL ký"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Website (nếu có)
                        </label>
                        <input
                          type="text"
                          value={draftWebsite}
                          onChange={(e) => setDraftWebsite(e.target.value)}
                          placeholder="congty.vn"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Số tài khoản Bên A
                        </label>
                        <input
                          type="text"
                          value={draftBankAccount}
                          onChange={(e) => setDraftBankAccount(e.target.value)}
                          placeholder="Số tài khoản ngân hàng"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                          Tại Ngân hàng
                        </label>
                        <input
                          type="text"
                          value={draftBankName}
                          onChange={(e) => setDraftBankName(e.target.value)}
                          placeholder="Vietcombank Cần Thơ"
                          className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div className="pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-semibold text-slate-700 mb-1.5">
                        Đầu mối tiếp nhận bàn giao (Mục V — bỏ trống sẽ tự lấy theo Người đại diện)
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        <input
                          type="text"
                          value={draftHandoverName}
                          onChange={(e) => setDraftHandoverName(e.target.value)}
                          placeholder="Họ tên đầu mối"
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                        <input
                          type="text"
                          value={draftHandoverTitle}
                          onChange={(e) => setDraftHandoverTitle(e.target.value)}
                          placeholder="Chức vụ đầu mối"
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                        <input
                          type="text"
                          value={draftHandoverIdCard}
                          onChange={(e) => setDraftHandoverIdCard(e.target.value)}
                          placeholder="Số CCCD đầu mối"
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                        />
                        <DateTextWithPicker
                          value={draftHandoverIdDate}
                          onChange={setDraftHandoverIdDate}
                          ariaLabel="Ngày cấp CCCD đầu mối bàn giao"
                          placeholder="Ngày cấp CCCD đầu mối"
                          inputClassName="h-8 text-xs rounded-lg"
                        />
                        <input
                          type="text"
                          value={draftHandoverPhone}
                          onChange={(e) => setDraftHandoverPhone(e.target.value)}
                          placeholder="SĐT đầu mối"
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                        />
                        <input
                          type="email"
                          value={draftHandoverEmail}
                          onChange={(e) => setDraftHandoverEmail(e.target.value)}
                          placeholder="Email bàn giao"
                          className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Ghi chú khách hàng
                      </label>
                      <input
                        type="text"
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        placeholder="Ghi chú nội bộ về khách hàng..."
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Clean Footer Actions */}
            <div className="px-3.5 py-2.5 bg-white border-t border-slate-200 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  resetDraftFields();
                  setShowEditorPanel(false);
                }}
                className="px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy
              </button>
              {onExportDraftContractForCustomer && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAndExportDraft()}
                  className="px-3.5 py-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>{saving ? 'Đang xử lý...' : 'Lưu & Xuất HĐ mẫu đi ký'}</span>
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Đang lưu...' : 'Lưu thông tin KH'}</span>
              </button>
            </div>
          </form>
        )}

        <div className="max-h-[54vh] overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
          {filteredList.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              Chưa có khách hàng nào trong danh mục khớp tìm kiếm.
            </div>
          ) : (
            filteredList.map((item, idx) => (
              <div
                key={item.id || `${item.taxId}-${item.customerName}-${idx}`}
                className="p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5 hover:bg-slate-50/80 transition"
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

                  {(item.representativeName || item.customerAddress || item.customerEmail) && (
                    <div className="text-[11px] text-slate-600 truncate">
                      {[
                        item.representativeName
                          ? `ĐD: ${item.representativeName}${
                              item.representativeTitle ? ` (${item.representativeTitle})` : ''
                            }`
                          : '',
                        item.representativeIdCard ? `CCCD: ${item.representativeIdCard}` : '',
                        item.customerPhone ? `ĐT: ${item.customerPhone}` : '',
                        item.customerEmail ? item.customerEmail : '',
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

                  {(hasValidCoordinates(item.customerLat, item.customerLng) ||
                    item.customerLocationNote) && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-emerald-700">
                      <MapPin className="w-3 h-3 shrink-0" />
                      {hasValidCoordinates(item.customerLat, item.customerLng) && (
                        <span className="font-mono tabular-nums">
                          {formatCoordinates(item.customerLat, item.customerLng)}
                        </span>
                      )}
                      {item.customerLocationNote && (
                        <span className="text-slate-600 truncate">
                          · {item.customerLocationNote}
                        </span>
                      )}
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

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {hasValidCoordinates(item.customerLat, item.customerLng) && (
                    <>
                      <a
                        href={buildGoogleMapsNavUrl(item.customerLat, item.customerLng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title="Mở Google Maps chỉ đường đến khách hàng"
                        className="h-8 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1 transition"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        <span>Chỉ đường</span>
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          const share = buildShareLocationText({
                            customerName: item.customerName,
                            address: item.customerAddress,
                            note: item.customerLocationNote,
                            lat: item.customerLat,
                            lng: item.customerLng,
                          });
                          if (await copyTextValue(share)) {
                            showToast('Đã copy vị trí & link Google Maps gửi Zalo.', 'success');
                          }
                        }}
                        title="Copy vị trí gửi Zalo"
                        className="h-8 w-8 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditPanel(item)}
                    title="Sửa đầy đủ thông tin khách hàng"
                    className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-[#005aab]" />
                    <span>Sửa</span>
                  </button>

                  {onExportDraftContractForCustomer && (
                    <button
                      type="button"
                      onClick={() => onExportDraftContractForCustomer(item)}
                      title="Xuất hợp đồng mẫu đi ký trước khi tạo công việc"
                      className="h-8 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileSignature className="w-3.5 h-3.5" />
                      <span>Xuất HĐ mẫu đi ký</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onCreateContractFromCustomer(item)}
                    className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>Tạo công việc</span>
                  </button>

                  {item.fromSavedDirectory && item.id && (
                    <button
                      type="button"
                      onClick={() => void onDeleteSavedCustomer(item.id!)}
                      title="Xóa khỏi danh mục đã lưu"
                      className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white hover:bg-red-50 text-red-600 border border-slate-200 hover:border-red-200 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      <QrMultiScanModal
        open={qrScanOpen}
        title="Quét QR CCCD / GPKD khách hàng"
        subtitle="Đưa mã QR trên CCCD gắn chip hoặc GPKD/MST vào khung để điền nhanh (không tốn AI)."
        onClose={() => setQrScanOpen(false)}
        onDecoded={handleQrDecoded}
      />
    </div>
  );
};
