import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Contact,
  Copy,
  Download,
  ExternalLink,
  FileText,
  ImagePlus,
  Link2,
  Loader2,
  Paperclip,
  ScanText,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import { ContractAttachment, ContractRecord, ToastType } from '../types';
import {
  ACCOUNT_SYNC_SOFT_LIMIT_BYTES,
  estimateRecordsPayloadBytes,
  fileToAttachment,
  formatBytesCompact,
  MAX_ATTACHMENTS_PER_RECORD,
  sanitizeExternalUrl,
} from '../utils/attachments';
import {
  copyTextValue,
  CustomerOcrCandidate,
  ExtractedCustomerInfo,
  extractCustomerFromDataUrl,
  OcrSideHint,
  prepareFileForOcr,
} from '../utils/ocr';
import { CameraCaptureModal } from './CameraCaptureModal';

interface AttachmentsEditorProps {
  attachments: ContractAttachment[];
  allRecords: ContractRecord[];
  currentRecordId?: string;
  readOnly?: boolean;
  defaultCustomerName?: string;
  defaultTaxId?: string;
  onLinkCustomer?: (payload: {
    customerName: string;
    taxId: string;
    attachments: ContractAttachment[];
  }) => Promise<void> | void;
  onExtractedCustomer?: (info: ExtractedCustomerInfo) => void;
  onChange: (next: ContractAttachment[]) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const CATEGORIES: Array<NonNullable<ContractAttachment['category']>> = [
  'UNC',
  'Hồ sơ / ĐKKD',
  'Khác',
];

export const AttachmentsEditor: React.FC<AttachmentsEditorProps> = ({
  attachments,
  allRecords,
  currentRecordId,
  readOnly = false,
  defaultCustomerName = '',
  defaultTaxId = '',
  onLinkCustomer,
  onExtractedCustomer,
  onChange,
  showToast,
}) => {
  const [category, setCategory] = useState<NonNullable<ContractAttachment['category']>>('UNC');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkName, setLinkName] = useState('');
  const [showLinkForm, setShowLinkForm] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [previewItem, setPreviewItem] = useState<ContractAttachment | null>(null);
  const [linkCustName, setLinkCustName] = useState(defaultCustomerName);
  const [linkTaxId, setLinkTaxId] = useState(defaultTaxId);
  const [linkingCust, setLinkingCust] = useState(false);
  const [linkedDone, setLinkedDone] = useState(false);
  const [scanningAttId, setScanningAttId] = useState<string | null>(null);
  const [ocrCandidates, setOcrCandidates] = useState<CustomerOcrCandidate[]>([]);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const ocrSourceMapRef = useRef<Record<string, string>>({});
  const ocrSideHintMapRef = useRef<Record<string, OcrSideHint>>({});
  const linkCustNameRef = useRef(defaultCustomerName);
  const linkTaxIdRef = useRef(defaultTaxId);

  useEffect(() => {
    setLinkCustName(defaultCustomerName);
    linkCustNameRef.current = defaultCustomerName;
  }, [defaultCustomerName]);

  useEffect(() => {
    setLinkTaxId(defaultTaxId);
    linkTaxIdRef.current = defaultTaxId;
  }, [defaultTaxId]);

  useEffect(() => {
    setLinkedDone(false);
    if (attachments.length === 0) {
      setOcrCandidates([]);
    }
  }, [attachments.length]);

  const canExtractFromAttachment = (att: ContractAttachment) =>
    att.kind === 'image' ||
    (att.kind === 'file' && att.mimeType === 'application/pdf');

  const applyCandidateToFields = (cand: CustomerOcrCandidate) => {
    setLinkCustName(cand.customerName);
    setLinkTaxId(cand.taxId);
    setLinkedDone(false);
    if (onExtractedCustomer) {
      onExtractedCustomer({
        customerName: cand.customerName,
        taxId: cand.taxId,
        address: cand.address,
        representativeName: cand.representativeName,
        representativeTitle: cand.representativeTitle,
        phone: cand.phone,
      });
    }
    showToast(
      `Đã chọn ${cand.label}: ${[cand.customerName, cand.taxId ? `MST ${cand.taxId}` : ''].filter(Boolean).join(' · ')}`,
      'success'
    );
  };

