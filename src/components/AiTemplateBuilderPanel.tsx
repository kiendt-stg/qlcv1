import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Eye,
  FileCode,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Maximize2,
  Minimize2,
  MousePointerClick,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { renderAsync } from 'docx-preview';
import { ToastType } from '../types';
import {
  AiTemplateAutoTagSuggestion,
  convertFilesToTemplateSource,
  isDocxTemplateFile,
  isZipDocxBinary,
  requestAiTemplateAutoTag,
  requestPdfOverlaySuggest,
} from '../utils/aiWorkspaceTools';
import {
  DocxApprovedAutoTag,
  DocxExtractedSlot,
  applyDocxAutoTags,
  applyDocxFontOverride,
  extractDocxTaggableSlots,
  generateStarterPlaceholderDocx,
  getSampleWordMergePreviewMap,
  inspectDocxTemplate,
  prepareDocxForInteractivePreview,
} from '../utils/customDocxMerge';
import {
  CustomWordDocKind,
  CustomWordTemplateMeta,
  MAX_WORD_TEMPLATE_BYTES,
  WORD_MERGE_TAG_GROUPS,
  getWordTemplateBinary,
  saveWordTemplate,
} from '../utils/wordTemplateStore';
import {
  PdfExtractedSpan,
  PdfOverlayField,
  PdfRenderedPageInfo,
  exportDocxFromPdfOverlay,
  extractPdfOverlayDocument,
  isPdfBinary,
} from '../utils/pdfOverlayTemplate';
import { PdfOverlayCanvas } from './PdfOverlayCanvas';

const ACCEPTED_TEMPLATE_FILES =
  '.docx,.doc,.pdf,.txt,.md,.html,.htm,.rtf,.xlsx,.xls,.csv,image/*,.jpg,.jpeg,.png,.webp,.heic,.heif';

export interface AutoTagTemplateSource {
  existingTemplateId?: string;
  name: string;
  fileName: string;
  originalFileName?: string;
  originalMimeType?: string;
  originalBinary?: ArrayBuffer;
  defaultFontFamily?: string;
  defaultFontSizePt?: number;
  serviceName: string;
  docKind: CustomWordDocKind;
  isDefault: boolean;
  binary: ArrayBuffer;
  autoDetectMetadata?: boolean;
  precomputedSummary?: string;
  precomputedMappings?: AiTemplateAutoTagSuggestion[];
  templateFormat?: 'DOCX' | 'PDF_OVERLAY';
  pdfOverlayFields?: PdfOverlayField[];
  pdfPages?: PdfRenderedPageInfo[];
  pdfSpans?: PdfExtractedSpan[];
}

interface EditableAutoTagRow {
  id: string;
  slotId: string;
  actionType: 'REPLACE_TEXT' | 'FILL_EMPTY';
  anchorText: string;
  targetSnippet: string;
  tag: string;
  confidence: 'HIGH' | 'MEDIUM';
  reason: string;
  selected: boolean;
  isManual?: boolean;
}

interface WordFloatingPickerState {
  slot: DocxExtractedSlot;
  mode: 'REPLACE_SELECTION' | 'EDIT_TAG' | 'EMPTY_CELL';
  selectedText: string;
  anchorText: string;
  beforeText: string;
  matchedRowId?: string;
  rect: { top: number; left: number; bottom: number };
}

interface AiTemplateBuilderPanelProps {
  ownerUsername: string;
  services: string[];
  existingTemplates?: CustomWordTemplateMeta[];
  initialSource?: AutoTagTemplateSource | null;
  isModal?: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onSavedTemplate: (savedMeta: CustomWordTemplateMeta, appliedCount: number) => Promise<void> | void;
  onOpenTemplatesLibrary?: () => void;
  onCancel?: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const DOC_KIND_LABELS: Record<CustomWordDocKind, string> = {
  CONTRACT: 'Hợp đồng dịch vụ',
  HANDOVER: 'Biên bản bàn giao',
  LIQUIDATION: 'Biên bản thanh lý',
  APPENDIX: 'Phụ lục gia hạn',
  DRAFT_INVOICE: 'Hóa đơn nháp',
};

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

function replaceSingleSnippet(
  source: string,
  anchorText: string,
  targetSnippet: string,
  replacement: string
): string {
  if (!targetSnippet) return source;
  if (anchorText) {
    const aIdx = source.indexOf(anchorText);
    if (aIdx !== -1) {
      const sIdx = anchorText.indexOf(targetSnippet);
      if (sIdx !== -1) {
        const replacedAnchor =
          anchorText.slice(0, sIdx) +
          replacement +
          anchorText.slice(sIdx + targetSnippet.length);
        return (
          source.slice(0, aIdx) +
          replacedAnchor +
          source.slice(aIdx + anchorText.length)
        );
      }
    }
  }
  const idx = source.indexOf(targetSnippet);
  if (idx !== -1) {
    return (
      source.slice(0, idx) +
      replacement +
      source.slice(idx + targetSnippet.length)
    );
  }
  return source;
}

function buildComposedSlotText(
  slot: DocxExtractedSlot | undefined,
  slotRows: EditableAutoTagRow[]
): string {
  if (!slot) return '';
  let text = slot.text || '';
  const activeRows = slotRows.filter((r) => r.selected);
  if (activeRows.length === 0) return text;

  if (slot.isEmptyCell) {
    const firstTag = activeRows[0]?.tag || '';
    return text.trim() ? text : firstTag;
  }

  for (const r of activeRows) {
    if (r.actionType === 'FILL_EMPTY') {
      if (!text.includes(r.tag)) {
        text = text ? `${text} ${r.tag}` : r.tag;
      }
    } else {
      text = replaceSingleSnippet(text, r.anchorText, r.targetSnippet, r.tag);
    }
  }
  return text;
}

function renderSamplePreviewLine(
  text: string,
  sampleMap: Record<string, string>
): string {
  return text.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (full, key: string) => {
    return Object.prototype.hasOwnProperty.call(sampleMap, key)
      ? sampleMap[key]
      : full;
  });
}

function normalizeWordDomText(input: string): string {
  return input.replace(/[\u2003\u2002\u00A0\t]+/g, ' ');
}

function getParagraphElementTextAndOffset(
  pEl: Element,
  targetContainer: Node,
  targetOffset: number
): { fullText: string; offset: number } {
  const fullText = normalizeWordDomText(pEl.textContent || '');
  try {
    const pre = document.createRange();
    pre.selectNodeContents(pEl);
    pre.setEnd(targetContainer, targetOffset);
    const offset = normalizeWordDomText(pre.toString()).length;
    return { fullText, offset: Math.max(0, Math.min(fullText.length, offset)) };
  } catch {
    return { fullText, offset: 0 };
  }
}

