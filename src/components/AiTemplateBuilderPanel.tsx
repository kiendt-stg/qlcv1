import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  FileCode,
  FileText,
  FileUp,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Tag,
  Upload,
} from 'lucide-react';
import { ToastType } from '../types';
import {
  AiTemplateAutoTagSuggestion,
  convertFilesToTemplateSource,
  isDocxTemplateFile,
  requestAiTemplateAutoTag,
} from '../utils/aiWorkspaceTools';
import {
  DocxApprovedAutoTag,
  DocxExtractedSlot,
  applyDocxAutoTags,
  getSampleWordMergePreviewMap,
  extractDocxTaggableSlots,
  inspectDocxTemplate,
} from '../utils/customDocxMerge';
import {
  CustomWordDocKind,
  CustomWordTemplateMeta,
  MAX_WORD_TEMPLATE_BYTES,
  WORD_MERGE_TAG_GROUPS,
  getWordTemplateBinary,
  saveWordTemplate,
} from '../utils/wordTemplateStore';

const ACCEPTED_TEMPLATE_FILES =
  '.docx,.doc,.pdf,.txt,.md,.html,.htm,.rtf,.xlsx,.xls,.csv,image/*,.jpg,.jpeg,.png,.webp,.heic,.heif';

export interface AutoTagTemplateSource {
  existingTemplateId?: string;
  name: string;
  fileName: string;
  originalFileName?: string;
  serviceName: string;
  docKind: CustomWordDocKind;
  isDefault: boolean;
  binary: ArrayBuffer;
  autoDetectMetadata?: boolean;
  precomputedSummary?: string;
  precomputedMappings?: AiTemplateAutoTagSuggestion[];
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

interface AiTemplateBuilderPanelProps {
  ownerUsername: string;
  services: string[];
  existingTemplates?: CustomWordTemplateMeta[];
  initialSource?: AutoTagTemplateSource | null;
  isModal?: boolean;
  onSavedTemplate: (savedMeta: CustomWordTemplateMeta, appliedCount: number) => Promise<void> | void;
  onOpenTemplatesLibrary?: () => void;
  onCancel?: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const DOC_KIND_LABELS: Record<CustomWordDocKind, string> = {
  CONTRACT: 'Hợp đồng dịch vụ',
  HANDOVER: 'Biên bản bàn giao',
  APPENDIX: 'Phụ lục gia hạn',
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
  const [rows, setRows] = useState<EditableAutoTagRow[]>([]);
  const [manualLineEdits, setManualLineEdits] = useState<Record<string, string>>({});
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [activeTagPickerSlotId, setActiveTagPickerSlotId] = useState<string | null>(null);

  const [templateSummary, setTemplateSummary] = useState('');
  const [scanning, setScanning] = useState(false);
  const [convertingLabel, setConvertingLabel] = useState('');
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [scanError, setScanError] = useState('');
  const [applying, setApplying] = useState(false);
  const [savedSuccessMeta, setSavedSuccessMeta] = useState<CustomWordTemplateMeta | null>(null);

  // Edit frame view controls
  const [editorMode, setEditorMode] = useState<'DOC_FRAME' | 'TAG_TABLE'>('DOC_FRAME');
  const [lineFilterMode, setLineFilterMode] = useState<'ALL' | 'TAGGED_OR_EDITED'>('ALL');
  const [showSamplePreview, setShowSamplePreview] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [confidenceFilter, setConfidenceFilter] = useState<'ALL' | 'HIGH'>('ALL');

  // Manual row builder in tag table
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualSlotId, setManualSlotId] = useState('');
  const [manualSnippet, setManualSnippet] = useState('');
  const [manualTag, setManualTag] = useState('{ten_khach_hang}');

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lineInputRefs = useRef<Record<string, HTMLInputElement | HTMLTextAreaElement | null>>({});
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