  const runOcrOnAttachment = async (
    att: ContractAttachment,
    overwriteExisting: boolean
  ) => {
    if (readOnly || !canExtractFromAttachment(att)) return;
    setScanningAttId(att.id);
    try {
      const sourceDataUrl = ocrSourceMapRef.current[att.id] || att.url;
      const sideHint = ocrSideHintMapRef.current[att.id];
      const extracted = await extractCustomerFromDataUrl(sourceDataUrl, att.mimeType, sideHint);
      const candidates = Array.isArray(extracted.candidates)
        ? extracted.candidates
        : [];
      setOcrCandidates(candidates);

      if (
        !extracted.customerName &&
        !extracted.taxId &&
        !extracted.representativeIdCard &&
        !extracted.representativeIdDate
      ) {
        showToast(
          'Không tìm thấy Tên khách hàng, MST hoặc thông tin CCCD rõ nét trong ảnh này.',
          'warning'
        );
        return;
      }

      const currentName = linkCustNameRef.current;
      const currentTax = linkTaxIdRef.current;
      const isCccdForExistingOrg =
        extracted.docType === 'CCCD' &&
        currentName.trim().length > 0 &&
        currentTax.trim().length > 0 &&
        currentTax.trim() !== extracted.taxId;
      const isSecondarySide =
        sideHint === 'CCCD_BACK' || sideHint === 'GPKD_PAGE2';

      const nextName =
        overwriteExisting && !isCccdForExistingOrg && !isSecondarySide
          ? extracted.customerName || currentName
          : currentName.trim() || extracted.customerName;
      const nextTax =
        overwriteExisting && !isCccdForExistingOrg && !isSecondarySide
          ? extracted.taxId || currentTax
          : currentTax.trim() || extracted.taxId;

      linkCustNameRef.current = nextName;
      linkTaxIdRef.current = nextTax;
      setLinkCustName(nextName);
      setLinkTaxId(nextTax);
      setLinkedDone(false);

      if (onExtractedCustomer) {
        onExtractedCustomer({
          ...extracted,
          customerName: overwriteExisting && !isCccdForExistingOrg ? extracted.customerName : nextName,
          taxId: overwriteExisting && !isCccdForExistingOrg ? extracted.taxId : nextTax,
        });
      }

      const summaryParts = [
        extracted.customerName,
        extracted.taxId ? `MST: ${extracted.taxId}` : '',
        extracted.representativeIdCard ? `CCCD: ${extracted.representativeIdCard}` : '',
        extracted.representativeIdDate ? 'Ngày cấp CCCD' : '',
      ].filter(Boolean);
      showToast(`Đã đọc tự động từ ảnh: ${summaryParts.join(' · ')}`, 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không thể đọc thông tin từ ảnh.',
        'warning'
      );
    } finally {
      setScanningAttId(null);
    }
  };

  const remainingSlots = Math.max(0, MAX_ATTACHMENTS_PER_RECORD - attachments.length);
  const uploadDisabled = compressing || remainingSlots <= 0;

