import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckSquare,
  Copy,
  Download,
  FileCode,
  FileUp,
  FolderOpen,
  Layers,
  Loader2,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { ToastType } from '../types';
import { IllustratedEmblem } from './VisualEmblems';
import {
  ALL_KNOWN_MERGE_TAGS,
  CustomWordDocKind,
  CustomWordTemplateMeta,
  MAX_WORD_TEMPLATE_BYTES,
  WORD_MERGE_TAG_GROUPS,
  deleteWordTemplate,
  saveWordTemplate,
  setWordTemplateAsDefault,
  getWordTemplateBinary,
  getWordTemplateOriginalBinary,
} from '../utils/wordTemplateStore';
import {
  AiTemplateAutoTagModal,
  AutoTagTemplateSource,
} from './AiTemplateAutoTagModal';
import {
  convertFilesToTemplateSource,
  isDocxTemplateFile,
  isZipDocxBinary,
} from '../utils/aiWorkspaceTools';
import { isPdfBinary } from '../utils/pdfOverlayTemplate';

interface ContractTemplatesViewProps {
  targetUsername: string;
  services: string[];
  templates: CustomWordTemplateMeta[];
  loading: boolean;
  onRefresh: () => Promise<void> | void;
  onBackToRecords: () => void;
  onOpenAiTemplateBuilder?: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const DOC_KIND_LABELS: Record<CustomWordDocKind, string> = {
  CONTRACT: 'Hợp đồng dịch vụ',
  HANDOVER: 'Biên bản bàn giao',
  LIQUIDATION: 'Biên bản thanh lý',
  APPENDIX: 'Phụ lục gia hạn',
  DRAFT_INVOICE: 'Hóa đơn nháp',
};

function formatFileSize(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

export const ContractTemplatesView: React.FC<ContractTemplatesViewProps> = ({
  targetUsername,
  services,
  templates,
  loading,
  onRefresh,
  onBackToRecords,
  onOpenAiTemplateBuilder,
  showToast,
}) => {
  const [selectedServiceFilter, setSelectedServiceFilter] = useState<string>('ALL_FILTER');
  const [selectedDocKindFilter, setSelectedDocKindFilter] = useState<'ALL' | CustomWordDocKind>('ALL');
  const [uploadServiceName, setUploadServiceName] = useState<string>('ALL');
  const [uploadDocKind, setUploadDocKind] = useState<CustomWordDocKind>('CONTRACT');
  const [uploadTemplateName, setUploadTemplateName] = useState('');
  const [setAsDefaultOnUpload, setSetAsDefaultOnUpload] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [downloadingStarter, setDownloadingStarter] = useState(false);
  const [openingQuickKind, setOpeningQuickKind] = useState<CustomWordDocKind | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);
  const [autoTagSource, setAutoTagSource] = useState<AutoTagTemplateSource | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadModeRef = useRef<'DIRECT' | 'AI_EDIT'>('DIRECT');

  const serviceOptions = useMemo(() => {
    const merged = new Set<string>();
    services.forEach((s) => {
      const clean = s.trim();
      if (clean) merged.add(clean);
    });
    templates.forEach((t) => {
      if (t.serviceName && t.serviceName !== 'ALL') {
        merged.add(t.serviceName.trim());
      }
    });
    return Array.from(merged);
  }, [services, templates]);

  const templatesByServiceMap = useMemo(() => {
    const map = new Map<string, CustomWordTemplateMeta[]>();
    templates.forEach((tpl) => {
      const key = tpl.serviceName || 'ALL';
      const arr = map.get(key) || [];
      arr.push(tpl);
      map.set(key, arr);
    });
    return map;
  }, [templates]);

  const visibleTemplates = useMemo(() => {
    return templates.filter((t) => {
      if (t.docKind === 'DRAFT_INVOICE') {
        return false;
      }
      if (
        selectedServiceFilter !== 'ALL_FILTER' &&
        t.serviceName.trim().toLowerCase() !== selectedServiceFilter.trim().toLowerCase()
      ) {
        return false;
      }
      if (selectedDocKindFilter !== 'ALL' && t.docKind !== selectedDocKindFilter) {
        return false;
      }
      return true;
    });
  }, [templates, selectedServiceFilter, selectedDocKindFilter]);

  const filteredTagGroups = useMemo(() => {
    const q = tagFilter.trim().toLowerCase();
    if (!q) return WORD_MERGE_TAG_GROUPS;
    return WORD_MERGE_TAG_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (item) =>
          item.tag.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q) ||
          item.example.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [tagFilter]);

  const handleSelectServiceChip = (svc: string) => {
    setSelectedServiceFilter(svc);
    if (svc === 'ALL_FILTER') {
      setUploadServiceName('ALL');
    } else {
      setUploadServiceName(svc);
    }
  };

  const handleUploadTemplateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const uploadMode = pendingUploadModeRef.current;

    setUploadError('');
    if (files.some((f) => f.size > MAX_WORD_TEMPLATE_BYTES)) {
      setUploadError('Dung lượng mỗi tệp tải lên vượt quá giới hạn 15 MB.');
      return;
    }

    const primary = files[0];
    setUploading(true);
    try {
      if (files.length === 1 && isDocxTemplateFile(primary)) {
        const arrayBuffer = await primary.arrayBuffer();
        if (isZipDocxBinary(arrayBuffer)) {
          const { inspectDocxTemplate } = await import('../utils/customDocxMerge');
          const { detectedTags, delimiterMode } = inspectDocxTemplate(arrayBuffer);

          const cleanName =
            uploadTemplateName.trim() ||
            `${DOC_KIND_LABELS[uploadDocKind]}${
              uploadServiceName !== 'ALL' ? ` - ${uploadServiceName}` : ' chuẩn VNPT'
            } (${primary.name.replace(/\.docx$/i, '')})`;

          if (uploadMode === 'DIRECT') {
            const saved = await saveWordTemplate({
              ownerUsername: targetUsername,
              name: cleanName,
              serviceName: uploadServiceName,
              docKind: uploadDocKind,
              fileName: primary.name,
              originalFileName: primary.name,
              originalMimeType:
                primary.type ||
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              sizeBytes: primary.size,
              detectedTags,
              delimiterMode,
              isDefault: setAsDefaultOnUpload,
              binary: arrayBuffer,
              originalBinary: arrayBuffer.slice(0),
            });
            setUploadTemplateName('');
            await onRefresh();
            showToast(
              `Đã upload trực tiếp nguyên bản "${saved.name}" (${detectedTags.length} biến sẵn). Sẵn sàng xuất hợp đồng ngay!`,
              'success'
            );
            return;
          }

          setUploadTemplateName('');
          showToast(
            `Đang mở bản Word gốc "${primary.name}" & AI quét gợi ý gắn biến...`,
            'info'
          );
          setAutoTagSource({
            name: cleanName,
            fileName: primary.name,
            originalFileName: primary.name,
            originalMimeType:
              primary.type ||
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            originalBinary: arrayBuffer.slice(0),
            serviceName: uploadServiceName,
            docKind: uploadDocKind,
            isDefault: setAsDefaultOnUpload,
            binary: arrayBuffer,
          });
          return;
        }
      }

      // Non-DOCX or disguised .docx (.doc, PDF, ảnh, TXT, HTML, RTF, Excel)
      const tagCatalog = WORD_MERGE_TAG_GROUPS.flatMap((g) =>
        g.items
          .filter((item) => !item.tag.startsWith('{#') && !item.tag.startsWith('{/'))
          .map((item) => ({
            tag: item.tag,
            label: item.label,
            example: item.example,
          }))
      );

      const converted = await convertFilesToTemplateSource({
        files,
        docKindHint: uploadDocKind,
        serviceHint: uploadServiceName === 'ALL' ? 'AUTO' : uploadServiceName,
        availableServices: serviceOptions,
        tagCatalog,
        uploadMode,
      });

      const resolvedName = uploadTemplateName.trim() || converted.name;
      const resolvedService =
        uploadServiceName !== 'ALL' ? uploadServiceName : converted.serviceName;
      const resolvedDocKind = uploadDocKind || converted.docKind;

      const isPdfConverted =
        converted.templateFormat === 'PDF_OVERLAY' || isPdfBinary(converted.binary);

      if (uploadMode === 'DIRECT') {
        let detectedTags: string[] = [];
        let delimiterMode: 'single' | 'double' | 'none' = 'none';
        if (isPdfConverted) {
          const found = new Set<string>();
          (converted.pdfOverlayFields || []).forEach((f) => {
            const matches = (f.tag || '').matchAll(/\{([a-zA-Z0-9_.-]+)\}/g);
            for (const m of matches) {
              if (m[1]) found.add(m[1]);
            }
          });
          detectedTags = Array.from(found);
          delimiterMode = detectedTags.length > 0 ? 'single' : 'none';
        } else {
          const { inspectDocxTemplate } = await import('../utils/customDocxMerge');
          const inspected = inspectDocxTemplate(converted.binary);
          detectedTags = inspected.detectedTags;
          delimiterMode = inspected.delimiterMode;
        }
        const saved = await saveWordTemplate({
          ownerUsername: targetUsername,
          name: resolvedName,
          serviceName: resolvedService,
          docKind: resolvedDocKind,
          fileName: converted.fileName,
          originalFileName: converted.originalFileName,
          originalMimeType: converted.originalMimeType,
          defaultFontFamily: converted.defaultFontFamily,
          templateFormat: isPdfConverted ? 'PDF_OVERLAY' : 'DOCX',
          pdfOverlayFields: isPdfConverted ? converted.pdfOverlayFields : undefined,
          sizeBytes: converted.binary.byteLength,
          detectedTags,
          delimiterMode,
          isDefault: setAsDefaultOnUpload,
          binary: converted.binary,
          originalBinary: converted.originalBinary || converted.binary.slice(0),
        });
        setUploadTemplateName('');
        await onRefresh();
        showToast(
          `Đã upload nguyên vẹn "${saved.name}" (${detectedTags.length} biến trộn${
            isPdfConverted
              ? ' · Giữ nguyên 100% PDF gốc'
              : converted.defaultFontFamily
              ? ` · Font ${converted.defaultFontFamily}`
              : ''
          }) vào Kho mẫu mà không qua chỉnh sửa AI.`,
          'success'
        );
        return;
      }

      setUploadTemplateName('');
      showToast(
        isPdfConverted
          ? `Đã mở nguyên bản PDF "${converted.originalFileName}" (giữ 100% khung viền, logo & font gốc). Kiểm tra biến trong Khung sửa trước khi lưu.`
          : `Đã chuyển đủ nội dung gốc "${converted.originalFileName}" sang Word${
              converted.defaultFontFamily ? ` (Font gốc: ${converted.defaultFontFamily})` : ''
            }. Kiểm tra biến trong Khung sửa trước khi lưu.`,
        'info'
      );
      setAutoTagSource({
        name: resolvedName,
        fileName: converted.fileName,
        originalFileName: converted.originalFileName,
        originalMimeType: converted.originalMimeType,
        originalBinary: converted.originalBinary,
        defaultFontFamily: converted.defaultFontFamily,
        defaultFontSizePt: converted.defaultFontSizePt,
        serviceName: resolvedService,
        docKind: resolvedDocKind,
        isDefault: setAsDefaultOnUpload,
        binary: converted.binary,
        autoDetectMetadata: false,
        precomputedSummary: converted.templateSummary,
        precomputedMappings: converted.precomputedMappings,
        templateFormat: isPdfConverted ? 'PDF_OVERLAY' : 'DOCX',
        pdfOverlayFields: isPdfConverted ? converted.pdfOverlayFields : undefined,
        pdfPages: isPdfConverted ? converted.pdfPages : undefined,
        pdfSpans: isPdfConverted ? converted.pdfSpans : undefined,
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đọc hoặc chuyển đổi tệp hợp đồng.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenAutoTagForSaved = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      const stored = await getWordTemplateBinary(tpl.id, targetUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file mẫu này để phân tích.', 'error');
        return;
      }
      const isPdfTpl = tpl.templateFormat === 'PDF_OVERLAY' || isPdfBinary(stored.binary);
      setAutoTagSource({
        existingTemplateId: tpl.id,
        name: tpl.name,
        fileName: tpl.fileName,
        originalFileName: tpl.originalFileName || tpl.fileName,
        originalMimeType: tpl.originalMimeType,
        defaultFontFamily: tpl.defaultFontFamily,
        serviceName: tpl.serviceName,
        docKind: tpl.docKind,
        isDefault: Boolean(tpl.isDefault),
        binary: stored.binary,
        autoDetectMetadata: false,
        precomputedMappings: [],
        templateFormat: isPdfTpl ? 'PDF_OVERLAY' : 'DOCX',
        pdfOverlayFields: tpl.pdfOverlayFields,
      });
    } catch {
      showToast('Không thể mở dữ liệu mẫu Word.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleSetDefault = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      await setWordTemplateAsDefault(tpl.id, targetUsername);
      await onRefresh();
      showToast(
        `Đã đặt "${tpl.name}" làm mẫu mặc định cho ${
          tpl.serviceName === 'ALL' ? 'Mọi dịch vụ' : tpl.serviceName
        }.`,
        'success'
      );
    } catch {
      showToast('Không thể cập nhật mẫu mặc định.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleDownloadOriginal = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      const stored = await getWordTemplateOriginalBinary(tpl.id, targetUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file mẫu để tải lại.', 'error');
        return;
      }
      const blob = new Blob([stored.binary], {
        type:
          stored.mimeType ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      triggerBlobDownload(
        blob,
        stored.fileName || stored.meta.fileName || `${stored.meta.name}.docx`
      );
      showToast(`Đã tải file mẫu gốc: ${stored.fileName}`, 'success');
    } catch {
      showToast('Không thể tải file mẫu gốc.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleConfirmDelete = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      await deleteWordTemplate(tpl.id, targetUsername);
      setConfirmDeleteId(null);
      await onRefresh();
      showToast(`Đã xóa mẫu "${tpl.name}".`, 'info');
    } catch {
      showToast('Không thể xóa mẫu Word.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleOpenQuickWordDoc = async (kind: CustomWordDocKind) => {
    if (openingQuickKind) return;
    setOpeningQuickKind(kind);
    try {
      const targetSvc =
        selectedServiceFilter !== 'ALL_FILTER'
          ? selectedServiceFilter
          : uploadServiceName || 'ALL';
      const matching =
        templates.find(
          (t) =>
            t.docKind === kind &&
            t.isDefault &&
            (targetSvc === 'ALL' ||
              t.serviceName.trim().toLowerCase() === targetSvc.trim().toLowerCase())
        ) ||
        templates.find(
          (t) =>
            t.docKind === kind &&
            (targetSvc === 'ALL' ||
              t.serviceName.trim().toLowerCase() === targetSvc.trim().toLowerCase())
        ) ||
        templates.find((t) => t.docKind === kind);

      if (matching) {
        const stored = await getWordTemplateBinary(matching.id, targetUsername);
        if (stored) {
          const isPdfTpl =
            matching.templateFormat === 'PDF_OVERLAY' || isPdfBinary(stored.binary);
          setAutoTagSource({
            existingTemplateId: matching.id,
            name: matching.name,
            fileName: matching.fileName,
            originalFileName: matching.originalFileName || matching.fileName,
            originalMimeType: matching.originalMimeType,
            defaultFontFamily: matching.defaultFontFamily,
            serviceName: matching.serviceName,
            docKind: matching.docKind,
            isDefault: Boolean(matching.isDefault),
            binary: stored.binary,
            precomputedMappings: [],
            templateFormat: isPdfTpl ? 'PDF_OVERLAY' : 'DOCX',
            pdfOverlayFields: matching.pdfOverlayFields,
          });
          return;
        }
      }

      const { generateStarterPlaceholderDocx } = await import('../utils/customDocxMerge');
      const svcLabel =
        targetSvc !== 'ALL' ? targetSvc : services[0] || 'VNPT';
      const { blob, fileName } = await generateStarterPlaceholderDocx(svcLabel, kind);
      const binary = await blob.arrayBuffer();
      setAutoTagSource({
        name: `${DOC_KIND_LABELS[kind]} (${svcLabel})`,
        fileName,
        originalFileName: fileName,
        serviceName: targetSvc,
        docKind: kind,
        isDefault: true,
        binary,
        autoDetectMetadata: false,
        precomputedMappings: [],
      });
    } catch {
      showToast('Không thể mở phôi Word chuẩn.', 'error');
    } finally {
      setOpeningQuickKind(null);
    }
  };

  const handleDownloadStarter = async () => {
    if (downloadingStarter) return;
    setDownloadingStarter(true);
    try {
      const { generateStarterPlaceholderDocx } = await import('../utils/customDocxMerge');
      const svcLabel = uploadServiceName !== 'ALL' ? uploadServiceName : 'VNPT-CA';
      const { blob, fileName } = await generateStarterPlaceholderDocx(svcLabel, uploadDocKind);
      triggerBlobDownload(blob, fileName);
      showToast(`Đã tải mẫu có sẵn biến trộn (${DOC_KIND_LABELS[uploadDocKind]}): ${fileName}`, 'success');
    } catch {
      showToast('Không thể tạo file mẫu khởi tạo.', 'error');
    } finally {
      setDownloadingStarter(false);
    }
  };

  const handleCopyTag = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
      setCopiedTag(tag);
      showToast(`Đã chép ${tag} — dán trực tiếp vào file Word VNPT của bạn.`, 'success');
      window.setTimeout(() => {
        setCopiedTag((cur) => (cur === tag ? null : cur));
      }, 1400);
    } catch {
      showToast(`Hãy chép thủ công: ${tag}`, 'info');
    }
  };

  return (
    <section
      aria-label="Kho hợp đồng mẫu theo dịch vụ"
      className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden flex-1 flex flex-col"
    >
      {/* Top Header */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <IllustratedEmblem kind="contract" size={32} rounded="lg" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Hợp đồng mẫu theo từng dịch vụ
            </h2>
            <p className="text-xs text-slate-500">
              Tải mẫu chuẩn VNPT (.docx) và đặt làm mặc định cho từng dịch vụ — khi tạo công việc hoặc xuất hợp đồng sẽ tự chọn mẫu tương ứng
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenAiTemplateBuilder && (
            <button
              type="button"
              onClick={onOpenAiTemplateBuilder}
              className="h-8 px-3 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
              <span>AI Tách mẫu từ HĐ bất kỳ</span>
            </button>
          )}
          <button
            type="button"
            disabled={downloadingStarter}
            onClick={() => void handleDownloadStarter()}
            className="h-8 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            {downloadingStarter ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-[#005aab]" />
            )}
            <span>Tải mẫu khởi tạo có biến</span>
          </button>
          <button
            type="button"
            onClick={onBackToRecords}
            className="h-8 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại Bảng công việc</span>
          </button>
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="p-3.5 grid grid-cols-1 lg:grid-cols-12 gap-3.5 flex-1">
        {/* Column 1: Service Directory (3 cols) */}
        <div className="lg:col-span-3 space-y-2">
          <div className="text-xs font-bold text-slate-800 px-1">
            Chọn dịch vụ để xem &amp; tải mẫu
          </div>
          <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 overflow-hidden bg-slate-50/40 max-h-[520px] overflow-y-auto">
            <button
              type="button"
              onClick={() => handleSelectServiceChip('ALL_FILTER')}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                selectedServiceFilter === 'ALL_FILTER'
                  ? 'bg-blue-50 text-[#005aab] font-bold'
                  : 'hover:bg-slate-50 text-slate-700 font-medium'
              }`}
            >
              <span className="truncate">Tất cả mẫu đã lưu</span>
              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold tabular-nums">
                {templates.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSelectServiceChip('ALL')}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                selectedServiceFilter === 'ALL'
                  ? 'bg-blue-50 text-[#005aab] font-bold'
                  : 'hover:bg-slate-50 text-slate-700 font-medium'
              }`}
            >
              <span className="truncate">Mẫu dùng chung (Mọi DV)</span>
              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold tabular-nums">
                {(templatesByServiceMap.get('ALL') || []).length}
              </span>
            </button>

            {serviceOptions.map((svc) => {
              const svcTemplates = templatesByServiceMap.get(svc) || [];
              const hasDefault = svcTemplates.some((t) => t.isDefault);
              const active = selectedServiceFilter === svc;
              return (
                <button
                  key={svc}
                  type="button"
                  onClick={() => handleSelectServiceChip(svc)}
                  className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 transition cursor-pointer ${
                    active
                      ? 'bg-blue-50 text-[#005aab] font-bold'
                      : 'hover:bg-slate-50 text-slate-700 font-medium'
                  }`}
                >
                  <span className="truncate flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{svc}</span>
                    {hasDefault && (
                      <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                    )}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-bold tabular-nums shrink-0 ${
                      svcTemplates.length > 0
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-white text-slate-400 border-slate-200'
                    }`}
                  >
                    {svcTemplates.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Column 2: Upload & Template Cards (5 cols) */}
        <div className="lg:col-span-5 space-y-3">
          {/* Upload Panel */}
          <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <FileUp className="w-4 h-4 text-[#005aab]" />
              <span>Tải mẫu hợp đồng mới (Word, PDF, Ảnh, TXT...)</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dịch vụ áp dụng
                </label>
                <select
                  value={uploadServiceName}
                  onChange={(e) => setUploadServiceName(e.target.value)}
                  className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-medium"
                >
                  <option value="ALL">Mọi dịch vụ (Mẫu dùng chung)</option>
                  {serviceOptions.map((svc) => (
                    <option key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Loại văn bản
                </label>
                <select
                  value={uploadDocKind}
                  onChange={(e) => setUploadDocKind(e.target.value as CustomWordDocKind)}
                  className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-medium"
                >
                  <option value="CONTRACT">Hợp đồng dịch vụ</option>
                  <option value="HANDOVER">Biên bản bàn giao</option>
                  <option value="LIQUIDATION">Biên bản thanh lý</option>
                  <option value="APPENDIX">Phụ lục gia hạn</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tên hiển thị (tùy chọn)
              </label>
              <input
                type="text"
                value={uploadTemplateName}
                onChange={(e) => setUploadTemplateName(e.target.value)}
                placeholder={`VD: Mẫu ${uploadServiceName === 'ALL' ? 'VNPT chuẩn' : uploadServiceName} 2026`}
                className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={setAsDefaultOnUpload}
                onChange={(e) => setSetAsDefaultOnUpload(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-[#005aab]"
              />
              <span>Đặt làm mẫu mặc định cho dịch vụ này</span>
            </label>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".docx,.doc,.pdf,.txt,.md,.html,.htm,.rtf,.xlsx,.xls,.csv,image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
              onChange={(e) => void handleUploadTemplateFile(e)}
              className="hidden"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  pendingUploadModeRef.current = 'DIRECT';
                  fileInputRef.current?.click();
                }}
                className="h-9 px-3 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                title="Lưu nguyên bản file có sẵn biến vào Kho mẫu ngay mà không qua AI"
              >
                {uploading && pendingUploadModeRef.current === 'DIRECT' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <FileUp className="w-4 h-4" />
                )}
                <span>Upload trực tiếp (Giữ nguyên)</span>
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  pendingUploadModeRef.current = 'AI_EDIT';
                  fileInputRef.current?.click();
                }}
                className="h-9 px-3 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                title="Mở bản Word đầy đủ nguyên gốc & nhờ AI quét gợi ý gắn biến"
              >
                {uploading && pendingUploadModeRef.current === 'AI_EDIT' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>Tải lên &amp; AI chỉnh sửa biến</span>
              </button>
            </div>
            <p className="text-[10.5px] text-slate-500">
              Chọn <strong>Upload trực tiếp</strong> nếu file đã đặt sẵn biến {'{...}'}; chọn <strong>AI chỉnh sửa biến</strong> nếu muốn AI đọc đủ mọi trang và gợi ý gắn biến.
            </p>

            {uploadError && (
              <div className="p-2 rounded-md bg-rose-50 border border-rose-200 text-[11px] text-rose-700 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          {/* Quick Open Built-in Word Starters (Contract, Handover, Liquidation, Appendix) */}
          <div className="p-3 rounded-lg bg-blue-50/60 border border-blue-200 space-y-2">
            <div className="text-[11.5px] font-bold text-[#005aab] flex items-center justify-between gap-2">
              <span>Phôi Word gốc chuẩn — bấm để xem &amp; quét chọn / bấm đúp đặt biến</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {(['CONTRACT', 'HANDOVER', 'LIQUIDATION', 'APPENDIX'] as CustomWordDocKind[]).map((kind) => {
                const countForKind = templates.filter((t) => t.docKind === kind).length;
                const isBusy = openingQuickKind === kind;
                return (
                  <button
                    key={kind}
                    type="button"
                    disabled={Boolean(openingQuickKind)}
                    onClick={() => void handleOpenQuickWordDoc(kind)}
                    className="p-2 rounded-md bg-white hover:bg-blue-50 border border-blue-200 text-left transition cursor-pointer disabled:opacity-50"
                  >
                    <div className="text-[11.5px] font-bold text-slate-900 truncate flex items-center gap-1">
                      {isBusy && <Loader2 className="w-3 h-3 animate-spin text-[#005aab] shrink-0" />}
                      <span className="truncate">{DOC_KIND_LABELS[kind]}</span>
                    </div>
                    <div className="text-[10px] text-[#005aab] font-medium truncate">
                      {countForKind > 0 ? `Mở bản Word (${countForKind} mẫu)` : 'Mở phôi Word chuẩn'}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Saved Templates List */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <span className="text-xs font-bold text-slate-800">
                {selectedServiceFilter === 'ALL_FILTER'
                  ? `Tất cả mẫu đã lưu (${visibleTemplates.length})`
                  : selectedServiceFilter === 'ALL'
                  ? `Mẫu dùng chung (${visibleTemplates.length})`
                  : `Mẫu cho dịch vụ ${selectedServiceFilter} (${visibleTemplates.length})`}
              </span>
              <div className="inline-flex items-center gap-1 flex-wrap">
                {(
                  [
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'CONTRACT', label: 'Hợp đồng' },
                    { id: 'HANDOVER', label: 'Bàn giao' },
                    { id: 'LIQUIDATION', label: 'Thanh lý' },
                    { id: 'APPENDIX', label: 'Phụ lục' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setSelectedDocKindFilter(tab.id)}
                    className={`px-2 py-0.5 rounded text-[10.5px] font-semibold cursor-pointer border ${
                      selectedDocKindFilter === tab.id
                        ? 'bg-[#005aab] text-white border-[#005aab]'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div className="p-4 text-xs text-slate-500 flex items-center gap-2 border border-slate-200 rounded-lg">
                <Loader2 className="w-4 h-4 animate-spin text-[#005aab]" />
                <span>Đang tải danh sách mẫu...</span>
              </div>
            ) : visibleTemplates.length === 0 ? (
              <div className="p-6 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 text-center space-y-2">
                <FolderOpen className="w-7 h-7 text-slate-400 mx-auto" />
                <div className="text-xs font-semibold text-slate-700">
                  Chưa có mẫu riêng nào cho mục này
                </div>
                <p className="text-[11px] text-slate-500">
                  Hãy chọn file .docx chuẩn của VNPT ở khung trên để lưu và đặt làm mặc định cho dịch vụ.
                </p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[360px] overflow-y-auto pr-0.5">
                {visibleTemplates.map((tpl) => {
                  const recognizedCount = tpl.detectedTags.filter((t) =>
                    ALL_KNOWN_MERGE_TAGS.has(t)
                  ).length;
                  const busy = busyTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`p-3 rounded-lg border transition space-y-2 ${
                        tpl.isDefault
                          ? 'bg-blue-50/40 border-blue-200'
                          : 'bg-white border-slate-200'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {tpl.name}
                            </span>
                            {tpl.templateFormat === 'PDF_OVERLAY' && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                PDF Nguyên Bản
                              </span>
                            )}
                            {tpl.isDefault && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-500" />
                                <span>Mặc định</span>
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {tpl.fileName} · {formatFileSize(tpl.sizeBytes)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleOpenAutoTagForSaved(tpl)}
                            title="Mở file mẫu dạng Word để chỉnh sửa trực tiếp & AI tự gắn biến"
                            className={`h-7 px-2 rounded border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                              recognizedCount === 0
                                ? 'bg-[#005aab] hover:bg-[#00488a] text-white border-[#005aab]'
                                : 'bg-white hover:bg-blue-50 text-[#005aab] border-blue-200'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" />
                            <span>Sửa Word &amp; biến</span>
                          </button>
                          {!tpl.isDefault && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSetDefault(tpl)}
                              className="h-7 px-2 rounded bg-white hover:bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                              title="Đặt làm mẫu mặc định cho dịch vụ này"
                            >
                              Đặt mặc định
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDownloadOriginal(tpl)}
                            title="Tải về file mẫu gốc"
                            className="w-7 h-7 rounded bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteId === tpl.id ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleConfirmDelete(tpl)}
                                className="h-7 px-2 rounded bg-rose-600 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Xóa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-7 px-2 rounded bg-white border border-slate-300 text-slate-600 text-[11px] cursor-pointer"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(tpl.id)}
                              title="Xóa mẫu này"
                              className="w-7 h-7 rounded bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-600 tabular-nums">
                        <span className="font-semibold text-slate-700">
                          {tpl.serviceName === 'ALL' ? 'Mọi dịch vụ' : tpl.serviceName}
                        </span>
                        <span className="text-slate-300">·</span>
                        <span>{DOC_KIND_LABELS[tpl.docKind]}</span>
                        <span className="text-slate-300">·</span>
                        <span
                          className={`inline-flex items-center gap-1 font-medium ${
                            recognizedCount > 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              recognizedCount > 0 ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                          <span>
                            {recognizedCount > 0
                              ? `${recognizedCount} biến chuẩn`
                              : 'Chưa gắn biến trộn'}
                          </span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Checkbox Guide & 1-Click Copy Variables (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-3">
          {/* Quick guide for auto checkbox */}
          <div className="p-3 rounded-lg bg-blue-50/70 border border-blue-200 space-y-1.5 text-[11px]">
            <div className="font-bold text-[#005aab] flex items-center gap-1.5">
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Cách tích ô tự động ☑ / ☐ trong Word</span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-slate-700 leading-relaxed">
              <li>
                Mở file Word mẫu VNPT, <strong>xóa ký tự ô vuông ☐</strong> tại mục cần tích (VD: Tổ chức, Cấp mới, 1 năm).
              </li>
              <li>
                Bấm sao chép mã tương ứng bên dưới (như <code className="font-mono font-bold text-[#005aab]">{'{tick_to_chuc}'}</code>, <code className="font-mono font-bold text-[#005aab]">{'{tick_cap_moi}'}</code>, <code className="font-mono font-bold text-[#005aab]">{'{tick_1_nam}'}</code>) rồi dán vào đúng vị trí đó.
              </li>
              <li>
                Khi xuất hợp đồng, hệ thống tự điền <strong>☑</strong> vào mục được chọn và <strong>☐</strong> cho các ô còn lại.
              </li>
            </ol>
          </div>

          {/* Searchable Variable Dictionary */}
          <div className="p-3 rounded-lg bg-white border border-slate-200 flex-1 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <FileCode className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Bảng mã biến (bấm để copy)</span>
              </div>
              <div className="relative w-40">
                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  placeholder="Tìm biến..."
                  className="w-full h-7 pl-6 pr-6 rounded border border-slate-300 bg-slate-50 text-[11px]"
                />
                {tagFilter && (
                  <button
                    type="button"
                    onClick={() => setTagFilter('')}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-0.5">
              {filteredTagGroups.map((group) => (
                <div key={group.groupTitle} className="space-y-1">
                  <div className="text-[10.5px] font-bold text-[#005aab] uppercase tracking-wide sticky top-0 bg-white py-0.5">
                    {group.groupTitle}
                  </div>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const isCopied = copiedTag === item.tag;
                      return (
                        <button
                          key={item.tag}
                          type="button"
                          onClick={() => void handleCopyTag(item.tag)}
                          className={`w-full px-2.5 py-1.5 rounded border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            isCopied
                              ? 'bg-emerald-50 border-emerald-400'
                              : 'bg-slate-50/70 hover:bg-blue-50/60 border-slate-200'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-slate-900 truncate">
                              {item.tag}
                            </div>
                            <div className="text-[10.5px] text-slate-600 truncate">
                              {item.label}
                            </div>
                          </div>
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <AiTemplateAutoTagModal
        isOpen={Boolean(autoTagSource)}
        onClose={() => setAutoTagSource(null)}
        templateSource={autoTagSource}
        ownerUsername={targetUsername}
        services={services}
        onSavedTemplate={async (savedMeta, appliedCount) => {
          await onRefresh();
          showToast(
            `Đã gắn ${appliedCount} vị trí biến vào mẫu "${savedMeta.name}" (${savedMeta.detectedTags.length} biến hợp lệ).`,
            'success'
          );
        }}
        showToast={showToast}
      />
    </section>
  );
};