  const slotMap = useMemo(() => {
    const map = new Map<string, DocxExtractedSlot>();
    slots.forEach((s) => map.set(s.slotId, s));
    return map;
  }, [slots]);

  const rowsBySlotMap = useMemo(() => {
    const map = new Map<string, EditableAutoTagRow[]>();
    rows.forEach((r) => {
      const list = map.get(r.slotId) || [];
      list.push(r);
      map.set(r.slotId, list);
    });
    return map;
  }, [rows]);

  const runScan = async (targetSource: AutoTagTemplateSource, forceRescan = false) => {
    setScanning(true);
    setScanError('');
    setTemplateSummary('');
    setSavedSuccessMeta(null);
    setRows([]);
    setManualLineEdits({});
    setEditingSlotId(null);
    setActiveTagPickerSlotId(null);

    try {
      inspectDocxTemplate(targetSource.binary);
      const extracted = extractDocxTaggableSlots(targetSource.binary);
      setSlots(extracted);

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
            `Đã chuyển đổi "${
              targetSource.originalFileName || targetSource.fileName
            }" sang mẫu Word (.docx) và bốc tách ${targetSource.precomputedMappings.length} vị trí biến.`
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
    setSearchQuery('');
    setConfidenceFilter('ALL');
    setShowManualAdd(false);
    void runScan(initialSource, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSource]);

  const processSelectedFiles = async (files: File[]) => {
    if (files.length === 0) return;

    const totalSize = files.reduce((acc, f) => acc + f.size, 0);
    if (totalSize > MAX_WORD_TEMPLATE_BYTES * 2 || files.some((f) => f.size > MAX_WORD_TEMPLATE_BYTES)) {
      showToast('Dung lượng tệp vượt quá giới hạn 15 MB mỗi tệp.', 'error');
      return;
    }

    const primary = files[0];

    if (files.length === 1 && isDocxTemplateFile(primary)) {
      try {
        const arrayBuffer = await primary.arrayBuffer();
        inspectDocxTemplate(arrayBuffer);

        const resolvedDocKind: CustomWordDocKind =
          uploadDocKindHint === 'AUTO' ? 'CONTRACT' : uploadDocKindHint;
        const resolvedService = uploadServiceHint === 'AUTO' ? 'ALL' : uploadServiceHint;
        const baseTitle = primary.name.replace(/\.docx$/i, '').trim();

        const nextSource: AutoTagTemplateSource = {
          name: baseTitle || 'Mẫu hợp đồng VNPT mới',
          fileName: primary.name,
          originalFileName: primary.name,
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
      });

      const nextSource: AutoTagTemplateSource = {
        name: converted.name,
        fileName: converted.fileName,
        originalFileName: converted.originalFileName,
        serviceName: converted.serviceName,
        docKind: converted.docKind,
        isDefault: true,
        binary: converted.binary,
        autoDetectMetadata: false,
        precomputedSummary: converted.templateSummary,
        precomputedMappings: converted.precomputedMappings,
      };

      setSource(nextSource);
      setMetaName(nextSource.name);
      setMetaService(nextSource.serviceName);
      setMetaDocKind(nextSource.docKind);
      setMetaIsDefault(true);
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
    await processSelectedFiles(files);
  };

  const handleLoadExistingTemplate = async (tpl: CustomWordTemplateMeta) => {
    setScanning(true);
    try {
      const stored = await getWordTemplateBinary(tpl.id, ownerUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file Word của mẫu này.', 'error');
        setScanning(false);
        return;
      }
      const nextSource: AutoTagTemplateSource = {
        existingTemplateId: tpl.id,
        name: tpl.name,
        fileName: tpl.fileName,
        serviceName: tpl.serviceName,
        docKind: tpl.docKind,
        isDefault: Boolean(tpl.isDefault),
        binary: stored.binary,
        autoDetectMetadata: false,
      };
      setSource(nextSource);
      setMetaName(tpl.name);
      setMetaService(tpl.serviceName || 'ALL');
      setMetaDocKind(tpl.docKind || 'CONTRACT');
      setMetaIsDefault(Boolean(tpl.isDefault));
      void runScan(nextSource);
    } catch {
      showToast('Không thể mở dữ liệu mẫu Word.', 'error');
      setScanning(false);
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
  const totalChangesCount = selectedRows.length + manualEditCount;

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
    if (
      inputEl &&
      typeof inputEl.selectionStart === 'number' &&
      typeof inputEl.selectionEnd === 'number'
    ) {
      const start = inputEl.selectionStart;
      const end = inputEl.selectionEnd;
      nextText = currentText.slice(0, start) + tag + currentText.slice(end);
    } else {
      const trimmedEnd = currentText.replace(/\s+$/g, '');
      nextText = trimmedEnd ? `${trimmedEnd} ${tag}` : tag;
    }
    setManualLineEdits((prev) => ({
      ...prev,
      [slot.slotId]: nextText,
    }));
    setEditingSlotId(slot.slotId);
    setActiveTagPickerSlotId(null);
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

  const handleDownloadPatchedDocx = () => {
    if (!source) return;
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
      const blob = new Blob([result.patchedBuffer], {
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

  const handleApplyAndSaveTemplate = async () => {
    if (!source) return;
    if (!metaName.trim()) {
      showToast('Vui lòng nhập Tên mẫu hợp đồng trước khi lưu.', 'warning');
      return;
    }

    const approved = buildApprovedList();
    setApplying(true);
    try {
      const existingCheck = inspectDocxTemplate(source.binary);
      if (approved.length === 0 && existingCheck.detectedTags.length === 0) {
        showToast(
          'Chưa có biến trộn nào được chọn hoặc chỉnh sửa để lưu thành hợp đồng mẫu.',
          'warning'
        );
        return;
      }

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
          'Không có vị trí nào khớp để chèn biến vào file Word. Bạn có thể chuyển sang tab "Khung sửa trực tiếp" để gõ/chèn biến ngay trên dòng đó.',
          'warning'
        );
        return;
      }

      const saved = await saveWordTemplate({
        ...(source.existingTemplateId ? { id: source.existingTemplateId } : {}),
        ownerUsername,
        name: metaName.trim(),
        serviceName: metaService || 'ALL',
        docKind: metaDocKind || 'CONTRACT',
        fileName: source.fileName,
        sizeBytes: result.patchedBuffer.byteLength,
        detectedTags: result.detectedTags,
        delimiterMode: result.delimiterMode,
        isDefault: metaIsDefault,
        binary: result.patchedBuffer,
      });

      setSavedSuccessMeta(saved);
      await onSavedTemplate(saved, result.appliedCount);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể lưu hợp đồng mẫu.',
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
                <option value="AUTO">Tự nhận diện (Hợp đồng / Biên bản / Phụ lục)</option>
                <option value="CONTRACT">Hợp đồng cung cấp dịch vụ</option>
                <option value="HANDOVER">Biên bản bàn giao / nghiệm thu</option>
                <option value="APPENDIX">Phụ lục gia hạn / bổ sung</option>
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
                  Nhận <strong>.docx, .doc, .pdf, ảnh chụp (chọn nhiều trang), .txt, .html, .rtf, .md, .xlsx</strong>. AI tự chuyển đổi thành Word chuẩn, tách tên công ty, MST, địa chỉ, giá trị thành biến {'{...}'} rồi mở Khung sửa trước khi lưu.
                </p>
                <div className="pt-1">
                  <span className="inline-flex h-9 px-4 rounded-md btn-primary-vnpt text-xs font-semibold items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Chọn file (Word, PDF, Ảnh, TXT...)</span>
                  </span>
                </div>
              </>
            )}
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
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept={ACCEPTED_TEMPLATE_FILES}
        onChange={(e) => void handlePickUploadFile(e)}
        className="hidden"
      />

      {/* Top Action Header */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-[#005aab]/10 text-[#005aab] flex items-center justify-center shrink-0 mt-0.5">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
              Khung sửa &amp; Chuẩn hóa Hợp đồng mẫu
            </h3>
            <p className="text-xs text-slate-600 truncate mt-0.5 tabular-nums">
              Nguồn gốc:{' '}
              <strong className="text-slate-800">
                {source.originalFileName || source.fileName}
              </strong>
              {source.originalFileName && source.originalFileName !== source.fileName
                ? ` → ${source.fileName}`
                : ''}
              {slots.length > 0 ? ` · ${slots.length} dòng/ô đã bốc tách` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {!isModal && (
            <button
              type="button"
              disabled={scanning || applying || Boolean(convertingLabel)}
              onClick={() => fileInputRef.current?.click()}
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
          {onOpenTemplatesLibrary && (
            <button
              type="button"
              onClick={onOpenTemplatesLibrary}
              className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Layers className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Kho mẫu</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved Banner */}
      {savedSuccessMeta && (
        <div className="px-4 py-2.5 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs">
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
        <div className="px-4 py-3 bg-white border-b border-slate-200 space-y-2.5">
          {templateSummary && (
            <div className="text-xs text-slate-700 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{templateSummary}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end text-xs">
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
                <option value="APPENDIX">Phụ lục gia hạn</option>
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

          {/* Editor Toolbar */}
          <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-md border border-slate-300 bg-slate-50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setEditorMode('DOC_FRAME')}
                  className={`h-7 px-2.5 rounded font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                    editorMode === 'DOC_FRAME'
                      ? 'bg-white text-[#005aab] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Khung sửa nội dung ({slots.length} dòng)</span>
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

              <div className="relative w-52">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm dòng, tên biến..."
                  className="w-full h-8 pl-8 pr-2.5 rounded-md border border-slate-300 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:border-[#005aab]"
                />
              </div>

              {editorMode === 'DOC_FRAME' ? (
                <>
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
                      {showSamplePreview ? 'Đang xem thử dữ liệu mẫu' : 'Xem thử dữ liệu mẫu'}
                    </span>
                  </button>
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
              <span>
                Biến AI: <strong className="text-[#005aab]">{selectedRows.length}</strong> · Sửa tay:{' '}
                <strong className="text-amber-700">{manualEditCount}</strong>
              </span>
              {editorMode === 'TAG_TABLE' && (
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
      <div className={`${isModal ? 'flex-1 overflow-y-auto' : 'max-h-[540px] overflow-y-auto'} bg-white`}>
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
        ) : scanError && slots.length === 0 ? (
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
        ) : editorMode === 'DOC_FRAME' ? (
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
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase tracking-wide">
              <tr>
                <th className="py-2.5 pl-4 pr-2 w-10 text-center">Áp dụng</th>
                <th className="py-2.5 px-3">Nội dung gốc &amp; Xem trước sau khi gắn</th>
                <th className="py-2.5 px-3 w-48">Đoạn cần thay</th>
                <th className="py-2.5 px-3 w-72">Biến trộn gắn vào</th>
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
          Bấm trực tiếp vào dòng bất kỳ trong &ldquo;Khung sửa nội dung&rdquo; để chỉnh sửa chữ &amp; chèn biến trước khi lưu.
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
            disabled={scanning || applying || slots.length === 0}
            onClick={handleDownloadPatchedDocx}
            className="h-9 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5 text-[#005aab]" />
            <span>Tải file Word (.docx)</span>
          </button>
          <button
            type="button"
            disabled={scanning || applying || slots.length === 0}
            onClick={() => void handleApplyAndSaveTemplate()}
            className="h-9 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {applying ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>
              Lưu thành Hợp đồng mẫu ({totalChangesCount > 0 ? totalChangesCount : 'Sẵn sàng'})
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