  const handleFilesSelected = async (
    files: FileList | File[] | null,
    inputEl?: HTMLInputElement | null,
    sideHints?: OcrSideHint[]
  ) => {
    if (!files || files.length === 0 || readOnly) return;
    if (remainingSlots <= 0) {
      showToast(`Mỗi hợp đồng tối đa ${MAX_ATTACHMENTS_PER_RECORD} chứng từ.`, 'warning');
      if (inputEl) inputEl.value = '';
      return;
    }

    const picked = Array.from(files).slice(0, remainingSlots);
    setCompressing(true);
    try {
      const added: ContractAttachment[] = [];
      for (let i = 0; i < picked.length; i++) {
        const file = picked[i];
        const hint = sideHints?.[i];
        const effectiveCategory =
          hint && hint !== 'AUTO' ? 'Hồ sơ / ĐKKD' : category;
        const att = await fileToAttachment(file, effectiveCategory);
        if (hint) {
          ocrSideHintMapRef.current[att.id] = hint;
        }
        if (
          (onLinkCustomer || onExtractedCustomer) &&
          (file.type.startsWith('image/') || file.type === 'application/pdf')
        ) {
          try {
            ocrSourceMapRef.current[att.id] = await prepareFileForOcr(file);
          } catch {
            // Fall back to compressed attachment URL if high-res preparation fails
          }
        }
        added.push(att);
      }

      const nextList = [...attachments, ...added];
      const simulatedRecords = allRecords.some((r) => r.id === currentRecordId)
        ? allRecords.map((r) => (r.id === currentRecordId ? { ...r, attachments: nextList } : r))
        : [...allRecords, { id: currentRecordId || 'temp', attachments: nextList } as ContractRecord];

      if (estimateRecordsPayloadBytes(simulatedRecords) > ACCOUNT_SYNC_SOFT_LIMIT_BYTES) {
        showToast(
          'Dung lượng chứng từ sắp chạm giới hạn đồng bộ. Nên dùng Gắn Link Drive cho tệp bổ sung.',
          'warning'
        );
      } else {
        showToast(`Đã thêm ${added.length} minh chứng vào hợp đồng.`, 'success');
      }

      onChange(nextList);

      const scannableItems = added.filter((item) => canExtractFromAttachment(item));
      if (scannableItems.length > 0 && (onLinkCustomer || onExtractedCustomer)) {
        for (const item of scannableItems) {
          await runOcrOnAttachment(item, false);
        }
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Không thể xử lý tệp minh chứng.', 'error');
    } finally {
      setCompressing(false);
      if (inputEl) inputEl.value = '';
    }
  };

  const handleAddLink = () => {
    if (readOnly) return;
    if (remainingSlots <= 0) {
      showToast(`Mỗi hợp đồng tối đa ${MAX_ATTACHMENTS_PER_RECORD} chứng từ.`, 'warning');
      return;
    }

    const safeUrl = sanitizeExternalUrl(linkUrl);
    if (!safeUrl) {
      showToast('Vui lòng nhập đường dẫn hợp lệ (http:// hoặc https://).', 'error');
      return;
    }

    const att: ContractAttachment = {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'link',
      name: linkName.trim() || `${category} (Link Drive/URL)`,
      url: safeUrl,
      category,
      addedAt: new Date().toISOString(),
    };

    onChange([...attachments, att]);
    setLinkUrl('');
    setLinkName('');
    setShowLinkForm(false);
    showToast('Đã gắn link chứng từ vào hợp đồng.', 'success');
  };

  const handleRemove = (id: string) => {
    if (readOnly) return;
    onChange(attachments.filter((item) => item.id !== id));
  };

  const handleDownloadAttachment = (att: ContractAttachment) => {
    const link = document.createElement('a');
    link.href = att.url;
    link.download = att.name || 'ChungTu';
    link.click();
  };

  const handleTriggerLinkCustomer = async () => {
    if (!onLinkCustomer || readOnly) return;
    const cleanName = linkCustName.trim();
    const cleanTax = linkTaxId.trim();
    if (!cleanName && !cleanTax) {
      showToast('Vui lòng nhập Tên khách hàng hoặc Mã số thuế để link vào danh mục.', 'warning');
      return;
    }
    setLinkingCust(true);
    try {
      await onLinkCustomer({
        customerName: cleanName,
        taxId: cleanTax,
        attachments,
      });
      setLinkedDone(true);
    } finally {
      setLinkingCust(false);
    }
  };

  return (
    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Paperclip className="w-4 h-4 text-blue-600 shrink-0" />
            <span className="text-xs font-bold text-slate-800">
              Chứng từ / Ảnh chuyển khoản (UNC)
            </span>
            <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold tabular-nums">
              {attachments.length}/{MAX_ATTACHMENTS_PER_RECORD}
            </span>
          </div>

          {!readOnly && (
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as NonNullable<ContractAttachment['category']>)
              }
              className="sm:hidden h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-700"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </div>

        {!readOnly && (
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <select
              value={category}
              onChange={(e) =>
                setCategory(e.target.value as NonNullable<ContractAttachment['category']>)
              }
              className="hidden sm:block h-8 px-2 rounded-lg border border-slate-300 bg-white text-[11px] font-semibold text-slate-700"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={uploadDisabled}
              onClick={() => setCameraModalOpen(true)}
              className={`min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition select-none whitespace-nowrap ${
                uploadDisabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
              }`}
            >
              <Camera className="w-3.5 h-3.5 shrink-0" />
              <span>Chụp ảnh</span>
            </button>

            <label
              className={`min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold inline-flex items-center justify-center gap-1 transition select-none whitespace-nowrap ${
                uploadDisabled ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5 shrink-0" />
              <span>{compressing ? 'Đang tải...' : 'Thêm file'}</span>
              <input
                type="file"
                accept="image/*,.pdf,.doc,.docx,.xls,.xlsx"
                multiple
                disabled={uploadDisabled}
                className="sr-only"
                onChange={(e) => void handleFilesSelected(e.target.files, e.currentTarget)}
              />
            </label>

            <button
              type="button"
              disabled={remainingSlots <= 0}
              onClick={() => setShowLinkForm((v) => !v)}
              className="min-h-[44px] sm:min-h-[34px] px-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-semibold inline-flex items-center justify-center gap-1 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
              <span>Gắn Link</span>
            </button>
          </div>
        )}
      </div>

      {showLinkForm && !readOnly && (
        <div className="p-2.5 rounded-xl bg-white border border-indigo-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="Dán link Google Drive / ảnh chứng từ (https://...)"
            className="sm:col-span-6 h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
          />
          <input
            type="text"
            value={linkName}
            onChange={(e) => setLinkName(e.target.value)}
            placeholder="Tên hiển thị (VD: UNC 15/03)"
            className="sm:col-span-4 h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
          />
          <div className="sm:col-span-2 flex items-center gap-1 justify-end">
            <button
              type="button"
              onClick={handleAddLink}
              className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
            >
              Thêm
            </button>
            <button
              type="button"
              onClick={() => setShowLinkForm(false)}
              className="h-8 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] cursor-pointer"
            >
              Hủy
            </button>
          </div>
        </div>
      )}

      {scanningAttId && (
        <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 text-emerald-600 animate-spin shrink-0" />
          <span>Đang tự động đọc Tên khách hàng &amp; Mã số thuế từ ảnh...</span>
        </div>
      )}

      {!readOnly && ocrCandidates.length > 1 && (
        <div className="p-2.5 rounded-xl bg-emerald-50/75 border border-emerald-200/90 space-y-1.5">
          <div className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
            <ScanText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Ảnh có nhiều đơn vị — chạm để chọn đúng khách hàng cần lấy:</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {ocrCandidates.map((cand, idx) => {
              const isSelected =
                cand.customerName.trim().toLowerCase() === linkCustName.trim().toLowerCase() &&
                cand.taxId.trim().toLowerCase() === linkTaxId.trim().toLowerCase();
              return (
                <button
                  key={`${cand.label}-${cand.taxId}-${idx}`}
                  type="button"
                  onClick={() => applyCandidateToFields(cand)}
                  className={`px-2.5 py-1 rounded-lg border text-left text-[11px] transition cursor-pointer ${
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-700 font-bold shadow-2xs'
                      : 'bg-white text-slate-700 border-emerald-200 hover:bg-emerald-50 font-medium'
                  }`}
                >
                  <span className="opacity-85">{cand.label}:</span>{' '}
                  <span className="font-bold">{cand.customerName || '(Chưa rõ tên)'}</span>
                  {cand.taxId ? ` · MST ${cand.taxId}` : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {attachments.length === 0 ? (
        <div className="text-[11px] text-slate-500 italic">
          Chưa có chứng từ đính kèm. Chụp ảnh trực tiếp, chọn ảnh/file (PDF, văn bản ≤ 140 KB) hoặc gắn Link Drive để lưu minh chứng.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="p-2 rounded-xl bg-white border border-slate-200 flex items-center gap-2.5 shadow-2xs"
            >
              {att.kind === 'image' ? (
                <button
                  type="button"
                  onClick={() => setPreviewItem(att)}
                  className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-200 shrink-0 group cursor-pointer bg-slate-100"
                  title="Nhấn để phóng to ảnh"
                >
                  <img
                    src={att.url}
                    alt={att.name}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute inset-0 bg-slate-900/35 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white">
                    <ZoomIn className="w-4 h-4" />
                  </span>
                </button>
              ) : att.kind === 'file' ? (
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(att)}
                  className="w-14 h-14 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 hover:bg-blue-100 transition cursor-pointer"
                  title="Tải xuống tệp minh chứng"
                >
                  <FileText className="w-5 h-5" />
                </button>
              ) : (
                <a
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-14 h-14 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 flex items-center justify-center shrink-0 hover:bg-indigo-100 transition"
                  title="Mở liên kết chứng từ"
                >
                  <ExternalLink className="w-5 h-5" />
                </a>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold shrink-0">
                    {att.category || 'UNC'}
                  </span>
                  <span className="text-[10px] text-slate-400 tabular-nums">
                    {att.kind === 'link' ? 'Link' : formatBytesCompact(att.sizeBytes)}
                  </span>
                </div>
                <div className="text-xs font-semibold text-slate-800 truncate mt-0.5">
                  {att.name}
                </div>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  {att.kind === 'image' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setPreviewItem(att)}
                        className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        Xem ảnh
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadAttachment(att)}
                        className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        <span>Tải về</span>
                      </button>
                    </>
                  ) : att.kind === 'file' ? (
                    <button
                      type="button"
                      onClick={() => handleDownloadAttachment(att)}
                      className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>Tải file về</span>
                    </button>
                  ) : (
                    <a
                      href={att.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[11px] font-bold text-indigo-600 hover:underline inline-flex items-center gap-0.5"
                    >
                      <span>Mở liên kết</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}

                  {!readOnly &&
                    (onLinkCustomer || onExtractedCustomer) &&
                    canExtractFromAttachment(att) && (
                      <button
                        type="button"
                        disabled={Boolean(scanningAttId)}
                        onClick={() => void runOcrOnAttachment(att, true)}
                        className="text-[11px] font-bold text-emerald-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer disabled:opacity-50"
                        title="Tự động trích xuất Tên khách hàng & Mã số thuế từ ảnh này"
                      >
                        <ScanText className="w-3 h-3" />
                        <span>
                          {scanningAttId === att.id ? 'Đang quét...' : 'Đọc ĐKKD / CCCD'}
                        </span>
                      </button>
                    )}
                </div>
              </div>

              {!readOnly && (
                <button
                  type="button"
                  onClick={() => handleRemove(att.id)}
                  title="Xóa chứng từ này"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {onLinkCustomer && !readOnly && attachments.length > 0 && (
        <div className="p-3 rounded-xl bg-blue-50/85 border border-blue-200/90 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-blue-900 flex items-center gap-1.5">
              <Contact className="w-3.5 h-3.5 text-blue-600 shrink-0" />
              <span>Link ảnh này vào Danh mục Khách hàng (chọn nhanh cho HĐ sau)</span>
            </span>
            {linkedDone && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-bold">
                <Check className="w-3 h-3" />
                <span>Đã link vào danh mục</span>
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
            <div className="sm:col-span-5 relative flex items-center">
              <input
                type="text"
                value={linkCustName}
                onChange={(e) => {
                  setLinkCustName(e.target.value);
                  setLinkedDone(false);
                }}
                placeholder="Tên khách hàng (tự đọc từ ảnh hoặc nhập)..."
                className="w-full h-9 sm:h-8 pl-2.5 pr-8 rounded-lg border border-blue-200 bg-white text-xs font-medium"
              />
              {linkCustName.trim() && (
                <button
                  type="button"
                  title="Copy Tên khách hàng"
                  onClick={async () => {
                    if (await copyTextValue(linkCustName)) {
                      showToast('Đã copy Tên khách hàng.', 'success');
                    }
                  }}
                  className="absolute right-1.5 p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <div className="sm:col-span-4 relative flex items-center">
              <input
                type="text"
                value={linkTaxId}
                onChange={(e) => {
                  setLinkTaxId(e.target.value);
                  setLinkedDone(false);
                }}
                placeholder="Mã số thuế / CCCD..."
                className="w-full h-9 sm:h-8 pl-2.5 pr-8 rounded-lg border border-blue-200 bg-white text-xs font-mono"
              />
              {linkTaxId.trim() && (
                <button
                  type="button"
                  title="Copy Mã số thuế"
                  onClick={async () => {
                    if (await copyTextValue(linkTaxId)) {
                      showToast('Đã copy Mã số thuế.', 'success');
                    }
                  }}
                  className="absolute right-1.5 p-1 rounded text-slate-400 hover:text-blue-600 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={linkingCust}
              onClick={() => void handleTriggerLinkCustomer()}
              className="sm:col-span-3 h-9 sm:h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 shadow-xs transition cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <Contact className="w-3.5 h-3.5 shrink-0" />
              <span>{linkingCust ? 'Đang lưu...' : 'Link Danh mục KH'}</span>
            </button>
          </div>
        </div>
      )}

      {previewItem && previewItem.kind === 'image' && (
        <div
          className="fixed inset-0 bg-slate-950/85 backdrop-blur-xs z-[130] flex items-center justify-center p-4"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full p-3 sm:p-4 border border-slate-200 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-slate-900 truncate">
                  {previewItem.category || 'Chứng từ'} · {previewItem.name}
                </div>
                <div className="text-[11px] text-slate-500">
                  Dung lượng sau nén: {formatBytesCompact(previewItem.sizeBytes)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(previewItem)}
                  className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải ảnh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="max-h-[70vh] overflow-auto flex items-center justify-center bg-slate-100 rounded-xl p-2">
              <img
                src={previewItem.url}
                alt={previewItem.name}
                className="max-w-full max-h-[65vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
      <CameraCaptureModal
        open={cameraModalOpen}
        title="Chụp ảnh chứng từ / ĐKKD / CCCD"
        hint="Chọn CCCD 2 mặt hoặc GPKD để hướng dẫn chụp từng mặt chuẩn xác."
        maxShots={Math.max(1, remainingSlots)}
        onClose={() => setCameraModalOpen(false)}
        onCaptureMultiple={(files, sideHints) => {
          void handleFilesSelected(files, null, sideHints);
        }}
      />
    </div>
  );
};
