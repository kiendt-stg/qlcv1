import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  ReceiptText,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { ContractRecord, SavedCustomerEntry, ToastType, UserProfile } from '../types';
import { QuotePdfBuilderModal } from './QuotePdfBuilderModal';
import {
  IllustratedEmblem,
  VNPT_SERVICE_VISUAL_PILLARS,
  VnptServiceShowcaseStrip,
} from './VisualEmblems';
import { formatVND } from '../utils/formatters';
import { parseQuoteFileWithAI } from '../utils/quoteParser';
import {
  MAX_QUOTE_FILE_BYTES,
  QuoteFileExt,
  QuotePackageItem,
  QuoteTemplateMeta,
  deleteQuote,
  getQuoteBinary,
  getQuotePackages,
  saveQuote,
  setQuoteAsDefault,
  updateQuoteMeta,
} from '../utils/quoteStore';

interface QuotesViewProps {
  targetUsername: string;
  targetProfile?: UserProfile;
  records?: ContractRecord[];
  savedCustomers?: SavedCustomerEntry[];
  services: string[];
  quotes: QuoteTemplateMeta[];
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onBackToRecords: () => void;
  onCreateRecordFromQuote: (quote: QuoteTemplateMeta, selectedPkg?: QuotePackageItem) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type FormatFilter = 'ALL' | 'PDF' | 'WORD' | 'OTHER';

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDateShortVN(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('vi-VN');
}

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function getExtBadgeInfo(ext: QuoteFileExt): {
  label: string;
  badgeClass: string;
  icon: React.ReactNode;
} {
  if (ext === 'pdf') {
    return {
      label: 'PDF',
      badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
      icon: <FileText className="w-4 h-4 text-rose-600" />,
    };
  }
  if (ext === 'docx' || ext === 'doc') {
    return {
      label: ext.toUpperCase(),
      badgeClass: 'bg-blue-50 text-[#005aab] border-blue-200',
      icon: <FileText className="w-4 h-4 text-[#005aab]" />,
    };
  }
  if (ext === 'xlsx' || ext === 'xls') {
    return {
      label: ext.toUpperCase(),
      badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
      icon: <FileSpreadsheet className="w-4 h-4 text-emerald-600" />,
    };
  }
  if (ext === 'image') {
    return {
      label: 'ẢNH',
      badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
      icon: <ImageIcon className="w-4 h-4 text-violet-600" />,
    };
  }
  return {
    label: 'FILE',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    icon: <FileText className="w-4 h-4 text-slate-600" />,
  };
}

const ACCEPTED_QUOTE_EXTENSIONS =
  '.doc,.docx,.pdf,.xls,.xlsx,.png,.jpg,.jpeg,.webp,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,image/*';

export const QuotesView: React.FC<QuotesViewProps> = ({
  targetUsername,
  targetProfile,
  records = [],
  savedCustomers = [],
  services,
  quotes,
  loading,
  onRefresh,
  onBackToRecords,
  onCreateRecordFromQuote,
  showToast,
}) => {
  const [searchKw, setSearchKw] = useState('');
  const deferredSearchKw = useDeferredValue(searchKw);
  const [mobileUploadOpen, setMobileUploadOpen] = useState(false);
  const [pdfBuilderState, setPdfBuilderState] = useState<{
    open: boolean;
    quote: QuoteTemplateMeta | null;
    pkg: QuotePackageItem | null;
  }>({ open: false, quote: null, pkg: null });
  const [serviceFilter, setServiceFilter] = useState('ALL_FILTER');
  const [formatFilter, setFormatFilter] = useState<FormatFilter>('ALL');

  // Upload form states
  const [uploadServiceName, setUploadServiceName] = useState('AUTO');
  const [uploadName, setUploadName] = useState('');
  const [uploadPackageName, setUploadPackageName] = useState('');
  const [uploadCycleMonths, setUploadCycleMonths] = useState('');
  const [uploadFeePreTax, setUploadFeePreTax] = useState('');
  const [uploadEquipmentFee, setUploadEquipmentFee] = useState('');
  const [uploadNote, setUploadNote] = useState('');
  const [setAsDefaultOnUpload, setSetAsDefaultOnUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgressText, setUploadProgressText] = useState('');
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Item action states
  const [busyQuoteId, setBusyQuoteId] = useState<string | null>(null);
  const [reParsingQuoteId, setReParsingQuoteId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingQuoteId, setEditingQuoteId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editServiceName, setEditServiceName] = useState('ALL');
  const [editPackageName, setEditPackageName] = useState('');
  const [editCycleMonths, setEditCycleMonths] = useState('');
  const [editFeePreTax, setEditFeePreTax] = useState('');
  const [editEquipmentFee, setEditEquipmentFee] = useState('');
  const [editPackages, setEditPackages] = useState<QuotePackageItem[]>([]);
  const [editNote, setEditNote] = useState('');
  const [expandedPkgQuoteIds, setExpandedPkgQuoteIds] = useState<Record<string, boolean>>({});

  // Inline file preview modal state (PDF / Image)
  const [previewState, setPreviewState] = useState<{
    meta: QuoteTemplateMeta;
    blobUrl: string;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (previewState?.blobUrl) {
        URL.revokeObjectURL(previewState.blobUrl);
      }
    };
  }, [previewState]);

  const serviceOptions = useMemo(() => {
    const merged = new Set<string>();
    services.forEach((s) => {
      const clean = s.trim();
      if (clean) merged.add(clean);
    });
    quotes.forEach((q) => {
      if (q.serviceName && q.serviceName !== 'ALL') {
        merged.add(q.serviceName.trim());
      }
    });
    return Array.from(merged);
  }, [services, quotes]);

  const visibleQuotes = useMemo(() => {
    const kw = deferredSearchKw.trim().toLowerCase();
    return quotes.filter((q) => {
      if (serviceFilter !== 'ALL_FILTER') {
        if (q.serviceName.trim().toLowerCase() !== serviceFilter.trim().toLowerCase()) {
          return false;
        }
      }
      if (formatFilter === 'PDF' && q.fileExt !== 'pdf') return false;
      if (formatFilter === 'WORD' && q.fileExt !== 'doc' && q.fileExt !== 'docx') return false;
      if (
        formatFilter === 'OTHER' &&
        (q.fileExt === 'pdf' || q.fileExt === 'doc' || q.fileExt === 'docx')
      ) {
        return false;
      }
      if (kw) {
        const pkgHay = getQuotePackages(q)
          .map((p) => `${p.packageName} ${p.serviceName || ''} ${p.note || ''}`)
          .join(' ');
        const hay = [q.name, q.fileName, q.serviceName, q.packageName, q.note, q.aiSummary, pkgHay]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [quotes, serviceFilter, formatFilter, deferredSearchKw]);

  const resolveServiceOption = (candidate: string): string => {
    const clean = String(candidate || '').trim();
    if (!clean || clean.toUpperCase() === 'ALL') return 'ALL';
    const lower = clean.toLowerCase();
    const exact = serviceOptions.find((s) => s.toLowerCase() === lower);
    if (exact) return exact;
    const partial = serviceOptions.find(
      (s) => s.toLowerCase().includes(lower) || lower.includes(s.toLowerCase())
    );
    return partial || clean;
  };

  const handleUploadQuoteFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (fileList.length === 0) return;

    setUploadError('');
    for (const file of fileList) {
      if (!/\.(docx?|pdf|xlsx?|png|jpe?g|webp)$/i.test(file.name)) {
        setUploadError(
          `File "${file.name}" chưa đúng định dạng hỗ trợ (.doc, .docx, .pdf, .xls, .xlsx hoặc ảnh).`
        );
        return;
      }
      if (file.size > MAX_QUOTE_FILE_BYTES) {
        setUploadError(`File "${file.name}" vượt quá giới hạn 25 MB.`);
        return;
      }
    }

    setUploading(true);
    setUploadProgressText('');
    let totalExtractedPackages = 0;
    let aiFailureCount = 0;

    try {
      const parsedCycle =
        uploadCycleMonths.trim() !== '' && Number.isFinite(Number(uploadCycleMonths))
          ? Math.max(0, Math.round(Number(uploadCycleMonths)))
          : undefined;
      const parsedFee =
        uploadFeePreTax.trim() !== '' && Number(uploadFeePreTax) > 0
          ? Number(uploadFeePreTax)
          : undefined;
      const parsedEquipFee =
        uploadEquipmentFee.trim() !== '' && Number(uploadEquipmentFee) > 0
          ? Number(uploadEquipmentFee)
          : undefined;

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        setUploadProgressText(
          `AI đang đọc & bóc tách gói cước (${i + 1}/${fileList.length}): ${file.name}`
        );
        const buffer = await file.arrayBuffer();
        const fallbackBase = file.name.replace(/\.(docx?|pdf|xlsx?|png|jpe?g|webp)$/i, '').trim();

        let aiResult: Awaited<ReturnType<typeof parseQuoteFileWithAI>> | null = null;
        try {
          aiResult = await parseQuoteFileWithAI({
            fileName: file.name,
            mimeType: file.type,
            buffer: buffer.slice(0),
            availableServices: serviceOptions,
          });
        } catch {
          aiFailureCount += 1;
        }

        const aiPackages = aiResult?.packages || [];
        totalExtractedPackages += aiPackages.length;

        const manualHasData = Boolean(uploadPackageName.trim() || parsedFee);
        const manualPkg: QuotePackageItem | null = manualHasData
          ? {
              id: `pkg_manual_${Date.now()}_${i}`,
              packageName: uploadPackageName.trim() || fallbackBase || file.name,
              ...(uploadServiceName !== 'AUTO' && uploadServiceName !== 'ALL'
                ? { serviceName: uploadServiceName }
                : {}),
              ...(parsedCycle !== undefined ? { cycleMonths: parsedCycle } : {}),
              ...(parsedFee !== undefined ? { feePreTax: parsedFee } : {}),
              ...(parsedEquipFee !== undefined ? { equipmentFee: parsedEquipFee } : {}),
              ...(uploadNote.trim() ? { note: uploadNote.trim() } : {}),
            }
          : null;

        const combinedPackages = manualPkg ? [manualPkg, ...aiPackages] : aiPackages;
        const firstPkg = combinedPackages[0];

        const resolvedService =
          uploadServiceName === 'AUTO'
            ? resolveServiceOption(aiResult?.detectedServiceName || firstPkg?.serviceName || 'ALL')
            : uploadServiceName;

        const itemName =
          fileList.length === 1 && uploadName.trim()
            ? uploadName.trim()
            : aiResult?.quoteTitle || fallbackBase || file.name;

        await saveQuote({
          ownerUsername: targetUsername,
          name: itemName,
          serviceName: resolvedService,
          packageName: uploadPackageName.trim() || firstPkg?.packageName || '',
          cycleMonths: parsedCycle ?? firstPkg?.cycleMonths,
          feePreTax: parsedFee ?? firstPkg?.feePreTax,
          equipmentFee: parsedEquipFee ?? firstPkg?.equipmentFee,
          equipmentQty: firstPkg?.equipmentQty,
          packages: combinedPackages,
          aiParsedAt: aiResult ? new Date().toISOString() : undefined,
          aiSummary: aiResult?.summaryNote || undefined,
          fileName: file.name,
          mimeType: file.type,
          sizeBytes: file.size,
          note: uploadNote.trim() || aiResult?.summaryNote || '',
          isDefault: setAsDefaultOnUpload && i === 0,
          binary: buffer,
        });
      }

      setUploadName('');
      setUploadPackageName('');
      setUploadCycleMonths('');
      setUploadFeePreTax('');
      setUploadEquipmentFee('');
      setUploadNote('');
      await onRefresh();

      if (totalExtractedPackages > 0) {
        showToast(
          `Đã lưu ${fileList.length} báo giá và AI bóc tách tự động ${totalExtractedPackages} gói cước gợi ý!`,
          'success'
        );
      } else if (aiFailureCount > 0) {
        showToast(
          `Đã lưu file báo giá, nhưng AI chưa tách được bảng gói (bạn có thể bấm "Đọc lại AI" hoặc sửa tay).`,
          'warning'
        );
      } else {
        showToast(
          fileList.length > 1
            ? `Đã lưu lâu dài ${fileList.length} báo giá mẫu.`
            : `Đã lưu báo giá "${fileList[0].name}".`,
          'success'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể lưu file báo giá.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploading(false);
      setUploadProgressText('');
    }
  };

  const handleReParseQuote = async (q: QuoteTemplateMeta) => {
    if (reParsingQuoteId || busyQuoteId) return;
    setReParsingQuoteId(q.id);
    try {
      const stored = await getQuoteBinary(q.id, targetUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file gốc trên máy để AI đọc lại.', 'warning');
        return;
      }
      const parsed = await parseQuoteFileWithAI({
        fileName: stored.meta.fileName || stored.meta.name,
        mimeType: stored.meta.mimeType,
        buffer: stored.binary.slice(0),
        availableServices: serviceOptions,
      });

      const firstPkg = parsed.packages[0];
      const nextService =
        q.serviceName === 'ALL' && parsed.detectedServiceName && parsed.detectedServiceName !== 'ALL'
          ? resolveServiceOption(parsed.detectedServiceName)
          : q.serviceName;

      await updateQuoteMeta(
        q.id,
        {
          serviceName: nextService,
          packages: parsed.packages,
          aiParsedAt: new Date().toISOString(),
          aiSummary: parsed.summaryNote || q.aiSummary,
          ...(firstPkg && !q.packageName ? { packageName: firstPkg.packageName } : {}),
          ...(firstPkg?.cycleMonths !== undefined && !q.cycleMonths
            ? { cycleMonths: firstPkg.cycleMonths }
            : {}),
          ...(firstPkg?.feePreTax && !q.feePreTax ? { feePreTax: firstPkg.feePreTax } : {}),
          ...(firstPkg?.equipmentFee && !q.equipmentFee
            ? { equipmentFee: firstPkg.equipmentFee }
            : {}),
        },
        targetUsername
      );
      await onRefresh();
      if (parsed.packages.length > 0) {
        showToast(
          `AI đã bóc tách ${parsed.packages.length} gói cước từ "${q.name}".`,
          'success'
        );
      } else {
        showToast(
          `AI chưa tìm thấy bảng giá rõ ràng trong "${q.name}". Bạn có thể bấm Sửa để tự thêm gói.`,
          'warning'
        );
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể đọc lại file báo giá bằng AI.',
        'error'
      );
    } finally {
      setReParsingQuoteId(null);
    }
  };

  const handleDownloadQuote = async (q: QuoteTemplateMeta) => {
    setBusyQuoteId(q.id);
    try {
      const stored = await getQuoteBinary(q.id, targetUsername);
      if (!stored) {
        showToast(
          'Không tìm thấy nội dung file gốc trên thiết bị này (file > 650 KB chỉ lưu cục bộ trên máy đã tải lên).',
          'warning'
        );
        return;
      }
      const blob = new Blob([stored.binary], {
        type: stored.meta.mimeType || 'application/octet-stream',
      });
      triggerBlobDownload(blob, stored.meta.fileName || stored.meta.name);
      showToast(`Đã tải báo giá: ${stored.meta.fileName}`, 'success');
    } catch {
      showToast('Không thể tải file báo giá.', 'error');
    } finally {
      setBusyQuoteId(null);
    }
  };

  const handlePreviewQuote = async (q: QuoteTemplateMeta) => {
    setBusyQuoteId(q.id);
    try {
      const stored = await getQuoteBinary(q.id, targetUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file để xem trước.', 'warning');
        return;
      }
      const blob = new Blob([stored.binary], {
        type: stored.meta.mimeType || 'application/pdf',
      });
      const url = URL.createObjectURL(blob);
      setPreviewState((prev) => {
        if (prev?.blobUrl) URL.revokeObjectURL(prev.blobUrl);
        return { meta: stored.meta, blobUrl: url };
      });
    } catch {
      showToast('Không thể mở xem trước file này.', 'error');
    } finally {
      setBusyQuoteId(null);
    }
  };

  const handleSetDefault = async (q: QuoteTemplateMeta) => {
    setBusyQuoteId(q.id);
    try {
      await setQuoteAsDefault(q.id, targetUsername);
      await onRefresh();
      showToast(
        `Đã đặt "${q.name}" làm báo giá mặc định cho ${
          q.serviceName === 'ALL' ? 'Mọi dịch vụ' : q.serviceName
        }.`,
        'success'
      );
    } catch {
      showToast('Không thể cập nhật báo giá mặc định.', 'error');
    } finally {
      setBusyQuoteId(null);
    }
  };

  const startEditMeta = (q: QuoteTemplateMeta) => {
    setEditingQuoteId(q.id);
    setEditName(q.name);
    setEditServiceName(q.serviceName || 'ALL');
    setEditPackageName(q.packageName || '');
    setEditCycleMonths(q.cycleMonths !== undefined ? String(q.cycleMonths) : '');
    setEditFeePreTax(q.feePreTax !== undefined ? String(q.feePreTax) : '');
    setEditEquipmentFee(q.equipmentFee !== undefined ? String(q.equipmentFee) : '');
    setEditPackages(getQuotePackages(q).map((p) => ({ ...p })));
    setEditNote(q.note || '');
  };

  const handleSaveEditMeta = async (q: QuoteTemplateMeta) => {
    setBusyQuoteId(q.id);
    try {
      const cleanPackages = editPackages
        .map((p, idx) => ({
          ...p,
          id: p.id || `pkg_${Date.now()}_${idx}`,
          packageName: (p.packageName || '').trim(),
          cycleMonths:
            p.cycleMonths !== undefined && Number(p.cycleMonths) >= 0
              ? Math.round(Number(p.cycleMonths))
              : undefined,
          feePreTax:
            p.feePreTax !== undefined && Number(p.feePreTax) > 0
              ? Math.round(Number(p.feePreTax))
              : undefined,
          equipmentFee:
            p.equipmentFee !== undefined && Number(p.equipmentFee) > 0
              ? Math.round(Number(p.equipmentFee))
              : undefined,
        }))
        .filter((p) => p.packageName);

      const firstEdited = cleanPackages[0];

      await updateQuoteMeta(
        q.id,
        {
          name: editName,
          serviceName: editServiceName,
          packageName: editPackageName.trim() || firstEdited?.packageName || '',
          cycleMonths:
            editCycleMonths.trim() !== '' && Number.isFinite(Number(editCycleMonths))
              ? Math.max(0, Math.round(Number(editCycleMonths)))
              : firstEdited?.cycleMonths,
          feePreTax:
            editFeePreTax.trim() !== '' && Number(editFeePreTax) > 0
              ? Number(editFeePreTax)
              : firstEdited?.feePreTax,
          equipmentFee:
            editEquipmentFee.trim() !== '' && Number(editEquipmentFee) > 0
              ? Number(editEquipmentFee)
              : firstEdited?.equipmentFee,
          packages: cleanPackages,
          note: editNote,
        },
        targetUsername
      );
      setEditingQuoteId(null);
      await onRefresh();
      showToast('Đã cập nhật thông tin & danh sách gói cước.', 'success');
    } catch {
      showToast('Không thể cập nhật thông tin báo giá.', 'error');
    } finally {
      setBusyQuoteId(null);
    }
  };

  const handleConfirmDelete = async (q: QuoteTemplateMeta) => {
    setBusyQuoteId(q.id);
    try {
      await deleteQuote(q.id, targetUsername);
      setConfirmDeleteId(null);
      await onRefresh();
      showToast(`Đã xóa báo giá "${q.name}".`, 'info');
    } catch {
      showToast('Không thể xóa báo giá.', 'error');
    } finally {
      setBusyQuoteId(null);
    }
  };

  return (
    <section
      aria-label="Kho báo giá mẫu lưu trữ lâu dài"
      className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden flex-1 flex flex-col"
    >
      {/* Header */}
      <div className="px-3 sm:px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <IllustratedEmblem kind="finance" size={32} rounded="lg" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Kho Báo Giá Mẫu
              <span className="hidden sm:inline"> (.doc, .docx, .pdf, .xlsx)</span>
            </h2>
            <p className="hidden sm:block text-xs text-slate-500">
              Lưu trữ lâu dài các file báo giá mẫu để xem lại, tải gửi khách và chọn nhanh khi tạo công việc mới
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 self-stretch sm:self-auto">
          <button
            type="button"
            onClick={() => setMobileUploadOpen((v) => !v)}
            className={`lg:hidden flex-1 sm:flex-initial h-9 px-3 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 border transition cursor-pointer whitespace-nowrap ${
              mobileUploadOpen
                ? 'bg-blue-50 text-[#005aab] border-blue-300'
                : 'bg-white text-slate-800 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <FileUp className="w-3.5 h-3.5 text-[#005aab]" />
            <span>{mobileUploadOpen ? 'Ẩn tải file' : 'Tải file lên'}</span>
            {mobileUploadOpen ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setPdfBuilderState({ open: true, quote: null, pkg: null })}
            className="flex-1 sm:flex-initial h-9 sm:h-8 px-3 rounded-lg sm:rounded-md bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer whitespace-nowrap"
          >
            <ReceiptText className="w-3.5 h-3.5" />
            <span>Tạo Báo Giá PDF</span>
          </button>
          <button
            type="button"
            onClick={onBackToRecords}
            className="hidden sm:inline-flex h-8 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại Bảng công việc</span>
          </button>
        </div>
      </div>

      {/* Quick Service Pillars */}
      <div className="px-3.5 pt-2">
        {(() => {
          const matchPillarForService = (svc: string) => {
            const low = (svc || '').toLowerCase();
            return VNPT_SERVICE_VISUAL_PILLARS.find((p) =>
              p.keywords.some((kw) => low.includes(kw))
            );
          };
          const counts: Partial<Record<'ca' | 'invoice' | 'cloud', number>> = {
            ca: 0,
            invoice: 0,
            cloud: 0,
          };
          quotes.forEach((q) => {
            const p = matchPillarForService(`${q.serviceName} ${q.name}`);
            if (p) counts[p.id] = (counts[p.id] || 0) + 1;
          });
          const activePillar =
            serviceFilter !== 'ALL_FILTER'
              ? matchPillarForService(serviceFilter)?.id || null
              : null;
          return (
            <VnptServiceShowcaseStrip
              activePillarId={activePillar}
              countsByPillar={counts}
              countSuffix="báo giá"
              onSelectPillar={(pillar) => {
                if (activePillar === pillar.id) {
                  setServiceFilter('ALL_FILTER');
                  return;
                }
                const matchedSvc = serviceOptions.find((svc) =>
                  pillar.keywords.some((kw) => svc.toLowerCase().includes(kw))
                );
                if (matchedSvc) {
                  setServiceFilter(matchedSvc);
                } else {
                  setSearchKw(pillar.keywords[0] || '');
                }
              }}
            />
          );
        })()}
      </div>

      {/* Main Content */}
      <div className="p-3 sm:p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1">
        {/* Left Column: Upload Panel (4 cols) — Collapsible on mobile so saved quotes show first */}
        <div className={`lg:col-span-4 space-y-3 mobile-touch-form ${mobileUploadOpen ? 'block' : 'hidden lg:block'}`}>
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <FileUp className="w-4 h-4 text-[#005aab]" />
              <span>Tải lên báo giá mới</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Dịch vụ áp dụng
              </label>
              <select
                value={uploadServiceName}
                onChange={(e) => setUploadServiceName(e.target.value)}
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="AUTO">✨ Tự nhận diện bằng AI theo nội dung file</option>
                <option value="ALL">Mọi dịch vụ (Báo giá chung)</option>
                {serviceOptions.map((svc) => (
                  <option key={svc} value={svc}>
                    {svc}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tên hiển thị báo giá (tùy chọn)
              </label>
              <input
                type="text"
                value={uploadName}
                onChange={(e) => setUploadName(e.target.value)}
                placeholder="Bỏ trống AI sẽ đặt theo tiêu đề báo giá..."
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            </div>

            <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                  Thông số bổ sung (bỏ trống AI tự đọc)
                </span>
                <Sparkles className="w-3.5 h-3.5 text-[#005aab]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="col-span-2">
                  <input
                    type="text"
                    value={uploadPackageName}
                    onChange={(e) => setUploadPackageName(e.target.value)}
                    placeholder="Gói cước bổ sung (nếu muốn ghim thêm)"
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                </div>
                <input
                  type="number"
                  min={0}
                  max={120}
                  value={uploadCycleMonths}
                  onChange={(e) => setUploadCycleMonths(e.target.value)}
                  placeholder="Chu kỳ (tháng)"
                  className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                />
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={uploadFeePreTax}
                  onChange={(e) => setUploadFeePreTax(e.target.value)}
                  placeholder="Phí DV trước thuế"
                  className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                />
                <div className="col-span-2">
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={uploadEquipmentFee}
                    onChange={(e) => setUploadEquipmentFee(e.target.value)}
                    placeholder="Phí thiết bị trước thuế (nếu có)"
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div>
              <input
                type="text"
                value={uploadNote}
                onChange={(e) => setUploadNote(e.target.value)}
                placeholder="Ghi chú ngắn cho báo giá (nếu có)..."
                className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={setAsDefaultOnUpload}
                onChange={(e) => setSetAsDefaultOnUpload(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-[#005aab]"
              />
              <span>Đặt làm báo giá mặc định cho dịch vụ này</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_QUOTE_EXTENSIONS}
              onChange={(e) => void handleUploadQuoteFiles(e)}
              className="hidden"
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-9 px-3 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              <span>
                {uploading ? 'Đang bóc tách & lưu báo giá...' : 'Chọn file báo giá (AI tự tách gói)'}
              </span>
            </button>

            {uploadProgressText && (
              <div className="p-2 rounded-md bg-blue-50 border border-blue-200 text-[11px] text-[#005aab] font-medium flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                <span className="truncate">{uploadProgressText}</span>
              </div>
            )}

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Khi tải file (.doc, .docx, .pdf, .xlsx, ảnh), hệ thống tự động đọc nội dung, bóc tách từng gói cước &amp; đơn giá để gợi ý chọn nhanh khi tạo công việc/hợp đồng.
            </p>

            {uploadError && (
              <div className="p-2 rounded-md bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Filter & Saved Quotes List (8 cols) */}
        <div className="lg:col-span-8 flex flex-col gap-3">
          {/* Toolbar */}
          <div className="mobile-touch-form flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchKw}
                onChange={(e) => setSearchKw(e.target.value)}
                placeholder="Tìm tên báo giá, file, gói cước, ghi chú..."
                className="w-full h-10 sm:h-9 pl-8 pr-8 rounded-lg border border-slate-300 bg-slate-50 text-xs"
              />
              {searchKw && (
                <button
                  type="button"
                  onClick={() => setSearchKw('')}
                  aria-label="Xóa từ khóa"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              className="w-full sm:w-auto h-10 sm:h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium sm:max-w-[200px]"
            >
              <option value="ALL_FILTER">Tất cả dịch vụ ({quotes.length})</option>
              <option value="ALL">Báo giá dùng chung</option>
              {serviceOptions.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>

            <div className="grid grid-cols-4 sm:inline-flex w-full sm:w-auto rounded-lg border border-slate-200 bg-slate-50 p-0.5 shrink-0">
              {(
                [
                  { id: 'ALL', label: 'Tất cả' },
                  { id: 'PDF', label: 'PDF' },
                  { id: 'WORD', label: 'Word' },
                  { id: 'OTHER', label: 'Khác' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFormatFilter(tab.id)}
                  className={`h-8 sm:h-auto px-2.5 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                    formatFilter === tab.id
                      ? 'bg-white text-[#005aab] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* List */}
          {loading ? (
            <div className="p-6 text-xs text-slate-500 flex items-center justify-center gap-2 border border-slate-200 rounded-xl">
              <Loader2 className="w-4 h-4 animate-spin text-[#005aab]" />
              <span>Đang tải kho báo giá...</span>
            </div>
          ) : visibleQuotes.length === 0 ? (
            <div className="p-8 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-center space-y-2 flex-1 flex flex-col items-center justify-center">
              <FolderOpen className="w-8 h-8 text-slate-400" />
              <div className="text-xs font-bold text-slate-700">
                {quotes.length === 0
                  ? 'Chưa có file báo giá nào trong kho'
                  : 'Không có báo giá nào khớp bộ lọc'}
              </div>
              <p className="text-[11px] text-slate-500 max-w-md">
                Tải lên báo giá .doc, .docx, .pdf hoặc bảng tính để lưu trữ lâu dài và chọn nhanh khi tạo công việc.
              </p>
              <button
                type="button"
                onClick={() => setMobileUploadOpen(true)}
                className="lg:hidden mt-1 h-9 px-3.5 rounded-lg bg-[#005aab] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Mở khung tải file báo giá</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5 lg:max-h-[600px] lg:overflow-y-auto lg:pr-0.5">
              {visibleQuotes.map((q) => {
                const badge = getExtBadgeInfo(q.fileExt);
                const busy = busyQuoteId === q.id || reParsingQuoteId === q.id;
                const isReParsing = reParsingQuoteId === q.id;
                const isEditing = editingQuoteId === q.id;
                const canPreview = q.fileExt === 'pdf' || q.fileExt === 'image';
                const quotePackages = getQuotePackages(q);

                return (
                  <div
                    key={q.id}
                    className={`p-3.5 rounded-xl border transition space-y-2.5 ${
                      q.isDefault
                        ? 'bg-blue-50/35 border-blue-200'
                        : 'bg-white border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    {isEditing ? (
                      <div className="mobile-touch-form space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                              Tên báo giá
                            </label>
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium"
                            />
                          </div>
                          <div>
                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                              Dịch vụ áp dụng
                            </label>
                            <select
                              value={editServiceName}
                              onChange={(e) => setEditServiceName(e.target.value)}
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs"
                            >
                              <option value="ALL">Mọi dịch vụ</option>
                              {serviceOptions.map((svc) => (
                                <option key={svc} value={svc}>
                                  {svc}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                              Gói cước mặc định
                            </label>
                            <input
                              type="text"
                              value={editPackageName}
                              onChange={(e) => setEditPackageName(e.target.value)}
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                            />
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <div>
                              <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                                Chu kỳ (th)
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={editCycleMonths}
                                onChange={(e) => setEditCycleMonths(e.target.value)}
                                className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                                Phí DV
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={editFeePreTax}
                                onChange={(e) => setEditFeePreTax(e.target.value)}
                                className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                                Phí TB
                              </label>
                              <input
                                type="number"
                                min={0}
                                value={editEquipmentFee}
                                onChange={(e) => setEditEquipmentFee(e.target.value)}
                                className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                              />
                            </div>
                          </div>
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="Ghi chú báo giá..."
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                            />
                          </div>
                        </div>

                        {/* Extracted packages editor */}
                        <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-slate-700">
                              Danh sách các gói cước bóc tách ({editPackages.length})
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setEditPackages((prev) => [
                                  ...prev,
                                  {
                                    id: `pkg_${Date.now()}_${prev.length}`,
                                    packageName: '',
                                    cycleMonths: 12,
                                  },
                                ])
                              }
                              className="h-6 px-2 rounded bg-white hover:bg-blue-50 border border-blue-200 text-[#005aab] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Thêm gói</span>
                            </button>
                          </div>

                          {editPackages.length > 0 && (
                            <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                              {editPackages.map((pkg, pIdx) => (
                                <div
                                  key={pkg.id || pIdx}
                                  className="grid grid-cols-12 gap-1.5 items-center bg-white p-1.5 rounded border border-slate-200"
                                >
                                  <input
                                    type="text"
                                    value={pkg.packageName}
                                    onChange={(e) =>
                                      setEditPackages((prev) =>
                                        prev.map((item, idx) =>
                                          idx === pIdx
                                            ? { ...item, packageName: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="Tên gói cước"
                                    className="col-span-5 h-7 px-2 rounded border border-slate-300 text-[11px]"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={pkg.cycleMonths ?? ''}
                                    onChange={(e) =>
                                      setEditPackages((prev) =>
                                        prev.map((item, idx) =>
                                          idx === pIdx
                                            ? {
                                                ...item,
                                                cycleMonths:
                                                  e.target.value === ''
                                                    ? undefined
                                                    : Number(e.target.value),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="Tháng"
                                    className="col-span-2 h-7 px-1.5 rounded border border-slate-300 text-[11px] tabular-nums"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={pkg.feePreTax ?? ''}
                                    onChange={(e) =>
                                      setEditPackages((prev) =>
                                        prev.map((item, idx) =>
                                          idx === pIdx
                                            ? {
                                                ...item,
                                                feePreTax:
                                                  e.target.value === ''
                                                    ? undefined
                                                    : Number(e.target.value),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="Phí DV"
                                    className="col-span-2 h-7 px-1.5 rounded border border-slate-300 text-[11px] tabular-nums"
                                  />
                                  <input
                                    type="number"
                                    min={0}
                                    value={pkg.equipmentFee ?? ''}
                                    onChange={(e) =>
                                      setEditPackages((prev) =>
                                        prev.map((item, idx) =>
                                          idx === pIdx
                                            ? {
                                                ...item,
                                                equipmentFee:
                                                  e.target.value === ''
                                                    ? undefined
                                                    : Number(e.target.value),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="Phí TB"
                                    className="col-span-2 h-7 px-1.5 rounded border border-slate-300 text-[11px] tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditPackages((prev) =>
                                        prev.filter((_, idx) => idx !== pIdx)
                                      )
                                    }
                                    title="Xóa dòng gói này"
                                    className="col-span-1 h-7 rounded bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center cursor-pointer"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingQuoteId(null)}
                            className="h-7 px-3 rounded border border-slate-300 bg-white text-slate-600 text-[11px] font-semibold cursor-pointer"
                          >
                            Hủy
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleSaveEditMeta(q)}
                            className="h-7 px-3 rounded bg-[#005aab] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Lưu thay đổi</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-bold shrink-0 ${badge.badgeClass}`}
                              >
                                {badge.label}
                              </span>
                              <span className="text-xs sm:text-sm font-bold text-slate-900 truncate">
                                {q.name}
                              </span>
                              {q.isDefault && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
                                  <span>Mặc định</span>
                                </span>
                              )}
                              {quotePackages.length > 0 && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold tabular-nums">
                                  <Sparkles className="w-2.5 h-2.5" />
                                  <span>{quotePackages.length} gói gợi ý</span>
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                              <span className="font-medium text-slate-700">
                                {q.serviceName === 'ALL' ? 'Mọi dịch vụ' : q.serviceName}
                              </span>
                              <span>·</span>
                              <span className="truncate max-w-[240px]">{q.fileName}</span>
                              <span>·</span>
                              <span className="tabular-nums">{formatFileSize(q.sizeBytes)}</span>
                              {q.updatedAt && (
                                <>
                                  <span>·</span>
                                  <span className="tabular-nums">
                                    {formatDateShortVN(q.updatedAt)}
                                  </span>
                                </>
                              )}
                            </div>

                            {(q.aiSummary || q.note) && (
                              <p className="text-[11px] text-slate-600 italic">
                                {q.note || q.aiSummary}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => onCreateRecordFromQuote(q, quotePackages[0])}
                              className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition cursor-pointer whitespace-nowrap"
                            >
                              <FilePlus2 className="w-3.5 h-3.5" />
                              <span>Tạo công việc</span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                setPdfBuilderState({
                                  open: true,
                                  quote: q,
                                  pkg: quotePackages[0] || null,
                                })
                              }
                              title="Tạo file Báo giá PDF có logo VNPT từ mẫu này để gửi khách"
                              className="h-9 sm:h-8 px-3 sm:px-2.5 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1 shadow-2xs transition cursor-pointer whitespace-nowrap"
                            >
                              <ReceiptText className="w-3.5 h-3.5" />
                              <span>Báo giá PDF</span>
                            </button>

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleReParseQuote(q)}
                              title="Cho AI đọc lại file để bóc tách danh sách gói cước"
                              className="h-9 sm:h-8 px-2.5 sm:px-2 rounded-lg bg-white hover:bg-blue-50 text-[#005aab] border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60"
                            >
                              {isReParsing ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5" />
                              )}
                              <span>{isReParsing ? 'Đang đọc...' : 'Đọc lại AI'}</span>
                            </button>

                            {canPreview && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handlePreviewQuote(q)}
                                title="Xem nhanh nội dung báo giá"
                                className="h-9 sm:h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5 text-[#005aab]" />
                                <span>Xem</span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDownloadQuote(q)}
                              title="Tải file báo giá về máy"
                              className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>

                            {!q.isDefault && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleSetDefault(q)}
                                title="Đặt làm báo giá mặc định cho dịch vụ"
                                className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg bg-white hover:bg-amber-50 text-amber-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Star className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => startEditMeta(q)}
                              title="Sửa tên, gói cước, đơn giá gợi ý"
                              className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>

                            {confirmDeleteId === q.id ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleConfirmDelete(q)}
                                  className="h-9 sm:h-8 px-2.5 rounded-lg bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Xóa
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="h-9 sm:h-8 px-2.5 rounded-lg bg-white border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                                >
                                  Hủy
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(q.id)}
                                title="Xóa báo giá"
                                className="h-9 w-9 sm:h-8 sm:w-8 rounded-lg bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {quotePackages.length > 0 && (() => {
                          const isExpanded = Boolean(expandedPkgQuoteIds[q.id]);
                          const visiblePkgs = isExpanded
                            ? quotePackages
                            : quotePackages.slice(0, 4);
                          return (
                            <div className="pt-2 border-t border-slate-100 space-y-1.5">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                {visiblePkgs.map((pkg, idx) => (
                                  <button
                                    key={pkg.id || idx}
                                    type="button"
                                    onClick={() => onCreateRecordFromQuote(q, pkg)}
                                    title="Bấm để tạo công việc với gói cước này"
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-50/80 hover:bg-blue-50/70 border border-slate-200 hover:border-[#005aab] flex items-center justify-between gap-2 text-left transition cursor-pointer group"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <div className="text-[11.5px] font-bold text-slate-800 group-hover:text-[#005aab] truncate">
                                        {pkg.packageName}
                                      </div>
                                      <div className="flex items-center gap-1.5 text-[10.5px] text-slate-500 tabular-nums mt-0.5">
                                        <span>
                                          {pkg.cycleMonths !== undefined && pkg.cycleMonths > 0
                                            ? `${pkg.cycleMonths} tháng`
                                            : 'Theo gói'}
                                        </span>
                                        {pkg.equipmentFee !== undefined && pkg.equipmentFee > 0 && (
                                          <span className="text-purple-700 font-medium">
                                            · TB {formatVND(pkg.equipmentFee)}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      {pkg.feePreTax !== undefined && pkg.feePreTax > 0 && (
                                        <span className="text-[11.5px] font-bold text-[#005aab] tabular-nums">
                                          {formatVND(pkg.feePreTax)}
                                        </span>
                                      )}
                                      <span className="px-1.5 py-0.5 rounded bg-white group-hover:bg-[#005aab] text-emerald-700 group-hover:text-white border border-emerald-200 group-hover:border-[#005aab] text-[10px] font-bold transition whitespace-nowrap">
                                        Chọn
                                      </span>
                                    </div>
                                  </button>
                                ))}
                              </div>
                              {quotePackages.length > 4 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedPkgQuoteIds((prev) => ({
                                      ...prev,
                                      [q.id]: !prev[q.id],
                                    }))
                                  }
                                  className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                                >
                                  {isExpanded
                                    ? 'Thu gọn danh sách gói'
                                    : `Xem thêm ${quotePackages.length - 4} gói khác...`}
                                </button>
                              )}
                            </div>
                          );
                        })()}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Inline File Preview Modal (PDF / Image) */}
      {previewState && (
        <div
          className="animate-modal-backdrop fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[95] flex items-center justify-center p-3 sm:p-6"
          onClick={() => setPreviewState(null)}
        >
          <div
            className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-4xl w-full h-[86vh] flex flex-col overflow-hidden border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  {previewState.meta.name}
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  {previewState.meta.fileName} · {formatFileSize(previewState.meta.sizeBytes)}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onCreateRecordFromQuote(
                      previewState.meta,
                      getQuotePackages(previewState.meta)[0]
                    )
                  }
                  className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Tạo công việc</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadQuote(previewState.meta)}
                  className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải về</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-slate-100 overflow-hidden flex items-center justify-center p-2">
              {previewState.meta.fileExt === 'image' ? (
                <img
                  src={previewState.blobUrl}
                  alt={previewState.meta.name}
                  className="max-w-full max-h-full object-contain rounded-lg shadow-sm"
                />
              ) : (
                <iframe
                  src={previewState.blobUrl}
                  title={previewState.meta.name}
                  className="w-full h-full rounded-lg bg-white border border-slate-200"
                />
              )}
            </div>
          </div>
        </div>
      )}
      <QuotePdfBuilderModal
        open={pdfBuilderState.open}
        onClose={() => setPdfBuilderState({ open: false, quote: null, pkg: null })}
        quotes={quotes}
        initialQuote={pdfBuilderState.quote}
        initialPackage={pdfBuilderState.pkg}
        targetUsername={targetUsername}
        targetProfile={targetProfile}
        records={records}
        savedCustomers={savedCustomers}
        showToast={showToast}
      />
    </section>
  );
};