function scoreTagSuggestionRelevance(
  contextRaw: string,
  tagItem: { tag: string; label: string; example: string }
): number {
  const ctx = contextRaw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
  if (!ctx) return 0;

  const keywordsMap: Array<[RegExp, string[]]> = [
    [/(ten khach|ben a|don vi|cong ty|to chuc|co quan|kinh gui)/, ['{ten_khach_hang}', '{ten_khach_hang_hoa}']],
    [/(dai dien|ong\/ba|ong \/ ba|ho va ten|nguoi ky)/, ['{nguoi_dai_dien}', '{ten_nguoi_dai_dien}', '{ho_ten_khach_hang}']],
    [/(chuc vu)/, ['{chuc_vu_dai_dien}', '{chuc_vu}']],
    [/(ma so thue|mst)/, ['{ma_so_thue}']],
    [/(dia chi|tru so)/, ['{dia_chi}', '{dia_chi_khach_hang}']],
    [/(dien thoai|sdt|hotline|di dong|tel)/, ['{so_dien_thoai}', '{dien_thoai}']],
    [/(email|thu dien tu|mail)/, ['{email}', '{email_nhan_hoa_don}']],
    [/(so tai khoan|stk|ngan hang)/, ['{so_tai_khoan}', '{ngan_hang}']],
    [/(serial|token|usb)/, ['{serial_token}', '{ma_thiet_bi}']],
    [/(goi cuoc|ten goi|dich vu)/, ['{ten_goi_cuoc}', '{ten_dich_vu}']],
    [/(so hop dong|so hd|ma hop dong)/, ['{so_hop_dong}']],
    [/(so bien ban|bien ban)/, ['{so_bien_ban}']],
    [/(ngay ky|ngay ban giao|hieu luc|tu ngay|ngay\s*\.\.\.)/, ['{ngay_ban_giao}', '{ngay_ky}', '{ngay_hieu_luc}', '{ngay_hom_nay}']],
    [/(tong tien|thanh tien|gia tri|so tien|phi|cuoc)/, ['{tong_sau_thue}', '{thanh_tien}', '{tong_truoc_thue}', '{tien_bang_chu}']],
    [/(thanh ly|hop dong goc|da thanh toan|con lai|ly do thanh ly|quyet toan)/, ['{so_hop_dong_goc}', '{ngay_ky_hd_goc}', '{ngay_thanh_ly}', '{ly_do_thanh_ly}', '{gia_tri_da_thanh_toan}', '{gia_tri_con_lai}']],
    [/(cccd|cmnd|so dinh danh)/, ['{cccd_dai_dien}', '{ngay_cap_cccd}']],
    [/(mau so|ky hieu mau)/, ['{mau_so_hoa_don}', '{ky_hieu_hoa_don}']],
    [/(ky hieu hoa don|ky hieu)/, ['{ky_hieu_hoa_don}', '{mau_so_hoa_don}']],
    [/(so hoa don|so hd|hoa don so)/, ['{so_hoa_don_nhap}', '{so_hoa_don}']],
    [/(hinh thuc thanh toan|tm\/ck|chuyen khoan)/, ['{hinh_thuc_thanh_toan}']],
    [/(don vi ban|nguoi ban|ben ban)/, ['{ten_don_vi_ban}', '{mst_don_vi_ban}', '{dia_chi_don_vi_ban}', '{stk_don_vi_ban}']],
    [/(don vi mua|nguoi mua|ten don vi)/, ['{ten_don_vi_mua}', '{ten_nguoi_mua_hang}', '{ten_khach_hang}']],
    [/(cong tien hang|tien hang)/, ['{tong_tien_hang_so}', '{tong_tien_hang}']],
    [/(thue suat|gtgt|vat)/, ['{thue_suat_gtgt}', '{tien_thue_gtgt_so}', '{tien_vat_so}']],
    [/(tong cong tien thanh toan|tong thanh toan)/, ['{tong_tien_thanh_toan_so}', '{tong_tien_thanh_toan}', '{tong_sau_thue_so}']],
  ];

  let score = 0;
  for (const [regex, tags] of keywordsMap) {
    if (regex.test(ctx) && tags.includes(tagItem.tag)) {
      score += 10;
    }
  }

  const labelNorm = `${tagItem.label} ${tagItem.tag}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[{}_.-]/g, ' ');
  for (const token of labelNorm.split(/\s+/)) {
    if (token.length >= 3 && ctx.includes(token)) {
      score += 2;
    }
  }
  return score;
}

function highlightTagsNodes(text: string): React.ReactNode {
  if (!text) return null;
  const parts = text.split(/(\{[a-zA-Z0-9_.-]+\})/g);
  return parts.map((part, idx) =>
    /^\{[a-zA-Z0-9_.-]+\}$/.test(part) ? (
      <span
        key={idx}
        className="inline-block px-1 py-0.2 rounded bg-blue-100 text-[#005aab] font-mono font-semibold text-[11px] mx-0.5"
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export const AiTemplateBuilderPanel: React.FC<AiTemplateBuilderPanelProps> = ({
  ownerUsername,
  services,
  existingTemplates = [],
  initialSource = null,
  isModal = false,
  isFullscreen: controlledFullscreen,
  onToggleFullscreen,
  onSavedTemplate,
  onOpenTemplatesLibrary,
  onCancel,
  showToast,
}) => {
  const [source, setSource] = useState<AutoTagTemplateSource | null>(initialSource);
  const [uploadServiceHint, setUploadServiceHint] = useState<string>('AUTO');
  const [uploadDocKindHint, setUploadDocKindHint] = useState<CustomWordDocKind | 'AUTO'>('AUTO');

  // Editable template metadata inside the Edit Frame
  const [metaName, setMetaName] = useState('');
  const [metaService, setMetaService] = useState('ALL');
  const [metaDocKind, setMetaDocKind] = useState<CustomWordDocKind>('CONTRACT');
  const [metaIsDefault, setMetaIsDefault] = useState(true);

  const [slots, setSlots] = useState<DocxExtractedSlot[]>([]);
  const [syntheticSlots, setSyntheticSlots] = useState<DocxExtractedSlot[]>([]);
  const [rows, setRows] = useState<EditableAutoTagRow[]>([]);
  const [manualLineEdits, setManualLineEdits] = useState<Record<string, string>>({});
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [activeWordSlotId, setActiveWordSlotId] = useState<string | null>(null);
  const [activeTagPickerSlotId, setActiveTagPickerSlotId] = useState<string | null>(null);

  // Native PDF overlay editor state (100% layout & font preservation)
  const [pdfPages, setPdfPages] = useState<PdfRenderedPageInfo[]>([]);
  const [pdfSpans, setPdfSpans] = useState<PdfExtractedSpan[]>([]);
  const [pdfFields, setPdfFields] = useState<PdfOverlayField[]>([]);
  const [selectedPdfFieldId, setSelectedPdfFieldId] = useState<string | null>(null);

  // Word authentic preview & floating selection picker
  const [wordPreviewRendering, setWordPreviewRendering] = useState(false);
  const [wordPreviewError, setWordPreviewError] = useState('');
  const [renderedPageCount, setRenderedPageCount] = useState(0);
  const [inlineFullscreen, setInlineFullscreen] = useState(false);
  const isEffectiveFullscreen = controlledFullscreen ?? inlineFullscreen;
  const [showMetaDetails, setShowMetaDetails] = useState(!isModal);
  const [wordZoomMode, setWordZoomMode] = useState<'FIT' | '0.9' | '1' | '1.15'>('FIT');
  const [autoFitZoom, setAutoFitZoom] = useState(1);
  const [docFontFamily, setDocFontFamily] = useState<string>('ORIGINAL');
  const [docFontSizePt, setDocFontSizePt] = useState<number>(0);

  const [floatingPicker, setFloatingPicker] = useState<WordFloatingPickerState | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [pickerCustomTag, setPickerCustomTag] = useState('');
  const [pickerInlineEditOpen, setPickerInlineEditOpen] = useState(false);
  const [pickerInlineText, setPickerInlineText] = useState('');

  const [templateSummary, setTemplateSummary] = useState('');
  const [scanning, setScanning] = useState(false);
  const [convertingLabel, setConvertingLabel] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [scanError, setScanError] = useState('');
  const [applying, setApplying] = useState(false);
  const [savedSuccessMeta, setSavedSuccessMeta] = useState<CustomWordTemplateMeta | null>(null);

  // Edit frame view controls
  const [editorMode, setEditorMode] = useState<'WORD_PAGE' | 'DOC_FRAME' | 'TAG_TABLE'>('WORD_PAGE');
  const [lineFilterMode, setLineFilterMode] = useState<'ALL' | 'TAGGED_OR_EDITED'>('ALL');
  const [showSamplePreview, setShowSamplePreview] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tagSidebarFilter, setTagSidebarFilter] = useState('');
  const [customTagInput, setCustomTagInput] = useState('');
  const [confidenceFilter, setConfidenceFilter] = useState<'ALL' | 'HIGH'>('ALL');

  // Manual row builder in tag table
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualSlotId, setManualSlotId] = useState('');
  const [manualSnippet, setManualSnippet] = useState('');
  const [manualTag, setManualTag] = useState('{ten_khach_hang}');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadModeRef = useRef<'DIRECT' | 'AI_EDIT'>('AI_EDIT');
  const lineInputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({});
  const wordScrollRef = useRef<HTMLDivElement | null>(null);
  const wordHostRef = useRef<HTMLDivElement | null>(null);
  const floatingPopoverRef = useRef<HTMLDivElement | null>(null);
  const pickerSearchInputRef = useRef<HTMLInputElement | null>(null);
  const samplePreviewMap = useMemo(() => getSampleWordMergePreviewMap(), []);

  const serviceOptions = useMemo(() => {
    const merged = new Set<string>();
    services.forEach((s) => {
      const clean = s.trim();
      if (clean) merged.add(clean);
    });
    if (metaService && metaService !== 'ALL') {
      merged.add(metaService.trim());
    }
    return Array.from(merged);
  }, [services, metaService]);

  const selectableGroups = useMemo(
    () =>
      WORD_MERGE_TAG_GROUPS.map((g) => ({
        groupTitle: g.groupTitle,
        items: g.items.filter(
          (item) => !item.tag.startsWith('{#') && !item.tag.startsWith('{/')
        ),
      })).filter((g) => g.items.length > 0),
    []
  );

  const tagCatalogFlat = useMemo(
    () =>
      selectableGroups.flatMap((g) =>
        g.items.map((item) => ({
          tag: item.tag,
          label: item.label,
          example: item.example,
        }))
      ),
    [selectableGroups]
  );

  const allInteractiveSlots = useMemo(
    () => [...slots, ...syntheticSlots],
    [slots, syntheticSlots]
  );

  const slotMap = useMemo(() => {
    const map = new Map<string, DocxExtractedSlot>();
    allInteractiveSlots.forEach((s) => map.set(s.slotId, s));
    return map;
  }, [allInteractiveSlots]);

  const filteredSidebarTagGroups = useMemo(() => {
    const q = tagSidebarFilter.trim().toLowerCase();
    if (!q) return selectableGroups;
    return selectableGroups
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (item) =>
            item.tag.toLowerCase().includes(q) ||
            item.label.toLowerCase().includes(q) ||
            item.example.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [selectableGroups, tagSidebarFilter]);

  const rowsBySlotMap = useMemo(() => {
    const map = new Map<string, EditableAutoTagRow[]>();
    rows.forEach((r) => {
      const list = map.get(r.slotId) || [];
      list.push(r);
      map.set(r.slotId, list);
    });
    return map;
  }, [rows]);

  const isPdfOverlayMode = Boolean(
    source && (source.templateFormat === 'PDF_OVERLAY' || isPdfBinary(source.binary))
  );

  const runScan = async (targetSource: AutoTagTemplateSource, forceRescan = false) => {
    setScanning(true);
    setScanError('');
    setTemplateSummary('');
    setSavedSuccessMeta(null);
    setRows([]);
    setManualLineEdits({});
    setEditingSlotId(null);
    setActiveWordSlotId(null);
    setActiveTagPickerSlotId(null);
    setFloatingPicker(null);
    setSyntheticSlots([]);
    setSlots([]);
    setPdfPages([]);
    setPdfSpans([]);
    setPdfFields([]);
    setSelectedPdfFieldId(null);
    setWordPreviewError('');

    try {
      const isPdfMode =
        targetSource.templateFormat === 'PDF_OVERLAY' || isPdfBinary(targetSource.binary);

      if (isPdfMode) {
        const extractedPdf =
          !forceRescan && targetSource.pdfPages && targetSource.pdfPages.length > 0
            ? {
                pageCount: targetSource.pdfPages.length,
                defaultFontFamily: targetSource.defaultFontFamily || 'Times New Roman',
                defaultFontSizePt: targetSource.defaultFontSizePt || 10.5,
                pages: targetSource.pdfPages,
                spans: targetSource.pdfSpans || [],
              }
            : await extractPdfOverlayDocument(targetSource.binary);

        setPdfPages(extractedPdf.pages);
        setPdfSpans(extractedPdf.spans);
        setRenderedPageCount(extractedPdf.pageCount);
        setEditorMode('WORD_PAGE');

        if (!forceRescan && Array.isArray(targetSource.pdfOverlayFields)) {
          setPdfFields(targetSource.pdfOverlayFields);
          setTemplateSummary(
            targetSource.precomputedSummary ||
              `Giữ nguyên 100% file PDF gốc "${
                targetSource.originalFileName || targetSource.fileName
              }" (${extractedPdf.pageCount} trang, ${targetSource.pdfOverlayFields.length} vị trí biến). Bấm trực tiếp lên bất kỳ chữ nào hoặc khoanh vùng trống trên bản PDF để gắn/đổi biến.`
          );
          return;
        }

        const aiOverlay = await requestPdfOverlaySuggest({
          fileName: targetSource.originalFileName || targetSource.fileName,
          docKind: targetSource.autoDetectMetadata ? 'AUTO' : targetSource.docKind,
          serviceName:
            targetSource.autoDetectMetadata && targetSource.serviceName === 'ALL'
              ? 'AUTO'
              : targetSource.serviceName,
          availableServices: services,
          spans: extractedPdf.spans,
          tagCatalog: tagCatalogFlat,
        });

        setPdfFields(aiOverlay.fields);
        if (targetSource.autoDetectMetadata) {
          if (aiOverlay.detectedServiceName) setMetaService(aiOverlay.detectedServiceName);
          if (aiOverlay.detectedDocKind) setMetaDocKind(aiOverlay.detectedDocKind);
          if (aiOverlay.suggestedTemplateName) setMetaName(aiOverlay.suggestedTemplateName);
        }
        setTemplateSummary(
          aiOverlay.templateSummary ||
            `Giữ nguyên 100% bố cục, khung viền, logo & font gốc PDF (${aiOverlay.fields.length} biến đã tự động gắn).`
        );
        return;
      }

      inspectDocxTemplate(targetSource.binary);
      const extracted = extractDocxTaggableSlots(targetSource.binary);
      setSlots(extracted);
      try {
        const prep = prepareDocxForInteractivePreview(targetSource.binary, extracted);
        setSyntheticSlots(prep.syntheticSlots);
      } catch {
        setSyntheticSlots([]);
      }

      if (extracted.length === 0) {
        setScanError(
          'Không đọc được đoạn văn bản hoặc ô bảng có nội dung trong file Word này.'
        );
        return;
      }

      const firstCandidate =
        extracted.find((s) =>
          /(\.{3,}|_{3,}|…{2,}|☐|□|\[\s*\])/.test(s.text || '')
        ) || extracted[0];
      setManualSlotId(firstCandidate?.slotId || '');

      if (!forceRescan && Array.isArray(targetSource.precomputedMappings)) {
        setTemplateSummary(
          targetSource.precomputedSummary ||
            (targetSource.precomputedMappings.length > 0
              ? `Đã chuyển đổi "${
                  targetSource.originalFileName || targetSource.fileName
                }" sang mẫu Word (.docx) và bốc tách ${targetSource.precomputedMappings.length} vị trí biến.`
              : `Đã mở bản Word gốc "${
                  targetSource.originalFileName || targetSource.fileName
                }" (${extracted.length} dòng/ô bảng). Quét chọn hoặc bấm đúp trực tiếp trên văn bản để gắn/đổi biến {…}, hoặc bấm "Quét lại AI" nếu muốn AI gợi ý tự động.`)
        );
        setRows(
          targetSource.precomputedMappings.map((m) => ({
            id: m.id,
            slotId: m.slotId,
            actionType: m.actionType,
            anchorText: m.anchorText,
            targetSnippet: m.targetSnippet,
            tag: m.suggestedTag,
            confidence: m.confidence,
            reason: m.reason,
            selected: true,
          }))
        );
        return;
      }

      const result = await requestAiTemplateAutoTag({
        templateName: targetSource.name || targetSource.fileName,
        docKind: targetSource.autoDetectMetadata ? 'AUTO' : targetSource.docKind,
        serviceName:
          targetSource.autoDetectMetadata && targetSource.serviceName === 'ALL'
            ? 'Tự nhận diện'
            : targetSource.serviceName,
        availableServices: services,
        slots: extracted.map((s) => ({
          slotId: s.slotId,
          text: s.text,
          contextHint: s.contextHint,
          isEmptyCell: s.isEmptyCell,
          alreadyHasTags: s.alreadyHasTags,
        })),
        tagCatalog: tagCatalogFlat,
      });

      setTemplateSummary(result.templateSummary);
      if (targetSource.autoDetectMetadata) {
        if (result.detectedServiceName) {
          setMetaService(result.detectedServiceName);
        }
        if (result.detectedDocKind) {
          setMetaDocKind(result.detectedDocKind);
        }
        if (result.suggestedTemplateName) {
          setMetaName(result.suggestedTemplateName);
        }
      }

      const initialRows: EditableAutoTagRow[] = result.mappings.map(
        (m: AiTemplateAutoTagSuggestion) => ({
          id: m.id,
          slotId: m.slotId,
          actionType: m.actionType,
          anchorText: m.anchorText,
          targetSnippet: m.targetSnippet,
          tag: m.suggestedTag,
          confidence: m.confidence,
          reason: m.reason,
          selected: true,
        })
      );
      setRows(initialRows);
    } catch (err: unknown) {
      setScanError(
        err instanceof Error
          ? err.message
          : 'Không thể phân tích file hợp đồng bằng AI. Bạn vẫn có thể sửa trực tiếp theo từng dòng.'
      );
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    if (!initialSource) return;
    setSource(initialSource);
    setMetaName(initialSource.name);
    setMetaService(initialSource.serviceName || 'ALL');
    setMetaDocKind(initialSource.docKind || 'CONTRACT');
    setMetaIsDefault(Boolean(initialSource.isDefault));
    setDocFontFamily('ORIGINAL');
    setDocFontSizePt(0);
    setSearchQuery('');
    setConfidenceFilter('ALL');
    setShowManualAdd(false);
    void runScan(initialSource, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSource]);

  const processSelectedFiles = async (
    files: File[],
    uploadModeOverride?: 'DIRECT' | 'AI_EDIT'
  ) => {
    if (files.length === 0) return;

    const uploadMode = uploadModeOverride || pendingUploadModeRef.current || 'AI_EDIT';

    const totalSize = files.reduce((acc, f) => acc + f.size, 0);
    if (totalSize > MAX_WORD_TEMPLATE_BYTES * 2 || files.some((f) => f.size > MAX_WORD_TEMPLATE_BYTES)) {
      showToast('Dung lượng tệp vượt quá giới hạn 15 MB mỗi tệp.', 'error');
      return;
    }

    const primary = files[0];

    if (files.length === 1 && isDocxTemplateFile(primary)) {
      const arrayBuffer = await primary.arrayBuffer();
      if (isZipDocxBinary(arrayBuffer)) {
        try {
          const { detectedTags, delimiterMode } = inspectDocxTemplate(arrayBuffer);

          const resolvedDocKind: CustomWordDocKind =
            uploadDocKindHint === 'AUTO' ? 'CONTRACT' : uploadDocKindHint;
          const resolvedService = uploadServiceHint === 'AUTO' ? 'ALL' : uploadServiceHint;
          const baseTitle = primary.name.replace(/\.docx$/i, '').trim() || 'Mẫu hợp đồng VNPT mới';

          if (uploadMode === 'DIRECT') {
            const saved = await saveWordTemplate({
              ownerUsername,
              name: baseTitle,
              serviceName: resolvedService,
              docKind: resolvedDocKind,
              fileName: primary.name,
              originalFileName: primary.name,
              originalMimeType:
                primary.type ||
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
              sizeBytes: arrayBuffer.byteLength,
              detectedTags,
              delimiterMode,
              isDefault: true,
              binary: arrayBuffer,
              originalBinary: arrayBuffer.slice(0),
            });
            showToast(
              `Đã upload nguyên bản "${saved.name}" (${detectedTags.length} biến sẵn). Giữ nguyên 100% file gốc!`,
              'success'
            );
            const nextSource: AutoTagTemplateSource = {
              existingTemplateId: saved.id,
              name: saved.name,
              fileName: saved.fileName,
              originalFileName: primary.name,
              originalMimeType: saved.originalMimeType,
              originalBinary: arrayBuffer.slice(0),
              serviceName: saved.serviceName,
              docKind: saved.docKind,
              isDefault: Boolean(saved.isDefault),
              binary: arrayBuffer,
              autoDetectMetadata: false,
              precomputedMappings: [],
            };
            setSource(nextSource);
            setMetaName(saved.name);
            setMetaService(saved.serviceName);
            setMetaDocKind(saved.docKind);
            setMetaIsDefault(Boolean(saved.isDefault));
            setDocFontFamily('ORIGINAL');
            setDocFontSizePt(0);
            setSavedSuccessMeta(saved);
            await onSavedTemplate(saved, detectedTags.length);
            void runScan(nextSource, false);
            return;
          }

          const nextSource: AutoTagTemplateSource = {
            name: baseTitle,
            fileName: primary.name,
            originalFileName: primary.name,
            originalMimeType:
              primary.type ||
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            originalBinary: arrayBuffer.slice(0),
            serviceName: resolvedService,
            docKind: resolvedDocKind,
            isDefault: true,
            binary: arrayBuffer,
            autoDetectMetadata:
              uploadServiceHint === 'AUTO' || uploadDocKindHint === 'AUTO',
          };

          setSource(nextSource);
          setMetaName(nextSource.name);
          setMetaService(resolvedService);
          setMetaDocKind(resolvedDocKind);
          setMetaIsDefault(true);
          setDocFontFamily('ORIGINAL');
          setDocFontSizePt(0);
          setSearchQuery('');
          setShowManualAdd(false);
          void runScan(nextSource, true);
        } catch (err: unknown) {
          showToast(
            err instanceof Error ? err.message : 'Không thể đọc file Word (.docx).',
            'error'
          );
        }
        return;
      }
    }

    const label =
      files.length > 1 ? `${primary.name} (+${files.length - 1} trang)` : primary.name;
    setConvertingLabel(label);
    setScanError('');
    try {
      const converted = await convertFilesToTemplateSource({
        files,
        docKindHint: uploadDocKindHint,
        serviceHint: uploadServiceHint,
        availableServices: services,
        tagCatalog: tagCatalogFlat,
        uploadMode,
      });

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
          const inspected = inspectDocxTemplate(converted.binary);
          detectedTags = inspected.detectedTags;
          delimiterMode = inspected.delimiterMode;
        }
        const saved = await saveWordTemplate({
          ownerUsername,
          name: converted.name,
          serviceName: converted.serviceName,
          docKind: converted.docKind,
          fileName: converted.fileName,
          originalFileName: converted.originalFileName,
          originalMimeType: converted.originalMimeType,
          defaultFontFamily: converted.defaultFontFamily,
          templateFormat: isPdfConverted ? 'PDF_OVERLAY' : 'DOCX',
          pdfOverlayFields: isPdfConverted ? converted.pdfOverlayFields : undefined,
          sizeBytes: converted.binary.byteLength,
          detectedTags,
          delimiterMode,
          isDefault: true,
          binary: converted.binary,
          originalBinary: converted.originalBinary || converted.binary.slice(0),
        });
        showToast(
          `Đã upload nguyên vẹn "${saved.name}" (${detectedTags.length} biến${
            converted.defaultFontFamily ? ` · Font ${converted.defaultFontFamily}` : ''
          }). Toàn bộ nội dung gốc được giữ nguyên!`,
          'success'
        );
        const nextSource: AutoTagTemplateSource = {
          existingTemplateId: saved.id,
          name: saved.name,
          fileName: saved.fileName,
          originalFileName: converted.originalFileName,
          originalMimeType: converted.originalMimeType,
          originalBinary: converted.originalBinary,
          defaultFontFamily: converted.defaultFontFamily,
          defaultFontSizePt: converted.defaultFontSizePt,
          serviceName: saved.serviceName,
          docKind: saved.docKind,
          isDefault: Boolean(saved.isDefault),
          binary: converted.binary,
          autoDetectMetadata: false,
          precomputedSummary: converted.templateSummary,
          precomputedMappings: [],
          templateFormat: isPdfConverted ? 'PDF_OVERLAY' : 'DOCX',
          pdfOverlayFields: isPdfConverted ? converted.pdfOverlayFields : undefined,
          pdfPages: isPdfConverted ? converted.pdfPages : undefined,
          pdfSpans: isPdfConverted ? converted.pdfSpans : undefined,
        };
        setSource(nextSource);
        setMetaName(saved.name);
        setMetaService(saved.serviceName);
        setMetaDocKind(saved.docKind);
        setMetaIsDefault(Boolean(saved.isDefault));
        setDocFontFamily('ORIGINAL');
        setDocFontSizePt(0);
        setSavedSuccessMeta(saved);
        await onSavedTemplate(saved, detectedTags.length);
        void runScan(nextSource, false);
        return;
      }

      const nextSource: AutoTagTemplateSource = {
        name: converted.name,
        fileName: converted.fileName,
        originalFileName: converted.originalFileName,
        originalMimeType: converted.originalMimeType,
        originalBinary: converted.originalBinary,
        defaultFontFamily: converted.defaultFontFamily,
        defaultFontSizePt: converted.defaultFontSizePt,
        serviceName: converted.serviceName,
        docKind: converted.docKind,
        isDefault: true,
        binary: converted.binary,
        autoDetectMetadata: false,
        precomputedSummary: converted.templateSummary,
        precomputedMappings: converted.precomputedMappings,
        templateFormat: isPdfConverted ? 'PDF_OVERLAY' : 'DOCX',
        pdfOverlayFields: isPdfConverted ? converted.pdfOverlayFields : undefined,
        pdfPages: isPdfConverted ? converted.pdfPages : undefined,
        pdfSpans: isPdfConverted ? converted.pdfSpans : undefined,
      };

      setSource(nextSource);
      setMetaName(nextSource.name);
      setMetaService(nextSource.serviceName);
      setMetaDocKind(nextSource.docKind);
      setMetaIsDefault(true);
      setDocFontFamily('ORIGINAL');
      setDocFontSizePt(0);
      setSearchQuery('');
      setShowManualAdd(false);
      void runScan(nextSource, false);
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Không thể đọc và chuyển đổi tệp hợp đồng sang mẫu Word.',
        'error'
      );
    } finally {
      setConvertingLabel('');
    }
  };

  const handlePickUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    await processSelectedFiles(files, pendingUploadModeRef.current);
  };

  const handleLoadExistingTemplate = async (tpl: CustomWordTemplateMeta) => {
    setScanning(true);
    try {
      const stored = await getWordTemplateBinary(tpl.id, ownerUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file mẫu này.', 'error');
        setScanning(false);
        return;
      }
      const isPdfTpl = tpl.templateFormat === 'PDF_OVERLAY' || isPdfBinary(stored.binary);
      const nextSource: AutoTagTemplateSource = {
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
      };
      setSource(nextSource);
      setMetaName(tpl.name);
      setMetaService(tpl.serviceName || 'ALL');
      setMetaDocKind(tpl.docKind || 'CONTRACT');
      setMetaIsDefault(Boolean(tpl.isDefault));
      setDocFontFamily('ORIGINAL');
      setDocFontSizePt(0);
      void runScan(nextSource, false);
    } catch {
      showToast('Không thể mở dữ liệu mẫu Word.', 'error');
      setScanning(false);
    }
  };

  const handleOpenStarterKind = async (kind: CustomWordDocKind) => {
    setConvertingLabel(DOC_KIND_LABELS[kind]);
    try {
      const svcLabel =
        uploadServiceHint && uploadServiceHint !== 'AUTO' && uploadServiceHint !== 'ALL'
          ? uploadServiceHint
          : services[0] || 'VNPT';
      const { blob, fileName } = await generateStarterPlaceholderDocx(svcLabel, kind);
      const binary = await blob.arrayBuffer();
      const nextSource: AutoTagTemplateSource = {
        name: `${DOC_KIND_LABELS[kind]} (${svcLabel})`,
        fileName,
        originalFileName: fileName,
        serviceName:
          uploadServiceHint && uploadServiceHint !== 'AUTO' ? uploadServiceHint : 'ALL',
        docKind: kind,
        isDefault: true,
        binary,
        autoDetectMetadata: false,
        precomputedMappings: [],
      };
      setSource(nextSource);
      setMetaName(nextSource.name);
      setMetaService(nextSource.serviceName);
      setMetaDocKind(kind);
      setMetaIsDefault(true);
      setSearchQuery('');
      setShowManualAdd(false);
      void runScan(nextSource, false);
    } catch {
      showToast('Không thể mở phôi Word chuẩn.', 'error');
    } finally {
      setConvertingLabel('');
    }
  };

  const getSlotDisplayText = (slot: DocxExtractedSlot): string => {
    if (Object.prototype.hasOwnProperty.call(manualLineEdits, slot.slotId)) {
      return manualLineEdits[slot.slotId];
    }
    const slotRows = rowsBySlotMap.get(slot.slotId) || [];
    return buildComposedSlotText(slot, slotRows);
  };

  const filteredDocSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slots.filter((s) => {
      const effectiveText = getSlotDisplayText(s);
      const hasVarOrEdit =
        Object.prototype.hasOwnProperty.call(manualLineEdits, s.slotId) ||
        (rowsBySlotMap.get(s.slotId) || []).some((r) => r.selected) ||
        /\{[a-zA-Z0-9_.-]+\}/.test(effectiveText);
      if (lineFilterMode === 'TAGGED_OR_EDITED' && !hasVarOrEdit) return false;
      if (!q) return true;
      return `${s.slotId} ${s.text} ${effectiveText} ${s.contextHint}`
        .toLowerCase()
        .includes(q);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slots, rowsBySlotMap, manualLineEdits, lineFilterMode, searchQuery]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((row) => {
      if (confidenceFilter === 'HIGH' && row.confidence !== 'HIGH') return false;
      if (!q) return true;
      const slot = slotMap.get(row.slotId);
      const hay = `${row.tag} ${row.reason} ${row.targetSnippet} ${
        slot?.text || ''
      } ${slot?.contextHint || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [rows, confidenceFilter, searchQuery, slotMap]);

  const selectedRows = useMemo(() => rows.filter((r) => r.selected), [rows]);
  const manualEditCount = Object.keys(manualLineEdits).length;
  const totalChangesCount = isPdfOverlayMode
    ? pdfFields.length
    : selectedRows.length + manualEditCount;

  const candidateManualSlots = useMemo(() => {
    return slots.filter(
      (s) =>
        s.isEmptyCell ||
        /(\.{2,}|_{2,}|…|☐|□|\[\s*\]|:)/.test(s.text || '')
    );
  }, [slots]);

  const toggleAllVisible = (checked: boolean) => {
    const visibleIds = new Set(filteredRows.map((r) => r.id));
    setRows((prev) =>
      prev.map((r) => (visibleIds.has(r.id) ? { ...r, selected: checked } : r))
    );
  };

  const updateRow = (id: string, patch: Partial<EditableAutoTagRow>) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleChangeLineText = (slotId: string, nextValue: string) => {
    setManualLineEdits((prev) => ({
      ...prev,
      [slotId]: nextValue,
    }));
  };

  const handleRevertLineText = (slotId: string) => {
    setManualLineEdits((prev) => {
      const copy = { ...prev };
      delete copy[slotId];
      return copy;
    });
  };

  const handleInsertTagIntoSlot = (slot: DocxExtractedSlot, tag: string) => {
    const currentText = getSlotDisplayText(slot);
    const inputEl = lineInputRefs.current[slot.slotId];
    let nextText = '';
    let nextCaretPos: number | null = null;
    if (
      inputEl &&
      typeof inputEl.selectionStart === 'number' &&
      typeof inputEl.selectionEnd === 'number'
    ) {
      const start = inputEl.selectionStart;
      const end = inputEl.selectionEnd;
      nextText = currentText.slice(0, start) + tag + currentText.slice(end);
      nextCaretPos = start + tag.length;
    } else if (/(\.{3,}|_{3,}|…{2,}|☐|□)/.test(currentText)) {
      const m = /(\.{3,}|_{3,}|…{2,}|☐|□)/.exec(currentText);
      if (m && typeof m.index === 'number') {
        nextText =
          currentText.slice(0, m.index) +
          tag +
          currentText.slice(m.index + m[0].length);
        nextCaretPos = m.index + tag.length;
      } else {
        const trimmedEnd = currentText.replace(/\s+$/g, '');
        nextText = trimmedEnd ? `${trimmedEnd} ${tag}` : tag;
        nextCaretPos = nextText.length;
      }
    } else {
      const trimmedEnd = currentText.replace(/\s+$/g, '');
      nextText = trimmedEnd ? `${trimmedEnd} ${tag}` : tag;
      nextCaretPos = nextText.length;
    }
    setManualLineEdits((prev) => ({
      ...prev,
      [slot.slotId]: nextText,
    }));
    setEditingSlotId(slot.slotId);
    setActiveWordSlotId(slot.slotId);
    setActiveTagPickerSlotId(null);
    if (nextCaretPos !== null) {
      const pos = nextCaretPos;
      window.requestAnimationFrame(() => {
        const el = lineInputRefs.current[slot.slotId];
        if (el) {
          el.focus();
          try {
            el.setSelectionRange(pos, pos);
          } catch {
            // ignore
          }
        }
      });
    }
  };

  const handleStripDotsFromSlot = (slot: DocxExtractedSlot) => {
    const currentText = getSlotDisplayText(slot);
    const cleaned = currentText
      .replace(/(\.{3,}|_{3,}|…{2,})/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trimEnd();
    setManualLineEdits((prev) => ({
      ...prev,
      [slot.slotId]: cleaned,
    }));
  };

  const handleAddManualRow = () => {
    const slot = slotMap.get(manualSlotId);
    if (!slot) {
      showToast('Vui lòng chọn dòng văn bản trong mẫu Word.', 'warning');
      return;
    }
    if (!slot.isEmptyCell && !manualSnippet.trim()) {
      showToast(
        'Vui lòng nhập đoạn chữ/số/dấu chấm cần thay thế trên dòng đó.',
        'warning'
      );
      return;
    }
    const newRow: EditableAutoTagRow = {
      id: `manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      slotId: slot.slotId,
      actionType: slot.isEmptyCell ? 'FILL_EMPTY' : 'REPLACE_TEXT',
      anchorText: manualSnippet.trim(),
      targetSnippet: manualSnippet.trim(),
      tag: manualTag,
      confidence: 'HIGH',
      reason: 'Gắn bổ sung thủ công',
      selected: true,
      isManual: true,
    };
    setRows((prev) => [...prev, newRow]);
    setManualSnippet('');
    setShowManualAdd(false);
    showToast(`Đã thêm biến ${manualTag} vào bảng bốc tách.`, 'success');
  };

  const buildApprovedList = (): DocxApprovedAutoTag[] => {
    const list: DocxApprovedAutoTag[] = [];

    // 1. Direct paragraph edits from Edit Frame override per-snippet rules on the same slot
    const overriddenSlotIds = new Set(Object.keys(manualLineEdits));
    for (const slotId of overriddenSlotIds) {
      const slot = slotMap.get(slotId);
      if (!slot) continue;
      list.push({
        id: `manual_line_${slotId}`,
        slot,
        actionType: 'REPLACE_PARAGRAPH',
        anchorText: '',
        targetSnippet: '',
        tag: '{manual_edit}',
        newText: manualLineEdits[slotId],
      });
    }

    // 2. Auto/manual snippet replacements for remaining slots
    for (const r of selectedRows) {
      if (overriddenSlotIds.has(r.slotId)) continue;
      const slot = slotMap.get(r.slotId);
      if (!slot) continue;
      list.push({
        id: r.id,
        slot,
        actionType: r.actionType,
        anchorText: r.anchorText,
        targetSnippet: r.targetSnippet,
        tag: r.tag,
      });
    }

    return list;
  };

  const livePatchedBuffer = useMemo(() => {
    if (!source || isPdfOverlayMode) return null;
    const approved = buildApprovedList();
    let workingBuffer = source.binary;
    if (approved.length > 0) {
      try {
        workingBuffer = applyDocxAutoTags(workingBuffer, approved).patchedBuffer;
      } catch {
        workingBuffer = source.binary;
      }
    }
    if (docFontFamily !== 'ORIGINAL' || docFontSizePt > 0) {
      try {
        workingBuffer = applyDocxFontOverride(workingBuffer, docFontFamily, docFontSizePt);
      } catch {
        // Ignore font override error if malformed styles
      }
    }
    return workingBuffer;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, rows, manualLineEdits, slotMap, docFontFamily, docFontSizePt]);

  const pickerSuggestions = useMemo(() => {
    if (!floatingPicker) {
      return { recommended: [] as typeof tagCatalogFlat, filteredGroups: selectableGroups };
    }
    const ctx = `${floatingPicker.beforeText} ${floatingPicker.slot.contextHint} ${floatingPicker.slot.text}`;
    const ranked = tagCatalogFlat
      .map((item) => ({
        item,
        score: scoreTagSuggestionRelevance(ctx, item),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map((x) => x.item);

    const q = pickerSearch.trim().toLowerCase();
    const filteredGroups = !q
      ? selectableGroups
      : selectableGroups
          .map((g) => ({
            ...g,
            items: g.items.filter(
              (item) =>
                item.tag.toLowerCase().includes(q) ||
                item.label.toLowerCase().includes(q) ||
                item.example.toLowerCase().includes(q)
            ),
          }))
          .filter((g) => g.items.length > 0);

    return { recommended: ranked, filteredGroups };
  }, [floatingPicker, pickerSearch, tagCatalogFlat, selectableGroups]);

  useEffect(() => {
    if (!floatingPicker) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFloatingPicker(null);
      }
    };
    const handleDocMouseDown = (e: MouseEvent) => {
      if (
        floatingPopoverRef.current &&
        !floatingPopoverRef.current.contains(e.target as Node)
      ) {
        setFloatingPicker(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleDocMouseDown);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleDocMouseDown);
    };
  }, [floatingPicker]);

  useEffect(() => {
    if (floatingPicker) {
      const t = window.setTimeout(() => {
        pickerSearchInputRef.current?.focus();
      }, 20);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [floatingPicker]);

  useEffect(() => {
    if (isPdfOverlayMode || editorMode !== 'WORD_PAGE' || scanning || !livePatchedBuffer || !source) {
      return;
    }
    const hostEl = wordHostRef.current;
    if (!hostEl) return;

    let cancelled = false;
    const scrollEl = wordScrollRef.current;
    const prevTop = scrollEl?.scrollTop || 0;
    const prevLeft = scrollEl?.scrollLeft || 0;
    const prevHeight = hostEl.offsetHeight;
    if (prevHeight > 120) {
      hostEl.style.minHeight = `${prevHeight}px`;
    }

    setWordPreviewRendering(true);
    setWordPreviewError('');

    const runRender = async () => {
      try {
        const { previewBuffer } = prepareDocxForInteractivePreview(
          livePatchedBuffer,
          allInteractiveSlots,
          samplePreviewMap,
          showSamplePreview
        );
        if (cancelled) return;

        await renderAsync(previewBuffer, hostEl, undefined, {
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          experimental: true,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          ignoreLastRenderedPageBreak: false,
        });
        if (cancelled) return;
        setRenderedPageCount(hostEl.querySelectorAll('section.docx').length || 1);

        const editedSlotIds = new Set<string>(Object.keys(manualLineEdits));
        rows.forEach((r) => {
          if (r.selected) editedSlotIds.add(r.slotId);
        });

        const bmSpans = hostEl.querySelectorAll('span[id^="vnpt_slot_"]');
        bmSpans.forEach((span) => {
          const slotId = span.id.replace(/^vnpt_slot_/, '');
          const pEl = span.closest('p');
          if (pEl) {
            pEl.setAttribute('data-slot-id', slotId);
            pEl.classList.add('vnpt-word-p');
            if (editedSlotIds.has(slotId)) {
              pEl.classList.add('vnpt-word-p-edited');
            }
            const tdEl = pEl.closest('td, th');
            if (tdEl) {
              const tdText = normalizeWordDomText(tdEl.textContent || '').trim();
              if (!tdEl.getAttribute('data-slot-id') && (!tdText || tdEl.querySelectorAll('p').length <= 1)) {
                tdEl.setAttribute('data-slot-id', slotId);
                tdEl.classList.add('vnpt-word-cell');
              }
            }
          }
        });

        // Decorate {variable} tags and search hits inside text nodes without changing textContent
        const qNeedle = searchQuery.trim();
        const qNeedleLower = qNeedle.toLowerCase();
        const walker = document.createTreeWalker(hostEl, NodeFilter.SHOW_TEXT);
        const textNodes: Text[] = [];
        let node = walker.nextNode();
        while (node) {
          const parentEl = node.parentElement;
          const val = node.nodeValue || '';
          if (
            parentEl &&
            !parentEl.closest('style, script, svg, mark') &&
            (val.includes('{') || (qNeedleLower && val.toLowerCase().includes(qNeedleLower)))
          ) {
            textNodes.push(node as Text);
          }
          node = walker.nextNode();
        }

        for (const tNode of textNodes) {
          const val = tNode.nodeValue || '';
          if (!val) continue;

          if (!showSamplePreview && /\{[a-zA-Z0-9_.-]+\}/.test(val)) {
            const parts = val.split(/(\{[a-zA-Z0-9_.-]+\})/g);
            const frag = document.createDocumentFragment();
            let changed = false;
            for (const part of parts) {
              if (/^\{[a-zA-Z0-9_.-]+\}$/.test(part)) {
                const mark = document.createElement('mark');
                mark.className = 'vnpt-docx-tag-pill';
                mark.setAttribute('data-vnpt-tag', part);
                mark.title = 'Bấm đúp để đổi biến hoặc gỡ biến';
                mark.textContent = part;
                frag.appendChild(mark);
                changed = true;
              } else if (part) {
                frag.appendChild(document.createTextNode(part));
              }
            }
            if (changed && tNode.parentNode) {
              tNode.parentNode.replaceChild(frag, tNode);
              continue;
            }
          }

          if (qNeedleLower) {
            const idx = val.toLowerCase().indexOf(qNeedleLower);
            if (idx !== -1 && tNode.parentNode) {
              const frag = document.createDocumentFragment();
              if (idx > 0) frag.appendChild(document.createTextNode(val.slice(0, idx)));
              const hit = document.createElement('mark');
              hit.className = 'vnpt-docx-search-hit';
              hit.textContent = val.slice(idx, idx + qNeedle.length);
              frag.appendChild(hit);
              if (idx + qNeedle.length < val.length) {
                frag.appendChild(document.createTextNode(val.slice(idx + qNeedle.length)));
              }
              tNode.parentNode.replaceChild(frag, tNode);
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setWordPreviewError(
            err instanceof Error ? err.message : 'Không thể hiển thị trực tiếp định dạng Word này.'
          );
        }
      } finally {
        if (!cancelled) {
          hostEl.style.minHeight = '';
          if (scrollEl) {
            scrollEl.scrollTop = prevTop;
            scrollEl.scrollLeft = prevLeft;
          }
          setWordPreviewRendering(false);
        }
      }
    };

    void runRender();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorMode, scanning, livePatchedBuffer, showSamplePreview, searchQuery, source]);

  // Auto-fit Word / PDF page width inside scroll viewport so user never has to scroll sideways
  useEffect(() => {
    const scrollEl = wordScrollRef.current;
    if (!scrollEl || editorMode !== 'WORD_PAGE') return;

    const recalcFit = () => {
      let pageWidth = 794;
      if (isPdfOverlayMode && pdfPages.length > 0) {
        pageWidth = Math.round((pdfPages[0].widthPt || 595) * 1.3333);
      } else if (wordHostRef.current) {
        const firstPage = wordHostRef.current.querySelector('section.docx') as HTMLElement | null;
        pageWidth = firstPage?.offsetWidth || 794;
      }
      const availWidth = scrollEl.clientWidth - 28;
      if (availWidth > 120 && pageWidth > 0) {
        const nextScale = Math.min(1.08, Math.max(0.42, Number((availWidth / pageWidth).toFixed(3))));
        setAutoFitZoom(nextScale);
      }
    };

    recalcFit();
    const ro = new ResizeObserver(() => recalcFit());
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [editorMode, renderedPageCount, isEffectiveFullscreen, wordPreviewRendering, isPdfOverlayMode, pdfPages]);

  const effectiveWordZoom =
    wordZoomMode === 'FIT' ? autoFitZoom : Number(wordZoomMode) || 1;

  const openPickerAtRect = (nextState: WordFloatingPickerState) => {
    setActiveWordSlotId(nextState.slot.slotId);
    setPickerSearch('');
    setPickerCustomTag('');
    setPickerInlineEditOpen(false);
    setPickerInlineText(getSlotDisplayText(nextState.slot));
    setFloatingPicker(nextState);
  };

  const applyTagFromPicker = (chosenTagRaw: string, pickerOverride?: WordFloatingPickerState) => {
    const targetPicker = pickerOverride || floatingPicker;
    if (!targetPicker) return;

    const cleanTag = chosenTagRaw.startsWith('{') && chosenTagRaw.endsWith('}')
      ? chosenTagRaw
      : `{${chosenTagRaw.replace(/[{}\s]/g, '')}}`;
    if (cleanTag === '{}') return;

    const { slot, mode, selectedText, anchorText, matchedRowId } = targetPicker;

    if (Object.prototype.hasOwnProperty.call(manualLineEdits, slot.slotId)) {
      const current = manualLineEdits[slot.slotId];
      const next =
        mode === 'EMPTY_CELL'
          ? current.trim()
            ? current.replace(selectedText, cleanTag)
            : cleanTag
          : replaceSingleSnippet(current, anchorText, selectedText, cleanTag);
      setManualLineEdits((prev) => ({
        ...prev,
        [slot.slotId]: next,
      }));
    } else if (matchedRowId) {
      updateRow(matchedRowId, {
        tag: cleanTag,
        selected: true,
        isManual: true,
      });
    } else if (mode === 'EMPTY_CELL') {
      const existingEmptyRow = rows.find(
        (r) => r.slotId === slot.slotId && r.actionType === 'FILL_EMPTY'
      );
      if (existingEmptyRow) {
        updateRow(existingEmptyRow.id, { tag: cleanTag, selected: true, isManual: true });
      } else {
        setRows((prev) => [
          ...prev,
          {
            id: `word_fill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            slotId: slot.slotId,
            actionType: 'FILL_EMPTY',
            anchorText: '',
            targetSnippet: '',
            tag: cleanTag,
            confidence: 'HIGH',
            reason: 'Điền trực tiếp trên trang Word',
            selected: true,
            isManual: true,
          },
        ]);
      }
    } else {
      setRows((prev) => [
        ...prev,
        {
          id: `word_sel_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          slotId: slot.slotId,
          actionType: 'REPLACE_TEXT',
          anchorText: anchorText || selectedText,
          targetSnippet: selectedText,
          tag: cleanTag,
          confidence: 'HIGH',
          reason: 'Quét chọn / bấm đúp trên trang Word',
          selected: true,
          isManual: true,
        },
      ]);
    }

    try {
      window.getSelection()?.removeAllRanges();
    } catch {
      // ignore
    }
    setFloatingPicker(null);
    showToast(`Đã gắn biến ${cleanTag}`, 'success');
  };

  const handleRemoveTagFromPicker = () => {
    if (!floatingPicker) return;
    const { slot, selectedText, anchorText, matchedRowId } = floatingPicker;

    if (Object.prototype.hasOwnProperty.call(manualLineEdits, slot.slotId)) {
      const updated = replaceSingleSnippet(
        manualLineEdits[slot.slotId],
        anchorText,
        selectedText,
        '........'
      );
      setManualLineEdits((prev) => ({
        ...prev,
        [slot.slotId]: updated,
      }));
    } else if (matchedRowId) {
      const targetRow = rows.find((r) => r.id === matchedRowId);
      if (targetRow?.isManual) {
        setRows((prev) => prev.filter((r) => r.id !== matchedRowId));
      } else {
        updateRow(matchedRowId, { selected: false });
      }
    } else if (selectedText) {
      setRows((prev) => [
        ...prev,
        {
          id: `word_untag_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          slotId: slot.slotId,
          actionType: 'REPLACE_TEXT',
          anchorText: anchorText || selectedText,
          targetSnippet: selectedText,
          tag: '........',
          confidence: 'HIGH',
          reason: 'Gỡ biến trên trang Word',
          selected: true,
          isManual: true,
        },
      ]);
    }

    setFloatingPicker(null);
    showToast(`Đã gỡ biến ${selectedText}`, 'info');
  };

  const findMatchedRowForTag = (slotId: string, tagText: string): EditableAutoTagRow | undefined => {
    return rows.find((r) => r.slotId === slotId && r.selected && r.tag === tagText);
  };

  const handleWordSurfaceDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (editorMode !== 'WORD_PAGE' || !wordHostRef.current) return;
    if (showSamplePreview) {
      showToast('Hãy tắt "Xem thử dữ liệu mẫu" trước khi bấm đúp đặt biến.', 'warning');
      return;
    }

    const target = e.target as HTMLElement | null;
    if (!target) return;

    // 1. Direct double-click on an existing highlighted {tag} pill
    const pillEl = target.closest('[data-vnpt-tag]') as HTMLElement | null;
    if (pillEl) {
      const tagText = pillEl.getAttribute('data-vnpt-tag') || pillEl.textContent?.trim() || '';
      const slotEl = pillEl.closest('[data-slot-id]') as HTMLElement | null;
      const slotId = slotEl?.getAttribute('data-slot-id') || '';
      const slot = slotMap.get(slotId);
      if (slot && tagText) {
        const { fullText, offset } = getParagraphElementTextAndOffset(slotEl!, pillEl, 0);
        const anchorText = fullText.slice(
          Math.max(0, offset - 24),
          Math.min(fullText.length, offset + tagText.length + 12)
        );
        const rect = pillEl.getBoundingClientRect();
        openPickerAtRect({
          slot,
          mode: 'EDIT_TAG',
          selectedText: tagText,
          anchorText,
          beforeText: fullText.slice(0, offset + tagText.length),
          matchedRowId: findMatchedRowForTag(slot.slotId, tagText)?.id,
          rect: { top: rect.top, left: rect.left, bottom: rect.bottom },
        });
        return;
      }
    }

    // 2. Find enclosing paragraph/cell slot
    const slotEl = target.closest('[data-slot-id]') as HTMLElement | null;
    if (!slotEl) return;
    const slotId = slotEl.getAttribute('data-slot-id') || '';
    const slot = slotMap.get(slotId);
    if (!slot) return;

    const pEl = (target.closest('p[data-slot-id]') ||
      slotEl.querySelector('p[data-slot-id]') ||
      slotEl) as Element;
    const rawPText = normalizeWordDomText(pEl.textContent || '');

    // Empty cell or empty paragraph
    if (!rawPText.trim()) {
      const rect = slotEl.getBoundingClientRect();
      openPickerAtRect({
        slot,
        mode: 'EMPTY_CELL',
        selectedText: '',
        anchorText: '',
        beforeText: slot.contextHint || '',
        rect: {
          top: e.clientY || rect.top,
          left: e.clientX || rect.left,
          bottom: (e.clientY || rect.top) + 18,
        },
      });
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!pEl.contains(range.startContainer)) return;

    const { fullText, offset } = getParagraphElementTextAndOffset(
      pEl,
      range.startContainer,
      range.startOffset
    );
    const rawSelected = normalizeWordDomText(range.toString()).trim();

    // Expand contiguous {tag} or contiguous dotted/underscore run [._…☐□]{2,} around double-click offset
    let tokenStart = offset;
    let tokenEnd = Math.min(fullText.length, offset + rawSelected.length);
    let pickedText = rawSelected;
    let mode: WordFloatingPickerState['mode'] = 'REPLACE_SELECTION';

    // Check if inside a {variable}
    const openBrace = fullText.lastIndexOf('{', offset);
    const closeBrace = openBrace !== -1 ? fullText.indexOf('}', openBrace) : -1;
    if (
      openBrace !== -1 &&
      closeBrace !== -1 &&
      offset >= openBrace &&
      offset <= closeBrace + 1 &&
      /^\{[a-zA-Z0-9_.-]+\}$/.test(fullText.slice(openBrace, closeBrace + 1))
    ) {
      tokenStart = openBrace;
      tokenEnd = closeBrace + 1;
      pickedText = fullText.slice(tokenStart, tokenEnd);
      mode = 'EDIT_TAG';
    } else {
      const isBlankChar = (ch: string) => /[._…☐□]/.test(ch);
      const probeIdx =
        offset < fullText.length && isBlankChar(fullText[offset])
          ? offset
          : offset > 0 && isBlankChar(fullText[offset - 1])
          ? offset - 1
          : -1;
      if (probeIdx !== -1) {
        let s = probeIdx;
        let en = probeIdx + 1;
        while (s > 0 && isBlankChar(fullText[s - 1])) s -= 1;
        while (en < fullText.length && isBlankChar(fullText[en])) en += 1;
        if (en - s >= 2 || /[☐□]/.test(fullText[probeIdx])) {
          tokenStart = s;
          tokenEnd = en;
          pickedText = fullText.slice(tokenStart, tokenEnd).trim();
        }
      } else if (!pickedText) {
        // Fallback word boundary around caret
        let s = offset;
        let en = offset;
        while (s > 0 && !/[\s,;:]/.test(fullText[s - 1])) s -= 1;
        while (en < fullText.length && !/[\s,;:]/.test(fullText[en])) en += 1;
        tokenStart = s;
        tokenEnd = en;
        pickedText = fullText.slice(tokenStart, tokenEnd).trim();
      }
    }

    if (!pickedText) return;

    const anchorText = fullText.slice(
      Math.max(0, tokenStart - 24),
      Math.min(fullText.length, tokenEnd + 12)
    );
    const rect = range.getBoundingClientRect();
    openPickerAtRect({
      slot,
      mode,
      selectedText: pickedText,
      anchorText,
      beforeText: fullText.slice(0, tokenEnd),
      matchedRowId:
        mode === 'EDIT_TAG' ? findMatchedRowForTag(slot.slotId, pickedText)?.id : undefined,
      rect: {
        top: rect.width > 0 ? rect.top : e.clientY,
        left: rect.width > 0 ? rect.left : e.clientX,
        bottom: rect.width > 0 ? rect.bottom : e.clientY + 18,
      },
    });
  };

  const handleWordSurfaceMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    if (editorMode !== 'WORD_PAGE' || !wordHostRef.current) return;
    // Let onDoubleClick handle double/triple clicks
    if (e.detail >= 2) return;

    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;

    const range = sel.getRangeAt(0);
    if (!wordHostRef.current.contains(range.commonAncestorContainer)) return;

    const selectedClean = normalizeWordDomText(range.toString()).trim();
    if (selectedClean.length < 1) return;

    if (showSamplePreview) {
      showToast('Hãy tắt "Xem thử dữ liệu mẫu" trước khi quét chọn đặt biến.', 'warning');
      return;
    }

    const startNodeEl =
      range.startContainer.nodeType === 1
        ? (range.startContainer as Element)
        : range.startContainer.parentElement;
    const pEl = startNodeEl?.closest('p[data-slot-id]') as Element | null;
    if (!pEl) return;

    const slotId = pEl.getAttribute('data-slot-id') || '';
    const slot = slotMap.get(slotId);
    if (!slot) return;

    const { fullText, offset } = getParagraphElementTextAndOffset(
      pEl,
      range.startContainer,
      range.startOffset
    );
    const isSingleTag = /^\{[a-zA-Z0-9_.-]+\}$/.test(selectedClean);
    const anchorText = fullText.slice(
      Math.max(0, offset - 24),
      Math.min(fullText.length, offset + selectedClean.length + 12)
    );
    const rect = range.getBoundingClientRect();

    openPickerAtRect({
      slot,
      mode: isSingleTag ? 'EDIT_TAG' : 'REPLACE_SELECTION',
      selectedText: selectedClean,
      anchorText,
      beforeText: fullText.slice(0, offset + selectedClean.length),
      matchedRowId: isSingleTag ? findMatchedRowForTag(slot.slotId, selectedClean)?.id : undefined,
      rect: {
        top: rect.width > 0 ? rect.top : e.clientY,
        left: rect.width > 0 ? rect.left : e.clientX,
        bottom: rect.width > 0 ? rect.bottom : e.clientY + 18,
      },
    });
  };

  const handleDownloadPatchedDocx = async () => {
    if (!source) return;
    if (isPdfOverlayMode) {
      if (pdfPages.length === 0) return;
      setApplying(true);
      try {
        const { blob } = await exportDocxFromPdfOverlay(
          pdfPages,
          pdfFields,
          showSamplePreview ? samplePreviewMap : {}
        );
        const baseName = (metaName || source.fileName || 'Mau_VNPT')
          .replace(/\.(docx|pdf)$/i, '')
          .trim();
        triggerBlobDownload(blob, `${baseName}_NguyenBan.docx`);
        showToast(
          `Đã xuất file Word giữ nguyên hình ảnh/bố cục bản PDF gốc (${pdfPages.length} trang).`,
          'success'
        );
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Không thể xuất file Word từ mẫu PDF.',
          'error'
        );
      } finally {
        setApplying(false);
      }
      return;
    }

    const approved = buildApprovedList();
    setApplying(true);
    try {
      const result =
        approved.length > 0
          ? applyDocxAutoTags(source.binary, approved)
          : {
              patchedBuffer: source.binary,
              appliedCount: 0,
              skippedReasons: [],
              ...inspectDocxTemplate(source.binary),
            };
      let finalBuffer = result.patchedBuffer;
      if (docFontFamily !== 'ORIGINAL' || docFontSizePt > 0) {
        finalBuffer = applyDocxFontOverride(finalBuffer, docFontFamily, docFontSizePt);
      }

      const blob = new Blob([finalBuffer], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const baseName = (metaName || source.fileName || 'Mau_VNPT')
        .replace(/\.docx$/i, '')
        .trim();
      triggerBlobDownload(blob, `${baseName}_MauChuan.docx`);
      showToast(
        `Đã tải file Word mẫu (${result.detectedTags.length} biến trộn hợp lệ).`,
        result.skippedReasons.length > 0 ? 'warning' : 'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất file Word mẫu.',
        'error'
      );
    } finally {
      setApplying(false);
    }
  };

  const handleApplyAndSaveTemplate = async (saveAsNewCopy = false) => {
    if (!source) return;
    if (!metaName.trim()) {
      showToast('Vui lòng nhập Tên mẫu trước khi lưu.', 'warning');
      return;
    }

    if (isPdfOverlayMode) {
      setApplying(true);
      try {
        const tagSet = new Set<string>();
        pdfFields.forEach((f) => {
          const matches = (f.tag || '').matchAll(/\{([a-zA-Z0-9_.-]+)\}/g);
          for (const m of matches) {
            if (m[1]) tagSet.add(m[1]);
          }
        });
        const detectedTags = Array.from(tagSet);
        const finalName = saveAsNewCopy
          ? `${metaName.trim().replace(/\s*\(Bản biến\)$/i, '')} (Bản biến)`
          : metaName.trim();

        const saved = await saveWordTemplate({
          ...(!saveAsNewCopy && source.existingTemplateId ? { id: source.existingTemplateId } : {}),
          ownerUsername,
          name: finalName,
          serviceName: metaService || 'ALL',
          docKind: metaDocKind || 'CONTRACT',
          fileName: source.fileName,
          originalFileName: source.originalFileName || source.fileName,
          originalMimeType: source.originalMimeType || 'application/pdf',
          defaultFontFamily: source.defaultFontFamily,
          templateFormat: 'PDF_OVERLAY',
          pdfOverlayFields: pdfFields,
          sizeBytes: source.binary.byteLength,
          detectedTags,
          delimiterMode: detectedTags.length > 0 ? 'single' : 'none',
          isDefault: metaIsDefault,
          binary: source.binary.slice(0),
          originalBinary: (source.originalBinary || source.binary).slice(0),
        });

        setSavedSuccessMeta(saved);
        await onSavedTemplate(saved, pdfFields.length);
      } catch (err: unknown) {
        showToast(
          err instanceof Error ? err.message : 'Không thể lưu mẫu PDF.',
          'error'
        );
      } finally {
        setApplying(false);
      }
      return;
    }

    const approved = buildApprovedList();
    setApplying(true);
    try {
      const existingCheck = inspectDocxTemplate(source.binary);

      const result =
        approved.length > 0
          ? applyDocxAutoTags(source.binary, approved)
          : {
              patchedBuffer: source.binary,
              appliedCount: existingCheck.detectedTags.length,
              skippedReasons: [],
              detectedTags: existingCheck.detectedTags,
              delimiterMode: existingCheck.delimiterMode,
            };

      if (approved.length > 0 && result.appliedCount === 0 && existingCheck.detectedTags.length === 0) {
        showToast(
          'Không có vị trí nào khớp để chèn biến vào file Word. Bạn có thể chuyển sang tab "Theo từng dòng" để gõ/chèn biến ngay trên dòng đó.',
          'warning'
        );
        return;
      }

      let finalBuffer = result.patchedBuffer;
      if (docFontFamily !== 'ORIGINAL' || docFontSizePt > 0) {
        finalBuffer = applyDocxFontOverride(finalBuffer, docFontFamily, docFontSizePt);
      }

      const finalName = saveAsNewCopy
        ? `${metaName.trim().replace(/\s*\(Bản biến\)$/i, '')} (Bản biến)`
        : metaName.trim();

      const saved = await saveWordTemplate({
        ...(!saveAsNewCopy && source.existingTemplateId ? { id: source.existingTemplateId } : {}),
        ownerUsername,
        name: finalName,
        serviceName: metaService || 'ALL',
        docKind: metaDocKind || 'CONTRACT',
        fileName: source.fileName,
        originalFileName: source.originalFileName || source.fileName,
        originalMimeType: source.originalMimeType,
        defaultFontFamily:
          docFontFamily !== 'ORIGINAL' ? docFontFamily : source.defaultFontFamily,
        sizeBytes: finalBuffer.byteLength,
        detectedTags: result.detectedTags,
        delimiterMode: result.delimiterMode,
        isDefault: metaIsDefault,
        binary: finalBuffer,
        originalBinary: source.originalBinary || source.binary,
      });

      setSavedSuccessMeta(saved);
      await onSavedTemplate(saved, result.appliedCount);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể lưu mẫu Word.',
        'error'
      );
    } finally {
      setApplying(false);
    }
  };

  const selectedManualSlot = slotMap.get(manualSlotId);

  // Empty state when user opens Builder inside Trợ lý AI before choosing a contract file
  if (!source) {
    return (
      <div className="space-y-4">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_TEMPLATE_FILES}
          onChange={(e) => void handlePickUploadFile(e)}
          className="hidden"
        />

        <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-200">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Tải 1 hợp đồng bất kỳ → AI bốc tách biến &amp; mở Khung sửa mẫu
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Hỗ trợ đa định dạng: <strong>Word (.docx, .doc)</strong>, <strong>PDF</strong>, <strong>Ảnh chụp/Scan nhiều trang (JPG, PNG, WEBP)</strong>, <strong>TXT / HTML / RTF / Excel</strong> — cả hợp đồng đã điền đủ thông tin lẫn mẫu trắng dấu chấm.
              </p>
            </div>
            {onOpenTemplatesLibrary && (
              <button
                type="button"
                onClick={onOpenTemplatesLibrary}
                className="h-8 px-3 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Layers className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Mở Kho hợp đồng mẫu ({existingTemplates.length})</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Dịch vụ của hợp đồng tải lên
              </label>
              <select
                value={uploadServiceHint}
                onChange={(e) => setUploadServiceHint(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="AUTO">Tự nhận diện theo nội dung tài liệu (Khuyên dùng)</option>
                <option value="ALL">Dùng chung mọi dịch vụ (ALL)</option>
                {services.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Loại văn bản
              </label>
              <select
                value={uploadDocKindHint}
                onChange={(e) =>
                  setUploadDocKindHint(e.target.value as CustomWordDocKind | 'AUTO')
                }
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="AUTO">Tự nhận diện (Hợp đồng / Bàn giao / Thanh lý / Phụ lục / Hóa đơn nháp)</option>
                <option value="CONTRACT">Hợp đồng cung cấp dịch vụ</option>
                <option value="HANDOVER">Biên bản bàn giao / nghiệm thu</option>
                <option value="LIQUIDATION">Biên bản thanh lý hợp đồng</option>
                <option value="APPENDIX">Phụ lục gia hạn / bổ sung</option>
                <option value="DRAFT_INVOICE">Hóa đơn GTGT nháp (Mẫu hóa đơn)</option>
              </select>
            </div>
          </div>

          <div
            onClick={() => {
              if (!convertingLabel) fileInputRef.current?.click();
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              if (convertingLabel) return;
              const dropped = Array.from(e.dataTransfer.files || []);
              void processSelectedFiles(dropped);
            }}
            className={`border-2 border-dashed rounded-lg p-7 text-center transition space-y-2.5 ${
              convertingLabel
                ? 'border-[#005aab] bg-blue-50/70 cursor-wait'
                : isDraggingFile
                ? 'border-[#005aab] bg-blue-100/50 cursor-pointer'
                : 'border-blue-300 hover:border-[#005aab] bg-blue-50/40 hover:bg-blue-50/70 cursor-pointer'
            }`}
          >
            {convertingLabel ? (
              <>
                <Loader2 className="w-9 h-9 text-[#005aab] animate-spin mx-auto" />
                <div className="text-sm font-bold text-slate-900">
                  AI đang đọc &amp; dựng mẫu Word từ &ldquo;{convertingLabel}&rdquo;...
                </div>
                <p className="text-xs text-slate-600 max-w-lg mx-auto">
                  Đang số hóa toàn bộ nội dung, bảng biểu và bốc tách biến trộn chuẩn {'{...}'} để mở Khung chỉnh sửa.
                </p>
              </>
            ) : (
              <>
                <div className="w-11 h-11 rounded-lg bg-white border border-blue-200 text-[#005aab] flex items-center justify-center mx-auto">
                  <FileUp className="w-5 h-5" />
                </div>
                <div className="text-sm font-bold text-slate-900">
                  Kéo thả hoặc chọn file Hợp đồng / Biên bản bất kỳ
                </div>
                <p className="text-xs text-slate-600 max-w-xl mx-auto">
                  Giữ nguyên 100% toàn bộ các trang (kể cả hợp đồng 10+ trang). Chọn <strong>Upload trực tiếp</strong> nếu file đã đặt sẵn biến, hoặc chọn <strong>AI chỉnh sửa biến</strong> để AI gợi ý gắn biến.
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      pendingUploadModeRef.current = 'DIRECT';
                      fileInputRef.current?.click();
                    }}
                    className="h-9 px-4 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Upload trực tiếp (Lưu nguyên file)</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      pendingUploadModeRef.current = 'AI_EDIT';
                      fileInputRef.current?.click();
                    }}
                    className="h-9 px-4 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Tải lên &amp; AI chỉnh sửa biến</span>
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="pt-2 border-t border-slate-200 space-y-2">
            <div className="text-[11px] font-bold text-slate-700">
              Hoặc mở ngay Phôi Word chuẩn (Hợp đồng, Bàn giao, Thanh lý, Phụ lục) để xem &amp; đặt biến trực tiếp:
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(['CONTRACT', 'HANDOVER', 'LIQUIDATION', 'APPENDIX'] as CustomWordDocKind[]).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  disabled={Boolean(convertingLabel)}
                  onClick={() => void handleOpenStarterKind(kind)}
                  className="px-2.5 py-2 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 hover:border-blue-300 text-left transition cursor-pointer disabled:opacity-50"
                >
                  <div className="text-xs font-bold text-[#005aab] truncate">
                    {DOC_KIND_LABELS[kind]}
                  </div>
                  <div className="text-[10.5px] text-slate-500 truncate">
                    Mở trang Word &amp; đặt biến
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {existingTemplates.length > 0 && (
          <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <span className="text-xs font-bold text-slate-800">
                Hoặc mở lại mẫu đã lưu để chỉnh sửa biến ({existingTemplates.length} mẫu)
              </span>
            </div>
            <div className="divide-y divide-slate-200 max-h-64 overflow-y-auto">
              {existingTemplates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{tpl.name}</div>
                    <div className="text-[11px] text-slate-500 truncate tabular-nums">
                      {tpl.serviceName === 'ALL' ? 'Mọi dịch vụ' : tpl.serviceName} ·{' '}
                      {DOC_KIND_LABELS[tpl.docKind]} · {tpl.detectedTags.length} biến
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleLoadExistingTemplate(tpl)}
                    className="h-8 px-3 rounded-md bg-white hover:bg-blue-50 border border-slate-300 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Mở khung sửa</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`bg-white border border-slate-200 overflow-hidden flex flex-col ${
        isModal
          ? 'flex-1 min-h-0 rounded-none border-0'
          : inlineFullscreen
          ? 'fixed inset-0 z-[120] rounded-none border-0'
          : 'rounded-lg'
      }`}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_TEMPLATE_FILES}
        onChange={(e) => void handlePickUploadFile(e)}
        className="hidden"
      />

      {/* Top Action Header */}
      <div className="px-3 sm:px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#005aab]/10 text-[#005aab] flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 truncate">
              Khung sửa &amp; Chuẩn hóa Hợp đồng mẫu
            </h3>
            <p className="text-[11px] text-slate-600 truncate tabular-nums">
              Nguồn:{' '}
              <strong className="text-slate-800">
                {source.originalFileName || source.fileName}
              </strong>
              {isPdfOverlayMode
                ? ` · PDF Nguyên Bản 100% · ${pdfFields.length} biến`
                : slots.length > 0
                ? ` · ${slots.length} dòng/ô`
                : ''}
              {renderedPageCount > 0 ? ` · ${renderedPageCount} trang` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowMetaDetails((v) => !v)}
            className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            title="Ẩn/hiện phần Tên mẫu & Dịch vụ để tăng diện tích soạn thảo"
          >
            {showMetaDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showMetaDetails ? 'Thu gọn TT' : `Tên: ${metaName.slice(0, 18) || 'Mẫu mới'}`}</span>
          </button>
          {!isModal && (
            <button
              type="button"
              disabled={scanning || applying || Boolean(convertingLabel)}
              onClick={() => {
                pendingUploadModeRef.current = 'AI_EDIT';
                fileInputRef.current?.click();
              }}
              className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {convertingLabel ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005aab]" />
              ) : (
                <Upload className="w-3.5 h-3.5 text-[#005aab]" />
              )}
              <span>{convertingLabel ? 'Đang chuyển đổi...' : 'Tải hợp đồng khác'}</span>
            </button>
          )}
          <button
            type="button"
            disabled={scanning || applying || Boolean(convertingLabel)}
            onClick={() => void runScan(source, true)}
            className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${scanning ? 'animate-spin' : ''}`} />
            <span>Quét lại AI</span>
          </button>
          {onOpenTemplatesLibrary && !isEffectiveFullscreen && (
            <button
              type="button"
              onClick={onOpenTemplatesLibrary}
              className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Kho mẫu</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (onToggleFullscreen) {
                onToggleFullscreen();
              } else {
                setInlineFullscreen((v) => !v);
              }
            }}
            className="h-8 px-2.5 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
            title={isEffectiveFullscreen ? 'Thu nhỏ khung sửa' : 'Phóng toàn màn hình để chỉnh sửa dễ hơn'}
          >
            {isEffectiveFullscreen ? (
              <Minimize2 className="w-3.5 h-3.5" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5" />
            )}
            <span>{isEffectiveFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}</span>
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              aria-label="Đóng khung sửa"
              className="w-8 h-8 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Saved Banner */}
      {savedSuccessMeta && (
        <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 text-emerald-900 font-medium">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Đã lưu <strong>&ldquo;{savedSuccessMeta.name}&rdquo;</strong> vào Kho mẫu ({savedSuccessMeta.serviceName === 'ALL' ? 'Mọi dịch vụ' : savedSuccessMeta.serviceName}, {savedSuccessMeta.detectedTags.length} biến).
            </span>
          </div>
          {onOpenTemplatesLibrary && (
            <button
              type="button"
              onClick={onOpenTemplatesLibrary}
              className="text-xs font-bold text-[#005aab] hover:underline whitespace-nowrap cursor-pointer"
            >
              Xem trong Kho hợp đồng mẫu
            </button>
          )}
        </div>
      )}

      {/* Editable Template Metadata Strip */}
      {!scanning && (
        <div className="px-3 sm:px-4 py-2 bg-white border-b border-slate-200 space-y-2 shrink-0">
          {showMetaDetails && (
            <>
              {templateSummary && (
                <div className="text-xs text-slate-700 flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{templateSummary}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs">
                <div className="sm:col-span-5">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tên mẫu hợp đồng lưu lại *
                  </label>
                  <input
                    type="text"
                    value={metaName}
                    onChange={(e) => setMetaName(e.target.value)}
                    placeholder="VD: Mẫu Hợp đồng VNPT-CA 2026"
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:outline-none focus:border-[#005aab]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Dịch vụ áp dụng
                  </label>
                  <select
                    value={metaService}
                    onChange={(e) => setMetaService(e.target.value)}
                    className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="ALL">Mọi dịch vụ (Dùng chung)</option>
                    {serviceOptions.map((svc) => (
                      <option key={svc} value={svc}>
                        {svc}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Loại văn bản
                  </label>
                  <select
                    value={metaDocKind}
                    onChange={(e) => setMetaDocKind(e.target.value as CustomWordDocKind)}
                    className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="CONTRACT">Hợp đồng dịch vụ</option>
                    <option value="HANDOVER">Biên bản bàn giao</option>
                    <option value="LIQUIDATION">Biên bản thanh lý</option>
                    <option value="APPENDIX">Phụ lục gia hạn</option>
                    <option value="DRAFT_INVOICE">Hóa đơn nháp</option>
                  </select>
                </div>

                <div className="sm:col-span-2 flex items-center h-8">
                  <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={metaIsDefault}
                      onChange={(e) => setMetaIsDefault(e.target.checked)}
                      className="w-4 h-4 rounded text-[#005aab]"
                    />
                    <span className="font-medium whitespace-nowrap">Đặt mặc định</span>
                  </label>
                </div>
              </div>
            </>
          )}

          {/* Editor Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {isPdfOverlayMode ? (
                <div className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold whitespace-nowrap">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>PDF Nguyên Bản 100% (Giữ nguyên khung viền, font &amp; bảng)</span>
                </div>
              ) : (
                <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setEditorMode('WORD_PAGE')}
                    className={`h-7 px-2.5 rounded font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      editorMode === 'WORD_PAGE'
                        ? 'bg-white text-[#005aab] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>Trang Word mẫu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorMode('DOC_FRAME')}
                    className={`h-7 px-2.5 rounded font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      editorMode === 'DOC_FRAME'
                        ? 'bg-white text-[#005aab] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>Theo từng dòng ({slots.length})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditorMode('TAG_TABLE')}
                    className={`h-7 px-2.5 rounded font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      editorMode === 'TAG_TABLE'
                        ? 'bg-white text-[#005aab] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Tag className="w-3.5 h-3.5" />
                    <span>Bảng biến AI ({rows.length})</span>
                  </button>
                </div>
              )}

              {!isPdfOverlayMode && (
                <div className="relative w-48 sm:w-52">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm chữ, tên biến..."
                    className="w-full h-8 pl-8 pr-2.5 rounded-md border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:border-[#005aab]"
                  />
                </div>
              )}

              {editorMode !== 'TAG_TABLE' || isPdfOverlayMode ? (
                <>
                  {!isPdfOverlayMode && editorMode === 'DOC_FRAME' && (
                    <button
                      type="button"
                      onClick={() =>
                        setLineFilterMode((m) =>
                          m === 'ALL' ? 'TAGGED_OR_EDITED' : 'ALL'
                        )
                      }
                      className={`h-8 px-2.5 rounded-md border text-xs font-medium whitespace-nowrap cursor-pointer ${
                        lineFilterMode === 'TAGGED_OR_EDITED'
                          ? 'bg-blue-50 border-blue-300 text-[#005aab]'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {lineFilterMode === 'TAGGED_OR_EDITED'
                        ? 'Đang lọc: Dòng có biến'
                        : 'Hiện: Toàn bộ văn bản'}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowSamplePreview((v) => !v)}
                    className={`h-8 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                      showSamplePreview
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>
                      {showSamplePreview ? 'Đang xem dữ liệu mẫu' : 'Xem dữ liệu mẫu'}
                    </span>
                  </button>

                  {editorMode === 'WORD_PAGE' && (
                    <div className="inline-flex items-center gap-1 flex-wrap">
                      {!isPdfOverlayMode && (
                        <div className="inline-flex items-center h-8 rounded-md border border-slate-300 bg-white px-1.5 gap-1 text-xs">
                          <Type className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <select
                            aria-label="Chọn phông chữ"
                            value={docFontFamily}
                            onChange={(e) => setDocFontFamily(e.target.value)}
                            className="h-7 bg-transparent text-xs font-medium text-slate-700 focus:outline-none cursor-pointer max-w-[175px]"
                          >
                            <option value="ORIGINAL">
                              {source.defaultFontFamily
                                ? `Font: Theo gốc (${source.defaultFontFamily})`
                                : 'Font: Theo gốc'}
                            </option>
                            {source.defaultFontFamily &&
                              ![
                                'Times New Roman',
                                'Arial',
                                'Calibri',
                                'Tahoma',
                                'Roboto',
                                'Segoe UI',
                                'Verdana',
                                'Cambria',
                                'Helvetica',
                                'Courier New',
                              ].includes(source.defaultFontFamily) && (
                                <option value={source.defaultFontFamily}>
                                  {source.defaultFontFamily}
                                </option>
                              )}
                            <option value="Times New Roman">Times New Roman</option>
                            <option value="Arial">Arial</option>
                            <option value="Calibri">Calibri</option>
                            <option value="Tahoma">Tahoma</option>
                            <option value="Roboto">Roboto</option>
                            <option value="Segoe UI">Segoe UI</option>
                            <option value="Verdana">Verdana</option>
                            <option value="Cambria">Cambria</option>
                            <option value="Helvetica">Helvetica</option>
                            <option value="Courier New">Courier New</option>
                          </select>
                          <select
                            aria-label="Chọn cỡ chữ"
                            value={docFontSizePt}
                            onChange={(e) => setDocFontSizePt(Number(e.target.value) || 0)}
                            className="h-7 bg-transparent text-xs font-medium text-slate-700 border-l border-slate-200 pl-1 focus:outline-none cursor-pointer"
                          >
                            <option value={0}>Cỡ gốc</option>
                            <option value={10}>10 pt</option>
                            <option value={11}>11 pt</option>
                            <option value={12}>12 pt</option>
                            <option value={13}>13 pt</option>
                            <option value={14}>14 pt</option>
                          </select>
                        </div>
                      )}

                      <select
                        aria-label="Tỉ lệ hiển thị trang"
                        value={wordZoomMode}
                        onChange={(e) =>
                          setWordZoomMode(e.target.value as 'FIT' | '0.9' | '1' | '1.15')
                        }
                        className="h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-semibold text-[#005aab] cursor-pointer"
                      >
                        <option value="FIT">Vừa khung ({Math.round(autoFitZoom * 100)}%)</option>
                        <option value="0.9">Thu gọn 90%</option>
                        <option value="1">Chuẩn 100%</option>
                        <option value="1.15">Phóng to 115%</option>
                      </select>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setConfidenceFilter('ALL')}
                      className={`h-7 px-2.5 rounded font-medium whitespace-nowrap cursor-pointer ${
                        confidenceFilter === 'ALL'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Tất cả ({rows.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfidenceFilter('HIGH')}
                      className={`h-7 px-2.5 rounded font-medium whitespace-nowrap cursor-pointer ${
                        confidenceFilter === 'HIGH'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Rõ ràng ({rows.filter((r) => r.confidence === 'HIGH').length})
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowManualAdd((v) => !v)}
                    className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-[#005aab]" />
                    <span>Gắn thêm vị trí</span>
                  </button>
                </>
              )}
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
              {isPdfOverlayMode ? (
                <span>
                  Vị trí biến trên PDF:{' '}
                  <strong className="text-[#005aab]">{pdfFields.length}</strong>
                </span>
              ) : (
                <span>
                  Biến AI: <strong className="text-[#005aab]">{selectedRows.length}</strong> · Sửa tay:{' '}
                  <strong className="text-amber-700">{manualEditCount}</strong>
                </span>
              )}
              {!isPdfOverlayMode && editorMode === 'TAG_TABLE' && (
                <button
                  type="button"
                  onClick={() =>
                    toggleAllVisible(filteredRows.some((r) => !r.selected))
                  }
                  className="text-xs font-semibold text-[#005aab] hover:underline whitespace-nowrap cursor-pointer"
                >
                  {filteredRows.some((r) => !r.selected) ? 'Chọn tất cả' : 'Bỏ chọn tất cả'}
                </button>
              )}
            </div>
          </div>

          {editorMode === 'TAG_TABLE' && showManualAdd && (
            <div className="p-3 rounded-md bg-slate-50 border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-end text-xs">
              <div className="md:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Chọn dòng / ô bảng trong file Word
                </label>
                <select
                  value={manualSlotId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setManualSlotId(nextId);
                    const s = slotMap.get(nextId);
                    if (s && !s.isEmptyCell) {
                      const dotsMatch = /(\.{2,}|_{2,}|…+|☐|□)/.exec(s.text || '');
                      if (dotsMatch) setManualSnippet(dotsMatch[0]);
                    } else {
                      setManualSnippet('');
                    }
                  }}
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                >
                  {(candidateManualSlots.length > 0 ? candidateManualSlots : slots).map(
                    (s) => (
                      <option key={s.slotId} value={s.slotId}>
                        [{s.slotId}] {s.isEmptyCell ? `(Ô trống: ${s.contextHint})` : s.text.slice(0, 80)}
                      </option>
                    )
                  )}
                </select>
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Đoạn ký tự cần thay
                </label>
                <input
                  type="text"
                  disabled={Boolean(selectedManualSlot?.isEmptyCell)}
                  value={
                    selectedManualSlot?.isEmptyCell
                      ? '(Tự điền vào ô trống)'
                      : manualSnippet
                  }
                  onChange={(e) => setManualSnippet(e.target.value)}
                  placeholder="VD: ............ hoặc Công ty ABC"
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs disabled:bg-slate-100"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Gắn thành biến
                </label>
                <select
                  value={manualTag}
                  onChange={(e) => setManualTag(e.target.value)}
                  className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs font-mono"
                >
                  {selectableGroups.map((g) => (
                    <optgroup key={g.groupTitle} label={g.groupTitle}>
                      {g.items.map((item) => (
                        <option key={item.tag} value={item.tag}>
                          {item.tag} — {item.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="md:col-span-1">
                <button
                  type="button"
                  onClick={handleAddManualRow}
                  className="w-full h-8 px-2 rounded btn-primary-vnpt text-xs font-semibold inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                >
                  Thêm
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Editor Body */}
      <div
        className={`${
          isModal || inlineFullscreen
            ? 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden'
            : 'max-h-[680px] overflow-y-auto overflow-x-hidden'
        } bg-white`}
      >
        {scanning ? (
          <div className="py-16 px-6 text-center space-y-3">
            <Loader2 className="w-8 h-8 text-[#005aab] animate-spin mx-auto" />
            <div className="text-sm font-semibold text-slate-900">
              AI đang đọc hợp đồng, bốc tách biến trộn &amp; dựng Khung chỉnh sửa...
            </div>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Hệ thống tự động nhận diện loại dịch vụ, thông tin Bên A/Bên B, giá trị hợp đồng, bảng thanh toán và các ô tích ☐.
            </p>
          </div>
        ) : scanError && (!isPdfOverlayMode ? slots.length === 0 : pdfPages.length === 0) ? (
          <div className="p-6 max-w-xl mx-auto text-center space-y-3">
            <AlertCircle className="w-8 h-8 text-rose-600 mx-auto" />
            <div className="text-sm font-bold text-slate-900">
              Chưa bốc tách được tự động bằng AI
            </div>
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md p-3">
              {scanError}
            </p>
            <button
              type="button"
              onClick={() => void runScan(source)}
              className="h-8 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Thử quét lại</span>
            </button>
          </div>
        ) : (isPdfOverlayMode || (editorMode === 'WORD_PAGE' && !wordPreviewError)) ? (
          <div className="flex flex-col lg:flex-row min-h-[460px] items-start">
            <style>{`
              .vnpt-docx-preview-host .docx-wrapper {
                background: transparent !important;
                padding: 14px 8px 28px !important;
                display: flex;
                flex-direction: column;
                align-items: center;
                gap: 16px;
              }
              .vnpt-docx-preview-host section.docx {
                box-shadow: 0 2px 10px rgba(15, 23, 42, 0.12) !important;
                border: 1px solid #cbd5e1;
                margin-bottom: 0 !important;
                overflow-y: visible !important;
                height: auto !important;
                user-select: text;
                -webkit-user-select: text;
              }
              .vnpt-docx-preview-host .vnpt-word-p {
                cursor: text;
                transition: background-color 0.12s ease;
              }
              .vnpt-docx-preview-host .vnpt-word-p:hover {
                background-color: rgba(219, 234, 254, 0.35);
              }
              .vnpt-docx-preview-host .vnpt-word-p-edited {
                box-shadow: -3px 0 0 #005aab;
              }
              .vnpt-docx-preview-host .vnpt-word-cell:hover {
                background-color: rgba(219, 234, 254, 0.25);
              }
              .vnpt-docx-preview-host mark.vnpt-docx-tag-pill {
                background-color: #dbeafe;
                color: #005aab;
                border: 1px solid #93c5fd;
                border-radius: 3px;
                padding: 0 3px;
                font-weight: 600;
                cursor: pointer;
              }
              .vnpt-docx-preview-host mark.vnpt-docx-tag-pill:hover {
                background-color: #bfdbfe;
                border-color: #005aab;
              }
              .vnpt-docx-preview-host mark.vnpt-docx-search-hit {
                background-color: #fde68a;
                color: #0f172a;
                border-radius: 2px;
              }
            `}</style>

            {/* Left fluid pane: Either 100% Native PDF Overlay OR Authentic Microsoft Word Pages via docx-preview */}
            <div
              ref={wordScrollRef}
              className={`w-full lg:flex-1 min-w-0 bg-slate-200/80 overflow-y-auto relative min-h-[460px] ${
                wordZoomMode === 'FIT' ? 'overflow-x-hidden' : 'overflow-x-auto'
              }`}
            >
              {scanError && (
                <div className="m-3 mb-0 px-3.5 py-2 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>
                    {isPdfOverlayMode
                      ? `AI chưa quét hết tự động (${scanError}). Bạn bấm trực tiếp lên chữ hoặc kéo khoanh vùng trên trang PDF để đặt biến.`
                      : `AI chưa quét hết tự động (${scanError}). Bạn quét chọn hoặc bấm đúp trực tiếp trên trang Word dưới đây để đặt biến.`}
                  </span>
                </div>
              )}

              <div className="mx-3 mt-2.5 px-3 py-1.5 rounded-md bg-white/95 border border-slate-300 text-[11.5px] text-slate-700 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <MousePointerClick className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                  {isPdfOverlayMode ? (
                    <span>
                      <strong>Bấm vào bất kỳ chữ nào</strong> hoặc <strong>kéo chuột khoanh vùng trống</strong> trên bản PDF gốc để đặt/đổi biến. Khung viền, logo &amp; font chữ gốc được giữ 100%.
                    </span>
                  ) : (
                    <span>
                      <strong>Quét chọn</strong> chữ / dấu chấm <code className="font-mono">....</code> hoặc <strong>bấm đúp chuột</strong> vào bất kỳ chỗ nào (hoặc ô bảng) trên trang Word để đặt biến.
                    </span>
                  )}
                </span>
                {renderedPageCount > 0 && !wordPreviewRendering && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[#005aab] font-bold tabular-nums shrink-0">
                    Đủ {renderedPageCount} trang gốc
                  </span>
                )}
                {!isPdfOverlayMode && wordPreviewRendering && (
                  <span className="inline-flex items-center gap-1 text-[#005aab] font-semibold">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang cập nhật trang Word...</span>
                  </span>
                )}
              </div>

              {isPdfOverlayMode ? (
                <div className="p-3 flex flex-col items-center">
                  <PdfOverlayCanvas
                    pages={pdfPages}
                    spans={pdfSpans}
                    fields={pdfFields}
                    dataMap={samplePreviewMap}
                    showSamplePreview={showSamplePreview}
                    editable={true}
                    zoom={effectiveWordZoom}
                    selectedFieldId={selectedPdfFieldId}
                    onSelectFieldId={setSelectedPdfFieldId}
                    onUpsertField={(fld) =>
                      setPdfFields((prev) =>
                        prev.some((x) => x.id === fld.id)
                          ? prev.map((x) => (x.id === fld.id ? fld : x))
                          : [...prev, fld]
                      )
                    }
                    onRemoveField={(id) => {
                      setPdfFields((prev) => prev.filter((x) => x.id !== id));
                      if (selectedPdfFieldId === id) setSelectedPdfFieldId(null);
                    }}
                  />
                </div>
              ) : (
                <div
                  ref={wordHostRef}
                  onMouseUp={handleWordSurfaceMouseUp}
                  onDoubleClick={handleWordSurfaceDoubleClick}
                  style={{ zoom: effectiveWordZoom }}
                  className="vnpt-docx-preview-host w-full min-h-[420px]"
                />
              )}
            </div>

            {/* Right Sidebar: Fixed compact width so Word/PDF page keeps maximum horizontal space */}
            <div className="w-full lg:w-[340px] xl:w-[360px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-2.5 lg:sticky lg:top-0 lg:max-h-[calc(100vh-140px)]">
              <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-1.5">
                <div className="text-[11px] font-bold text-slate-800 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    <FileCode className="w-3.5 h-3.5 text-[#005aab]" />
                    <span>Kho biến trộn nhanh</span>
                  </span>
                </div>
                {isPdfOverlayMode ? (
                  selectedPdfFieldId && pdfFields.some((f) => f.id === selectedPdfFieldId) ? (
                    <div className="text-[11px] text-[#005aab] bg-blue-50 border border-blue-200 rounded px-2 py-1.5">
                      <div className="font-semibold truncate">
                        Đang chọn ô PDF:{' '}
                        <span className="font-mono">
                          {pdfFields.find((f) => f.id === selectedPdfFieldId)?.tag}
                        </span>
                      </div>
                      <div className="text-[10.5px] text-slate-600 truncate">
                        Bấm biến bên dưới để đổi nhanh cho ô này
                      </div>
                    </div>
                  ) : (
                    <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
                      <strong>Bấm trực tiếp</strong> lên chữ hoặc <strong>kéo khoanh vùng</strong> trên trang PDF bên trái để đặt biến <code className="font-mono">{'{...}'}</code>.
                    </div>
                  )
                ) : floatingPicker ? (
                  <div className="text-[11px] text-[#005aab] bg-blue-50 border border-blue-200 rounded px-2 py-1.5">
                    <div className="font-semibold truncate">
                      Đang chọn đoạn: &ldquo;{floatingPicker.selectedText || '(Ô trống)'}&rdquo;
                    </div>
                    <div className="text-[10.5px] text-slate-600 truncate">
                      Bấm biến trong popup hoặc bên dưới để gắn ngay
                    </div>
                  </div>
                ) : activeWordSlotId && slotMap.get(activeWordSlotId) ? (
                  <div className="text-[11px] text-[#005aab] bg-blue-50 border border-blue-200 rounded px-2 py-1.5">
                    <div className="font-semibold truncate">
                      Vị trí vừa chạm: <span className="font-mono">{activeWordSlotId}</span>
                    </div>
                    <div className="text-[10.5px] text-slate-600 truncate">
                      {getSlotDisplayText(slotMap.get(activeWordSlotId)!) || '(Ô bảng trống)'}
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2 py-1.5">
                    <strong>Quét chọn</strong> đoạn chữ/dấu chấm hoặc <strong>bấm đúp</strong> vào trang Word bên trái để mở bảng chọn biến ngay tại con trỏ.
                  </div>
                )}
              </div>

              {isPdfOverlayMode && pdfFields.length > 0 && (
                <div className="p-2 rounded-lg bg-white border border-slate-200 space-y-1.5">
                  <div className="text-[10.5px] font-bold text-slate-700 uppercase tracking-wide flex items-center justify-between">
                    <span>Biến đã gắn trên PDF ({pdfFields.length})</span>
                    <button
                      type="button"
                      onClick={() => {
                        setPdfFields([]);
                        setSelectedPdfFieldId(null);
                      }}
                      className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer normal-case"
                    >
                      Xóa hết
                    </button>
                  </div>
                  <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                    {pdfFields.map((fld) => (
                      <div
                        key={fld.id}
                        className={`px-2 py-1 rounded border text-[11px] flex items-center justify-between gap-1.5 cursor-pointer ${
                          selectedPdfFieldId === fld.id
                            ? 'bg-blue-50 border-[#005aab] text-[#005aab]'
                            : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                        }`}
                        onClick={() => setSelectedPdfFieldId(fld.id)}
                      >
                        <div className="min-w-0">
                          <div className="font-mono font-bold truncate">{fld.tag}</div>
                          {fld.originalText && (
                            <div className="text-[10px] text-slate-500 truncate">
                              Gốc: {fld.originalText}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPdfFields((prev) => prev.filter((x) => x.id !== fld.id));
                            if (selectedPdfFieldId === fld.id) setSelectedPdfFieldId(null);
                          }}
                          title="Gỡ biến này"
                          className="w-5 h-5 rounded hover:bg-rose-100 text-slate-400 hover:text-rose-600 inline-flex items-center justify-center shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Search & Custom Variable Add */}
              <div className="space-y-1.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={tagSidebarFilter}
                    onChange={(e) => setTagSidebarFilter(e.target.value)}
                    placeholder="Tìm biến (vd: ten_khach, ngay_ky, serial...)"
                    className="w-full h-8 pl-8 pr-2.5 rounded-md border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#005aab]"
                  />
                </div>

                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={customTagInput}
                    onChange={(e) => setCustomTagInput(e.target.value.replace(/[{}\s]/g, ''))}
                    placeholder="Tạo biến mới (vd: ma_hop_dong_cu)"
                    className="flex-1 min-w-0 h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-mono focus:outline-none focus:border-[#005aab]"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      const clean = customTagInput.trim();
                      if (!clean) return;
                      if (isPdfOverlayMode) {
                        if (!selectedPdfFieldId) {
                          showToast(
                            'Hãy bấm lên chữ hoặc khoanh vùng trên trang PDF trước để gắn biến.',
                            'warning'
                          );
                          return;
                        }
                        setPdfFields((prev) =>
                          prev.map((f) =>
                            f.id === selectedPdfFieldId ? { ...f, tag: `{${clean}}` } : f
                          )
                        );
                        setCustomTagInput('');
                        return;
                      }
                      if (floatingPicker) {
                        applyTagFromPicker(`{${clean}}`);
                        setCustomTagInput('');
                        return;
                      }
                      const targetSlot = activeWordSlotId ? slotMap.get(activeWordSlotId) : null;
                      if (!targetSlot) {
                        showToast('Hãy quét chọn hoặc bấm đúp 1 vị trí trên trang Word trước.', 'warning');
                        return;
                      }
                      handleInsertTagIntoSlot(targetSlot, `{${clean}}`);
                      setCustomTagInput('');
                    }}
                    className="h-7 px-2.5 rounded bg-white hover:bg-blue-50 border border-slate-300 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Gắn</span>
                  </button>
                </div>
              </div>

              {/* Grouped Variable Buttons */}
              <div className="flex-1 overflow-y-auto space-y-2.5 pr-0.5 max-h-[420px]">
                {filteredSidebarTagGroups.map((grp) => (
                  <div key={grp.groupTitle} className="space-y-1">
                    <div className="text-[10px] font-bold text-[#005aab] uppercase tracking-wide sticky top-0 bg-slate-50 py-0.5">
                      {grp.groupTitle}
                    </div>
                    <div className="space-y-1">
                      {grp.items.map((item) => (
                        <button
                          key={item.tag}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            if (isPdfOverlayMode) {
                              if (!selectedPdfFieldId) {
                                showToast(
                                  'Hãy bấm vào chữ hoặc khoanh vùng trên trang PDF trước để chọn vị trí đặt biến.',
                                  'warning'
                                );
                                return;
                              }
                              setPdfFields((prev) =>
                                prev.map((f) =>
                                  f.id === selectedPdfFieldId ? { ...f, tag: item.tag } : f
                                )
                              );
                              return;
                            }
                            if (floatingPicker) {
                              applyTagFromPicker(item.tag);
                              return;
                            }
                            const targetSlot = activeWordSlotId
                              ? slotMap.get(activeWordSlotId)
                              : null;
                            if (!targetSlot) {
                              showToast(
                                'Hãy quét chọn hoặc bấm đúp vào chữ/dấu chấm trên trang Word bên trái trước.',
                                'warning'
                              );
                              return;
                            }
                            handleInsertTagIntoSlot(targetSlot, item.tag);
                          }}
                          className="w-full px-2 py-1.5 rounded border border-slate-200 bg-white hover:bg-blue-50 hover:border-[#005aab] text-left transition cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono font-bold text-[#005aab] truncate">
                              {item.tag}
                            </div>
                            <div className="text-[10.5px] text-slate-600 truncate">
                              {item.label}
                            </div>
                          </div>
                          <Plus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Floating Selection / Double-Click Variable Picker Popover */}
            {floatingPicker && (
              <div
                ref={floatingPopoverRef}
                style={{
                  top:
                    floatingPicker.rect.bottom + 390 < window.innerHeight
                      ? `${Math.max(12, floatingPicker.rect.bottom + 8)}px`
                      : `${Math.max(12, floatingPicker.rect.top - 385)}px`,
                  left: `${Math.min(
                    Math.max(12, floatingPicker.rect.left),
                    Math.max(12, window.innerWidth - 372)
                  )}px`,
                }}
                className="fixed z-[130] w-[356px] max-w-[calc(100vw-24px)] bg-white rounded-lg border border-slate-300 shadow-2xl overflow-hidden flex flex-col"
              >
                <div className="px-3 py-2 bg-[#005aab] text-white flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold uppercase tracking-wide opacity-90">
                      {floatingPicker.mode === 'EDIT_TAG'
                        ? 'Đổi hoặc gỡ biến trộn'
                        : floatingPicker.mode === 'EMPTY_CELL'
                        ? `Điền biến vào ô trống [${floatingPicker.slot.slotId}]`
                        : 'Đặt biến thay cho đoạn đã chọn'}
                    </div>
                    <div className="text-xs font-mono truncate mt-0.5 bg-white/15 px-1.5 py-0.5 rounded">
                      {floatingPicker.mode === 'EMPTY_CELL'
                        ? floatingPicker.slot.contextHint || '(Ô bảng trống)'
                        : floatingPicker.selectedText}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setFloatingPicker(null)}
                    className="p-1 rounded hover:bg-white/20 text-white shrink-0 cursor-pointer"
                    title="Đóng (Esc)"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="p-2.5 space-y-2 border-b border-slate-200 bg-slate-50">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={pickerSearchInputRef}
                      type="text"
                      value={pickerSearch}
                      onChange={(e) => setPickerSearch(e.target.value)}
                      placeholder="Tìm tên biến (vd: ten_khach, ngay_ky, serial...)"
                      className="w-full h-8 pl-8 pr-2.5 rounded border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#005aab]"
                    />
                  </div>

                  {/* Custom tag creator */}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={pickerCustomTag}
                      onChange={(e) => setPickerCustomTag(e.target.value.replace(/[{}\s]/g, ''))}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && pickerCustomTag.trim()) {
                          e.preventDefault();
                          applyTagFromPicker(pickerCustomTag.trim());
                        }
                      }}
                      placeholder="Hoặc gõ biến tự tạo mới (vd: so_cccd)..."
                      className="flex-1 min-w-0 h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-mono focus:outline-none focus:border-[#005aab]"
                    />
                    <button
                      type="button"
                      disabled={!pickerCustomTag.trim()}
                      onClick={() => applyTagFromPicker(pickerCustomTag.trim())}
                      className="h-7 px-2.5 rounded btn-primary-vnpt text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-45"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Tạo &amp; Gắn</span>
                    </button>
                  </div>

                  {/* Quick Smart Recommendations */}
                  {pickerSuggestions.recommended.length > 0 && !pickerSearch.trim() && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-bold text-emerald-700 uppercase tracking-wide">
                        Gợi ý phù hợp ngữ cảnh
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {pickerSuggestions.recommended.map((item) => (
                          <button
                            key={item.tag}
                            type="button"
                            onClick={() => applyTagFromPicker(item.tag)}
                            title={item.label}
                            className="px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-[11px] font-mono font-semibold cursor-pointer"
                          >
                            {item.tag}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Scrollable Variable Catalog */}
                <div className="max-h-52 overflow-y-auto p-2 space-y-2 bg-white">
                  {pickerSuggestions.filteredGroups.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-500">
                      Không thấy biến sẵn có. Nhập tên ở ô &ldquo;Hoặc gõ biến tự tạo mới&rdquo; bên trên rồi bấm <strong>Tạo &amp; Gắn</strong>.
                    </div>
                  ) : (
                    pickerSuggestions.filteredGroups.map((grp) => (
                      <div key={grp.groupTitle} className="space-y-1">
                        <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide px-1">
                          {grp.groupTitle}
                        </div>
                        <div className="space-y-0.5">
                          {grp.items.map((item) => (
                            <button
                              key={item.tag}
                              type="button"
                              onClick={() => applyTagFromPicker(item.tag)}
                              className="w-full px-2 py-1.5 rounded hover:bg-blue-50 text-left flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <span className="text-[11px] font-mono font-bold text-[#005aab] truncate">
                                {item.tag}
                              </span>
                              <span className="text-[11px] text-slate-600 truncate">
                                {item.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Inline Line Edit / Remove Tag Footer */}
                <div className="px-2.5 py-2 bg-slate-50 border-t border-slate-200 space-y-2">
                  {pickerInlineEditOpen && (
                    <div className="space-y-1.5">
                      <textarea
                        rows={2}
                        value={pickerInlineText}
                        onChange={(e) => setPickerInlineText(e.target.value)}
                        className="w-full px-2 py-1 rounded border border-[#005aab] bg-white text-xs text-slate-900 focus:outline-none"
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPickerInlineEditOpen(false)}
                          className="h-6 px-2 rounded border border-slate-300 bg-white text-[11px] text-slate-600 cursor-pointer"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setManualLineEdits((prev) => ({
                              ...prev,
                              [floatingPicker.slot.slotId]: pickerInlineText,
                            }));
                            setFloatingPicker(null);
                            showToast('Đã cập nhật nội dung dòng trên trang Word.', 'success');
                          }}
                          className="h-6 px-2.5 rounded btn-primary-vnpt text-[11px] font-semibold cursor-pointer"
                        >
                          Lưu dòng này
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setPickerInlineEditOpen((v) => !v)}
                      className="text-[11px] font-semibold text-slate-700 hover:text-[#005aab] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{pickerInlineEditOpen ? 'Ẩn sửa cả dòng' : 'Sửa chữ cả dòng này'}</span>
                    </button>

                    {floatingPicker.mode === 'EDIT_TAG' && (
                      <button
                        type="button"
                        onClick={handleRemoveTagFromPicker}
                        className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Gỡ biến</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : editorMode === 'DOC_FRAME' || (editorMode === 'WORD_PAGE' && wordPreviewError) ? (
          <div className="divide-y divide-slate-200">
            {scanError && (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 text-xs text-amber-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>AI chưa phân tích được đầy đủ ({scanError}), bạn có thể sửa và chèn biến trực tiếp ngay dưới đây.</span>
              </div>
            )}
            {filteredDocSlots.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-500">
                Không có dòng văn bản nào khớp bộ lọc hiện tại.
              </div>
            ) : (
              filteredDocSlots.map((slot) => {
                const isManuallyEdited = Object.prototype.hasOwnProperty.call(
                  manualLineEdits,
                  slot.slotId
                );
                const slotRows = rowsBySlotMap.get(slot.slotId) || [];
                const activeCount = slotRows.filter((r) => r.selected).length;
                const displayText = getSlotDisplayText(slot);
                const previewOrLive = showSamplePreview
                  ? renderSamplePreviewLine(displayText, samplePreviewMap)
                  : displayText;
                const hasVars = /\{[a-zA-Z0-9_.-]+\}/.test(displayText);
                const isEditingThis = editingSlotId === slot.slotId && !showSamplePreview;
                const isPickerOpen = activeTagPickerSlotId === slot.slotId;

                return (
                  <div
                    key={slot.slotId}
                    className={`px-4 py-2.5 transition ${
                      isManuallyEdited
                        ? 'bg-amber-50/40'
                        : hasVars || activeCount > 0
                        ? 'bg-blue-50/25'
                        : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="w-12 shrink-0 pt-0.5">
                        <span className="text-[11px] font-mono font-semibold text-slate-500 tabular-nums">
                          {slot.slotId}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0 space-y-1">
                        {slot.contextHint && (
                          <div className="text-[10.5px] text-slate-500 truncate">
                            {slot.contextHint}
                          </div>
                        )}

                        {isEditingThis ? (
                          <textarea
                            ref={(el) => {
                              lineInputRefs.current[slot.slotId] = el;
                            }}
                            rows={Math.min(5, Math.max(1, Math.ceil(displayText.length / 85)))}
                            value={displayText}
                            onChange={(e) =>
                              handleChangeLineText(slot.slotId, e.target.value)
                            }
                            onBlur={() => {
                              if (!isPickerOpen) {
                                setEditingSlotId(null);
                              }
                            }}
                            autoFocus
                            className="w-full px-2.5 py-1.5 rounded-md border border-[#005aab] bg-white text-xs text-slate-900 leading-relaxed focus:outline-none font-sans"
                          />
                        ) : (
                          <div
                            onClick={() => {
                              if (!showSamplePreview) setEditingSlotId(slot.slotId);
                            }}
                            title={
                              showSamplePreview
                                ? 'Tắt chế độ xem thử để chỉnh sửa dòng này'
                                : 'Bấm trực tiếp vào dòng để sửa chữ hoặc chèn {biến}'
                            }
                            className={`text-xs leading-relaxed break-words rounded px-1.5 py-1 -mx-1.5 ${
                              !showSamplePreview
                                ? 'cursor-text hover:bg-white hover:ring-1 hover:ring-slate-300'
                                : ''
                            } ${
                              showSamplePreview && hasVars
                                ? 'text-emerald-950 font-medium bg-emerald-50/60'
                                : 'text-slate-900'
                            }`}
                          >
                            {previewOrLive ? (
                              showSamplePreview ? (
                                previewOrLive
                              ) : (
                                highlightTagsNodes(previewOrLive)
                              )
                            ) : (
                              <span className="italic text-slate-400">
                                (Ô trống — bấm để nhập chữ hoặc chèn biến)
                              </span>
                            )}
                          </div>
                        )}

                        {(isManuallyEdited || activeCount > 0) &&
                          slot.text &&
                          displayText !== slot.text && (
                            <div className="text-[10.5px] text-slate-400 truncate">
                              Gốc: {slot.text}
                            </div>
                          )}

                        {isPickerOpen && (
                          <div className="mt-1.5 p-2.5 rounded-md bg-slate-50 border border-slate-300 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-800">
                              <span className="flex items-center gap-1">
                                <FileCode className="w-3.5 h-3.5 text-[#005aab]" />
                                Chọn biến để chèn vào dòng {slot.slotId}
                              </span>
                              <button
                                type="button"
                                onClick={() => setActiveTagPickerSlotId(null)}
                                className="text-slate-500 hover:text-slate-900 cursor-pointer"
                              >
                                Đóng
                              </button>
                            </div>
                            <div className="max-h-44 overflow-y-auto space-y-2 pr-1">
                              {selectableGroups.map((grp) => (
                                <div key={grp.groupTitle} className="space-y-1">
                                  <div className="text-[10px] font-bold text-slate-500 uppercase">
                                    {grp.groupTitle}
                                  </div>
                                  <div className="flex flex-wrap gap-1">
                                    {grp.items.map((item) => (
                                      <button
                                        key={item.tag}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          handleInsertTagIntoSlot(slot, item.tag);
                                        }}
                                        title={item.label}
                                        className="px-2 py-0.5 rounded bg-white hover:bg-blue-50 border border-slate-300 hover:border-[#005aab] text-[11px] font-mono text-slate-800 cursor-pointer"
                                      >
                                        {item.tag}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>

                      {!showSamplePreview && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveTagPickerSlotId((cur) =>
                                cur === slot.slotId ? null : slot.slotId
                              )
                            }
                            className="h-7 px-2 rounded bg-white hover:bg-blue-50 border border-slate-300 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                            title="Chèn nhanh mã biến {tag} vào dòng này"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Chèn biến</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingSlotId((cur) =>
                                cur === slot.slotId ? null : slot.slotId
                              )
                            }
                            className="w-7 h-7 rounded bg-white hover:bg-slate-100 border border-slate-300 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                            title="Sửa trực tiếp nội dung dòng"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {isManuallyEdited && (
                            <button
                              type="button"
                              onClick={() => handleRevertLineText(slot.slotId)}
                              className="w-7 h-7 rounded bg-white hover:bg-amber-50 border border-amber-300 text-amber-700 inline-flex items-center justify-center cursor-pointer"
                              title="Khôi phục dòng về đề xuất AI"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="py-12 px-6 text-center space-y-2">
            <div className="text-sm font-semibold text-slate-800">
              Chưa có đề xuất biến nào khớp bộ lọc hiện tại
            </div>
            <p className="text-xs text-slate-500">
              Bạn có thể chuyển sang tab &ldquo;Khung sửa nội dung&rdquo; để bấm trực tiếp vào từng dòng và chèn biến {'{...}'}.
            </p>
          </div>
        ) : (
          <table className="w-full table-fixed text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
              <tr>
                <th className="py-2.5 pl-4 pr-2 w-14 text-center">Áp dụng</th>
                <th className="py-2.5 px-3">Nội dung gốc &amp; Xem trước sau khi gắn</th>
                <th className="py-2.5 px-3 w-44 sm:w-52">Đoạn cần thay</th>
                <th className="py-2.5 px-3 w-52 sm:w-68">Biến trộn gắn vào</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {filteredRows.map((row) => {
                const slot = slotMap.get(row.slotId);
                const previewLine =
                  row.actionType === 'FILL_EMPTY'
                    ? row.tag
                    : replaceSingleSnippet(
                        slot?.text || '',
                        row.anchorText,
                        row.targetSnippet,
                        row.tag
                      );
                return (
                  <tr
                    key={row.id}
                    className={
                      row.selected
                        ? 'bg-white hover:bg-slate-50/70'
                        : 'bg-slate-50/60 opacity-65'
                    }
                  >
                    <td className="py-3 pl-4 pr-2 align-top text-center">
                      <input
                        type="checkbox"
                        checked={row.selected}
                        onChange={(e) =>
                          updateRow(row.id, { selected: e.target.checked })
                        }
                        className="w-4 h-4 rounded text-[#005aab] mt-0.5 cursor-pointer"
                      />
                    </td>

                    <td className="py-3 px-3 align-top space-y-1.5 min-w-0">
                      <div className="flex items-center gap-2 text-[11px] text-slate-500 tabular-nums">
                        <span className="font-mono font-semibold text-slate-700">
                          {row.slotId}
                        </span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              row.confidence === 'HIGH' ? 'bg-emerald-500' : 'bg-amber-500'
                            }`}
                          />
                          <span>{row.confidence === 'HIGH' ? 'Khớp rõ' : 'Kiểm tra'}</span>
                        </span>
                        {slot?.contextHint && (
                          <>
                            <span>·</span>
                            <span className="text-slate-600 truncate max-w-xs">
                              {slot.contextHint}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="text-xs text-slate-700 leading-relaxed break-words">
                        <span className="font-semibold text-slate-500">Gốc: </span>
                        {slot?.isEmptyCell ? (
                          <span className="italic text-slate-400">(Ô bảng trống)</span>
                        ) : (
                          <span>{slot?.text || row.anchorText}</span>
                        )}
                      </div>

                      <div className="text-xs text-slate-900 bg-blue-50/50 px-2 py-1 rounded border border-blue-100 leading-relaxed break-words">
                        <span className="font-semibold text-[#005aab]">Sau gắn: </span>
                        <span>{previewLine}</span>
                      </div>

                      {row.reason && (
                        <div className="text-[11px] text-slate-500">{row.reason}</div>
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      {row.actionType === 'FILL_EMPTY' ? (
                        <div className="text-[11px] text-slate-500 italic pt-1">
                          Điền vào ô trống
                        </div>
                      ) : (
                        <input
                          type="text"
                          value={row.targetSnippet}
                          onChange={(e) =>
                            updateRow(row.id, { targetSnippet: e.target.value })
                          }
                          className="w-full h-8 px-2 rounded border border-slate-300 bg-white font-mono text-[11px] focus:outline-none focus:border-[#005aab]"
                        />
                      )}
                    </td>

                    <td className="py-3 px-3 align-top">
                      <select
                        value={row.tag}
                        onChange={(e) => updateRow(row.id, { tag: e.target.value })}
                        className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs font-mono font-semibold text-[#005aab] focus:outline-none focus:border-[#005aab]"
                      >
                        {!tagCatalogFlat.some((item) => item.tag === row.tag) && (
                          <option value={row.tag}>{row.tag} — Biến tự tạo</option>
                        )}
                        {selectableGroups.map((g) => (
                          <optgroup key={g.groupTitle} label={g.groupTitle}>
                            {g.items.map((item) => (
                              <option key={item.tag} value={item.tag}>
                                {item.tag} — {item.label}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Footer Save / Export Bar */}
      <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="text-xs text-slate-600 tabular-nums">
          {isPdfOverlayMode
            ? 'Bấm trực tiếp lên bất kỳ chữ nào hoặc khoanh vùng trên trang PDF gốc để gắn biến trước khi lưu.'
            : 'Quét chọn hoặc bấm đúp vào chữ, dấu chấm hay ô bảng trên “Trang Word mẫu” để đặt biến trực tiếp trước khi lưu.'}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onCancel && (
            <button
              type="button"
              disabled={applying}
              onClick={onCancel}
              className="h-9 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Đóng
            </button>
          )}
          <button
            type="button"
            disabled={
              scanning ||
              applying ||
              (isPdfOverlayMode ? pdfPages.length === 0 : slots.length === 0)
            }
            onClick={() => void handleDownloadPatchedDocx()}
            className="h-9 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#005aab]" />
            <span>{isPdfOverlayMode ? 'Tải Word giữ nguyên khung (.docx)' : 'Tải file Word (.docx)'}</span>
          </button>
          {source.existingTemplateId && (
            <button
              type="button"
              disabled={
                scanning ||
                applying ||
                (isPdfOverlayMode ? pdfPages.length === 0 : slots.length === 0)
              }
              onClick={() => void handleApplyAndSaveTemplate(true)}
              className="h-9 px-3 rounded-md bg-white hover:bg-blue-50 border border-blue-200 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              title="Tạo 1 mẫu mới chứa các biến vừa gắn mà không thay đổi mẫu cũ"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Lưu bản mới (Giữ mẫu gốc)</span>
            </button>
          )}
          <button
            type="button"
            disabled={
              scanning ||
              applying ||
              (isPdfOverlayMode ? pdfPages.length === 0 : slots.length === 0)
            }
            onClick={() => void handleApplyAndSaveTemplate(false)}
            className="h-9 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {applying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>
              {metaDocKind === 'DRAFT_INVOICE' ? 'Lưu Mẫu Hóa đơn nháp' : 'Lưu thành Hợp đồng mẫu'} (
              {totalChangesCount > 0 ? totalChangesCount : 'Sẵn sàng'})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
