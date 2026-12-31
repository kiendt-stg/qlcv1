import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  FileSignature,
  FileText,
  FileUp,
  Filter,
  FolderArchive,
  FolderOpen,
  Globe,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Stamp,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { isEnterpriseTaxIdFormat, lookupEnterpriseByTaxId } from '../utils/taxLookup';
import {
  ContractRecord,
  SavedCustomerEntry,
  ToastType,
  UserProfile,
} from '../types';
import {
  DEFAULT_TAX_RATE_PCT,
  buildCustomerDirectory,
  computeRecordMetrics,
  computeRenewalInfo,
  computeTaxRatePctFromAmount,
  formatDateVN,
  formatQtyVN,
  formatVND,
  getDefaultTaxRatePct,
  getTodayISODate,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
  parseVnIntegerInput,
  rememberContractNumberPattern,
  resolveTaxRatePct,
  suggestNextContractNumber,
} from '../utils/formatters';
import type {
  WordExportFormValues,
  WordTemplateKind,
} from '../utils/docxExport';
import {
  ALL_KNOWN_MERGE_TAGS,
  CA_HANDOVER_VARIABLE_DEFS,
  CustomWordTemplateMeta,
  LIQUIDATION_VARIABLE_DEFS,
  MAX_WORD_TEMPLATE_BYTES,
  STANDARD_FORM_COVERED_TAGS,
  WORD_MERGE_TAG_GROUPS,
  deleteWordTemplate,
  findMatchingCustomTemplate,
  getWordTemplateBinary,
  listWordTemplates,
  saveWordTemplate,
  setWordTemplateAsDefault,
} from '../utils/wordTemplateStore';
import {
  GeneratedContractMeta,
  buildGeneratedDocxFileName,
  formatGeneratedContractName,
  saveGeneratedContract,
} from '../utils/generatedContractStore';
import {
  QuoteTemplateMeta,
  collectSuggestedPackages,
} from '../utils/quoteStore';
import { safeStorage } from '../services/storage';
import {
  ensureDriveAccessToken,
  getDriveAutoSaveEnabled,
  hasDriveSyncConfigured,
  isDriveConnected,
  resolveContractDriveDestination,
  uploadBlobToVnptDrive,
} from '../services/googleDrive';
import {
  CCCD_ISSUE_PLACE_SUGGESTIONS,
  DateTextWithPicker,
} from './DateTextWithPicker';
import {
  AiTemplateAutoTagModal,
  AutoTagTemplateSource,
} from './AiTemplateAutoTagModal';
import {
  convertFilesToTemplateSource,
  isDocxTemplateFile,
  isZipDocxBinary,
} from '../utils/aiWorkspaceTools';
import { buildWordMergeData } from '../utils/wordMergeData';
import {
  PdfOverlayExtractedDoc,
  exportDocxFromPdfOverlay,
  extractPdfOverlayDocument,
  isPdfBinary,
} from '../utils/pdfOverlayTemplate';
import { PdfOverlayCanvas } from './PdfOverlayCanvas';
import { sendDocxBlobToScanSign } from '../utils/scanSignBridge';
import {
  computeRemainingOriginalPageIndices,
  removePagesFromDocxBlob,
} from '../utils/docxPageRemover';
import {
  ContractPageActionMenu,
  ContractPageContextMenuState,
} from './ContractPageActionMenu';

const TEMPLATE_LABELS: Record<
  WordTemplateKind,
  { title: string; shortTitle: string; subtitle: string }
> = {
  CONTRACT: {
    title: 'Hợp đồng cung cấp dịch vụ',
    shortTitle: 'Hợp đồng',
    subtitle: 'Đầy đủ điều khoản Bên A/B, bảng giá đã VAT và khối ký tên chuẩn',
  },
  HANDOVER: {
    title: 'Biên bản bàn giao & nghiệm thu',
    shortTitle: 'BB Bàn giao',
    subtitle: 'Xác nhận cài đặt gói dịch vụ, thiết bị USB Token & giá trị nghiệm thu',
  },
  LIQUIDATION: {
    title: 'Biên bản thanh lý hợp đồng',
    shortTitle: 'BB Thanh lý',
    subtitle: 'Đối soát giá trị đã thực hiện, số tiền đã thanh toán & chấm dứt nghĩa vụ HĐ',
  },
  APPENDIX: {
    title: 'Phụ lục gia hạn / bổ sung',
    shortTitle: 'Phụ lục gia hạn',
    subtitle: 'Gia hạn chu kỳ mới & tham chiếu mã thuê bao, hóa đơn cũ',
  },
  DRAFT_INVOICE: {
    title: 'Hóa đơn GTGT nháp',
    shortTitle: 'Hóa đơn nháp',
    subtitle: 'Mẫu hóa đơn nháp đối chiếu thông tin với khách hàng',
  },
};

function formatBytesReadable(bytes: number): string {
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

const CORE_MISSING_FIELD_TAGS: Record<string, string[]> = {
  documentNumber: ['so_hop_dong', 'so_van_ban', 'so_hd'],
  documentDateISO: ['ngay_lap', 'ngay_hd', 'ngay', 'thang', 'nam', 'ngay_thang_nam'],
  locationName: ['dia_danh'],
  customerName: ['ten_khach_hang', 'ten_khach_hang_hoa', 'khach_hang'],
  taxId: ['mst', 'ma_so_thue', 'mst_cccd', 'cccd'],
  customerAddress: ['dia_chi', 'dia_chi_kh'],
  representativeName: ['nguoi_dai_dien', 'dai_dien_a'],
  representativeTitle: ['chuc_vu', 'chuc_vu_a'],
  representativeIdCard: ['cccd_dai_dien', 'so_cccd_dai_dien', 'cccd'],
  representativeIdDate: ['ngay_cap_cccd', 'ngay_cap'],
  representativeIdPlace: ['noi_cap_cccd', 'noi_cap'],
  customerPhone: ['sdt_kh', 'dien_thoai_kh', 'sdt_a'],
  customerEmail: ['email_kh', 'email_a'],
};

const ESSENTIAL_CORE_KEYS = new Set([
  'documentNumber',
  'customerName',
  'taxId',
  'customerAddress',
  'representativeName',
]);

const EXTRA_MISSING_FIELD_TAGS: Record<string, string[]> = {
  businessLicenseNo: ['so_dkdn'],
  authorizationDoc: ['giay_uy_quyen'],
  customerWebsite: ['website_kh'],
  customerBankAccount: ['stk_kh'],
  customerBankName: ['ngan_hang_kh'],
};

interface WordExportModalProps {
  open: boolean;
  record: ContractRecord | null;
  allRecords: ContractRecord[];
  generatedContracts?: GeneratedContractMeta[];
  savedCustomers?: SavedCustomerEntry[];
  availableServices?: string[];
  quotes?: QuoteTemplateMeta[];
  targetUsername: string;
  targetProfile: UserProfile;
  isLocked?: boolean;
  onSaveCustomerLegalInfo?: (
    recordId: string,
    legal: {
      customerName?: string;
      taxId?: string;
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
      contractNumber?: string;
      customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
      registrationType?: 'NEW' | 'RENEW';
      handoverContactName?: string;
      handoverContactTitle?: string;
      handoverContactPhone?: string;
      handoverContactEmail?: string;
      handoverContactIdCard?: string;
      handoverContactIdDate?: string;
      serviceQty?: number;
      taxRatePct?: number;
      serviceTaxOverride?: number;
    }
  ) => Promise<void>;
  onContractGenerated?: (saved: GeneratedContractMeta) => void;
  onConvertDraftToRecord?: (draftRecord: ContractRecord) => void;
  onTemplateLibraryChanged?: () => void;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const WordExportModal: React.FC<WordExportModalProps> = ({
  open,
  record,
  allRecords,
  generatedContracts = [],
  savedCustomers = [],
  availableServices = [],
  quotes = [],
  targetUsername,
  targetProfile,
  isLocked = false,
  onSaveCustomerLegalInfo,
  onContractGenerated,
  onConvertDraftToRecord,
  onTemplateLibraryChanged,
  onClose,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'export' | 'templates'>('export');
  const [templateKind, setTemplateKind] = useState<WordTemplateKind>('CONTRACT');
  const [documentNumber, setDocumentNumber] = useState('');
  const [documentDateISO, setDocumentDateISO] = useState(getTodayISODate());
  const [locationName, setLocationName] = useState('Cần Thơ');
  const [customerName, setCustomerName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [representativeName, setRepresentativeName] = useState('');
  const [representativeTitle, setRepresentativeTitle] = useState('');
  const [representativeIdCard, setRepresentativeIdCard] = useState('');
  const [representativeIdDate, setRepresentativeIdDate] = useState('');
  const [representativeIdPlace, setRepresentativeIdPlace] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerWebsite, setCustomerWebsite] = useState('');
  const [customerBankAccount, setCustomerBankAccount] = useState('');
  const [customerBankName, setCustomerBankName] = useState('');
  const [businessLicenseNo, setBusinessLicenseNo] = useState('');
  const [authorizationDoc, setAuthorizationDoc] = useState('');
  const [customerCategory, setCustomerCategory] = useState<'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL'>('INDIVIDUAL_IN_ORG');
  const [registrationType, setRegistrationType] = useState<'NEW' | 'RENEW'>('NEW');
  const [handoverContactName, setHandoverContactName] = useState('');
  const [handoverContactTitle, setHandoverContactTitle] = useState('');
  const [handoverContactPhone, setHandoverContactPhone] = useState('');
  const [handoverContactEmail, setHandoverContactEmail] = useState('');
  const [handoverContactIdCard, setHandoverContactIdCard] = useState('');
  const [handoverContactIdDate, setHandoverContactIdDate] = useState('');
  const [showExtraContractFields, setShowExtraContractFields] = useState(false);
  const [showMissingOnly, setShowMissingOnly] = useState(false);
  const [pinnedMissingKeys, setPinnedMissingKeys] = useState<string[]>([]);
  const [showDraftPricing, setShowDraftPricing] = useState(false);
  const [serviceQty, setServiceQty] = useState('1');
  const [taxRatePct, setTaxRatePct] = useState(() => String(getDefaultTaxRatePct()));
  const [serviceTaxOverride, setServiceTaxOverride] = useState('');
  const [draftServices, setDraftServices] = useState<string[]>(['VNPT-CA']);
  const [draftPackageName, setDraftPackageName] = useState('');
  const [draftCycleMonths, setDraftCycleMonths] = useState('12');
  const [draftFeePreTax, setDraftFeePreTax] = useState('0');
  const [draftEquipmentFee, setDraftEquipmentFee] = useState('0');
  const [draftEquipmentQty, setDraftEquipmentQty] = useState('0');
  const [draftPkgFilter, setDraftPkgFilter] = useState('');
  const [showAllDraftPackages, setShowAllDraftPackages] = useState(false);
  const [pkgPickCounts, setPkgPickCounts] = useState<Record<string, number>>(() => {
    try {
      const raw = safeStorage.getItem(
        `vnpt_pkg_pick_freq_v1_${(targetUsername || 'default').trim().toLowerCase()}`
      );
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const [handoverNote, setHandoverNote] = useState(
    'Hệ thống đã kích hoạt đầy đủ, khách hàng kiểm tra truy cập và ký biên bản nghiệm thu.'
  );
  const [exporting, setExporting] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [sendingScanSign, setSendingScanSign] = useState(false);
  const [savingLegal, setSavingLegal] = useState(false);
  const [taxLookingUp, setTaxLookingUp] = useState(false);

  // Custom per-service Word templates (IndexedDB)
  const [customTemplates, setCustomTemplates] = useState<CustomWordTemplateMeta[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [selectedCustomTemplateId, setSelectedCustomTemplateId] = useState<string>('BUILTIN');
  const [uploadServiceName, setUploadServiceName] = useState<string>('ALL');
  const [uploadDocKind, setUploadDocKind] = useState<WordTemplateKind>('CONTRACT');
  const [uploadTemplateName, setUploadTemplateName] = useState('');
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [downloadingStarter, setDownloadingStarter] = useState(false);
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [editingWordTplSource, setEditingWordTplSource] = useState<AutoTagTemplateSource | null>(null);
  const [rightPreviewMode, setRightPreviewMode] = useState<'word' | 'summary'>('word');
  const [wordPreviewLoading, setWordPreviewLoading] = useState(false);
  const [wordPreviewError, setWordPreviewError] = useState('');
  const [wordPreviewPageCount, setWordPreviewPageCount] = useState(0);
  const [originalPreviewPageCount, setOriginalPreviewPageCount] = useState(0);
  const [excludedPageIndices, setExcludedPageIndices] = useState<number[]>([]);
  const [pageContextMenu, setPageContextMenu] =
    useState<ContractPageContextMenuState | null>(null);
  const [wordPreviewAutoZoom, setWordPreviewAutoZoom] = useState(0.56);
  const [activePdfOverlayDoc, setActivePdfOverlayDoc] = useState<{
    templateId: string;
    extracted: PdfOverlayExtractedDoc;
  } | null>(null);
  const [isModalFullscreen, setIsModalFullscreen] = useState(false);
  const [openingCurrentWordEditor, setOpeningCurrentWordEditor] = useState(false);
  const [customMergeVars, setCustomMergeVars] = useState<Record<string, string>>({});
  const [newVarKey, setNewVarKey] = useState('');
  const [newVarValue, setNewVarValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadModeRef = useRef<'DIRECT' | 'AI_EDIT'>('DIRECT');
  const wordPreviewScrollRef = useRef<HTMLDivElement | null>(null);
  const wordPreviewHostRef = useRef<HTMLDivElement | null>(null);
  const manualDocNumberRef = useRef(false);

  const fallbackDir = useMemo(
    () => buildCustomerDirectory(allRecords, savedCustomers),
    [allRecords, savedCustomers]
  );

  const isPreSignDraft = Boolean(record?.id?.startsWith('draft_customer_'));

  const services = useMemo(() => {
    if (!record) return [];
    if (isPreSignDraft) {
      return draftServices.length > 0 ? draftServices : ['VNPT-CA'];
    }
    return parseRecordServices(record);
  }, [record, isPreSignDraft, draftServices]);

  const effectiveRecord = useMemo<ContractRecord | null>(() => {
    if (!record) return null;
    const resolvedTaxPct = resolveTaxRatePct(
      taxRatePct,
      getDefaultTaxRatePct(record?.contractDate || record?.invoiceDate || getTodayISODate())
    );
    const parsedQty = parseVnIntegerInput(serviceQty, 1, 1);
    const parsedTaxOvr =
      serviceTaxOverride.trim() !== ''
        ? parseVnIntegerInput(serviceTaxOverride, -1, 0)
        : undefined;
    const hasValidTaxOvr = parsedTaxOvr !== undefined && parsedTaxOvr >= 0;
    if (!isPreSignDraft) {
      return {
        ...record,
        serviceQty: parsedQty,
        taxRatePct: resolvedTaxPct,
        ...(hasValidTaxOvr ? { serviceTaxOverride: parsedTaxOvr } : { serviceTaxOverride: undefined }),
      };
    }
    const cleanSvcs = draftServices.length > 0 ? draftServices : [record.service || 'VNPT-CA'];
    return {
      ...record,
      service: cleanSvcs.join(', '),
      services: cleanSvcs,
      packageName: draftPackageName.trim(),
      cycleMonths: Math.max(0, Math.round(Number(draftCycleMonths) || 0)),
      serviceQty: parsedQty,
      feePreTax: Math.max(0, Number(draftFeePreTax) || 0),
      taxRatePct: resolvedTaxPct,
      ...(hasValidTaxOvr ? { serviceTaxOverride: parsedTaxOvr } : { serviceTaxOverride: undefined }),
      equipmentFee: Math.max(0, Number(draftEquipmentFee) || 0),
      equipmentQty: Math.max(0, Math.round(Number(draftEquipmentQty) || 0)),
      customerName: customerName.trim() || record.customerName,
      taxId: taxId.trim() || record.taxId,
    };
  }, [
    record,
    isPreSignDraft,
    draftServices,
    draftPackageName,
    draftCycleMonths,
    serviceQty,
    taxRatePct,
    serviceTaxOverride,
    draftFeePreTax,
    draftEquipmentFee,
    draftEquipmentQty,
    customerName,
    taxId,
  ]);

  const selectableServiceNames = useMemo(() => {
    const merged = new Set<string>();
    availableServices.forEach((s) => {
      const clean = s.trim();
      if (clean) merged.add(clean);
    });
    services.forEach((s) => {
      const clean = s.trim();
      if (clean) merged.add(clean);
    });
    return Array.from(merged);
  }, [availableServices, services]);

  const reloadTemplates = async (
    currentServices: string[],
    kind: WordTemplateKind,
    preferredTemplateId?: string
  ) => {
    setLoadingTemplates(true);
    try {
      const list = await listWordTemplates(targetUsername);
      setCustomTemplates(list);
      if (preferredTemplateId && list.some((t) => t.id === preferredTemplateId)) {
        setSelectedCustomTemplateId(preferredTemplateId);
      } else {
        const matched = findMatchingCustomTemplate(
          list,
          currentServices,
          kind,
          record?.preferredTemplateId
        );
        setSelectedCustomTemplateId(matched ? matched.id : 'BUILTIN');
      }
    } catch {
      setCustomTemplates([]);
      setSelectedCustomTemplateId('BUILTIN');
    } finally {
      setLoadingTemplates(false);
    }
  };

  useEffect(() => {
    if (!open || !record) return;
    const cleanTax = (record.taxId || '').trim().toLowerCase();
    const matchedCust = cleanTax
      ? fallbackDir.find((c) => c.taxId && c.taxId.toLowerCase() === cleanTax)
      : fallbackDir.find(
          (c) =>
            c.customerName &&
            record.customerName &&
            c.customerName.trim().toLowerCase() === record.customerName.trim().toLowerCase()
        );

    const today = record.contractDate || getTodayISODate();
    const year = today.slice(0, 4) || '2026';
    const refSuffix = (record.subscriberCode || record.paymentCode || '01').replace(/\s+/g, '');
    const recordServices = parseRecordServices(record);
    const initialDraftSvcs =
      recordServices.length > 0
        ? recordServices
        : availableServices.length > 0
          ? [availableServices[0]]
          : ['VNPT-CA'];

    const existingDocNum = record.contractNumber?.trim() || '';
    const suggestedDocNum = suggestNextContractNumber(
      initialDraftSvcs,
      today,
      allRecords,
      generatedContracts
    );

    setActiveTab('export');
    setTemplateKind('CONTRACT');
    setUploadDocKind('CONTRACT');
    setUploadServiceName(initialDraftSvcs[0] || 'ALL');
    setUploadTemplateName('');
    setUploadError('');
    setConfirmDeleteId(null);
    setCustomMergeVars({});
    setNewVarKey('');
    setNewVarValue('');
    manualDocNumberRef.current = Boolean(existingDocNum);
    setDocumentNumber(existingDocNum || suggestedDocNum || `${refSuffix}/${year}/VNPT-KD`);
    setDocumentDateISO(today);
    setCustomerName(record.customerName || '');
    setTaxId(record.taxId || '');
    setCustomerAddress(record.customerAddress || matchedCust?.customerAddress || '');
    setRepresentativeName(record.representativeName || matchedCust?.representativeName || '');
    setRepresentativeTitle(record.representativeTitle || matchedCust?.representativeTitle || '');
    setRepresentativeIdCard(record.representativeIdCard || matchedCust?.representativeIdCard || '');
    setRepresentativeIdDate(record.representativeIdDate || matchedCust?.representativeIdDate || '');
    setRepresentativeIdPlace(
      record.representativeIdPlace || matchedCust?.representativeIdPlace || ''
    );
    setCustomerPhone(record.customerPhone || matchedCust?.customerPhone || '');
    setCustomerEmail(record.customerEmail || matchedCust?.customerEmail || '');
    setCustomerWebsite(record.customerWebsite || matchedCust?.customerWebsite || '');
    setCustomerBankAccount(record.customerBankAccount || matchedCust?.customerBankAccount || '');
    setCustomerBankName(record.customerBankName || matchedCust?.customerBankName || '');
    setBusinessLicenseNo(record.businessLicenseNo || matchedCust?.businessLicenseNo || '');
    setAuthorizationDoc(record.authorizationDoc || matchedCust?.authorizationDoc || '');
    setCustomerCategory(record.customerCategory || matchedCust?.customerCategory || 'INDIVIDUAL_IN_ORG');
    setRegistrationType(record.registrationType || 'NEW');
    setHandoverContactName(record.handoverContactName || matchedCust?.handoverContactName || '');
    setHandoverContactTitle(record.handoverContactTitle || matchedCust?.handoverContactTitle || '');
    setHandoverContactPhone(record.handoverContactPhone || matchedCust?.handoverContactPhone || '');
    setHandoverContactEmail(record.handoverContactEmail || matchedCust?.handoverContactEmail || '');
    setHandoverContactIdCard(
      record.handoverContactIdCard || matchedCust?.handoverContactIdCard || ''
    );
    setHandoverContactIdDate(
      record.handoverContactIdDate || matchedCust?.handoverContactIdDate || ''
    );
    setShowExtraContractFields(false);
    setShowMissingOnly(false);
    setPinnedMissingKeys([]);
    setShowDraftPricing(
      Boolean(
        (record.packageName && record.packageName.trim()) ||
          Number(record.feePreTax) > 0 ||
          Number(record.equipmentFee) > 0
      )
    );
    setServiceQty(formatQtyVN(parseVnIntegerInput(record.serviceQty, 1, 1)));
    setTaxRatePct(
      String(
        resolveTaxRatePct(
          record.taxRatePct,
          getDefaultTaxRatePct(record.contractDate || record.invoiceDate || '2026-12-31')
        )
      )
    );
    setServiceTaxOverride(
      record.serviceTaxOverride !== undefined &&
        record.serviceTaxOverride !== null &&
        Number.isFinite(Number(record.serviceTaxOverride))
        ? formatQtyVN(Math.max(0, Math.round(Number(record.serviceTaxOverride))))
        : ''
    );
    setDraftServices(initialDraftSvcs);
    setDraftPackageName(record.packageName || '');
    setDraftCycleMonths(String(Number(record.cycleMonths) >= 0 ? Number(record.cycleMonths) : 12));
    setDraftFeePreTax(String(Number(record.feePreTax) || 0));
    setDraftEquipmentFee(String(Number(record.equipmentFee) || 0));
    setDraftEquipmentQty(String(Number(record.equipmentQty) || 0));
    setDraftPkgFilter('');
    setShowAllDraftPackages(false);

    void reloadTemplates(
      initialDraftSvcs,
      'CONTRACT',
      record.preferredTemplateId
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, fallbackDir, targetUsername]);

  // Re-suggest contract number if user has not manually typed one and services/date change
  useEffect(() => {
    if (!open || !record || manualDocNumberRef.current) return;
    const suggested = suggestNextContractNumber(
      services,
      documentDateISO,
      allRecords,
      generatedContracts
    );
    if (suggested) {
      setDocumentNumber(suggested);
    }
  }, [open, record, services, documentDateISO, allRecords, generatedContracts]);

  // Re-evaluate best matching custom template whenever templateKind or services change
  useEffect(() => {
    if (!open || !record) return;
    const matched = findMatchingCustomTemplate(
      customTemplates,
      services,
      templateKind,
      record.preferredTemplateId
    );
    setSelectedCustomTemplateId(matched ? matched.id : 'BUILTIN');
  }, [templateKind, draftServices, open, record, customTemplates, services]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingWordTplSource) {
          setEditingWordTplSource(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose, editingWordTplSource]);

  const metrics = useMemo(
    () => (effectiveRecord ? computeRecordMetrics(effectiveRecord, 'ALL') : null),
    [effectiveRecord]
  );
  const renewalInfo = useMemo(
    () => (effectiveRecord ? computeRenewalInfo(effectiveRecord) : null),
    [effectiveRecord]
  );

  const templatesForActiveKind = useMemo(() => {
    const normalizedRecordServices = services.map((s) => s.trim().toLowerCase());
    return customTemplates
      .filter((t) => t.docKind === templateKind)
      .sort((a, b) => {
        const aExact =
          a.serviceName !== 'ALL' &&
          normalizedRecordServices.includes(a.serviceName.trim().toLowerCase());
        const bExact =
          b.serviceName !== 'ALL' &&
          normalizedRecordServices.includes(b.serviceName.trim().toLowerCase());
        if (aExact && !bExact) return -1;
        if (!aExact && bExact) return 1;
        return b.updatedAt.localeCompare(a.updatedAt);
      });
  }, [customTemplates, templateKind, services]);

  const selectedCustomTemplate = useMemo(
    () =>
      selectedCustomTemplateId !== 'BUILTIN'
        ? customTemplates.find((t) => t.id === selectedCustomTemplateId) || null
        : null,
    [customTemplates, selectedCustomTemplateId]
  );

  const isSelectedPdfOverlay = Boolean(
    selectedCustomTemplate &&
      (selectedCustomTemplate.templateFormat === 'PDF_OVERLAY' ||
        /\.pdf$/i.test(selectedCustomTemplate.fileName || ''))
  );

  const dynamicVariableFields = useMemo(() => {
    const keys = new Map<string, { label: string; placeholder: string; fromTemplate?: boolean; fromExternal?: boolean }>();
    const knownExtraLabelMap = new Map(
      [...CA_HANDOVER_VARIABLE_DEFS, ...LIQUIDATION_VARIABLE_DEFS].map((d) => [d.key, d])
    );

    // 1. All extra / CA / Liquidation tags detected inside the selected .docx template
    if (selectedCustomTemplate) {
      for (const rawTag of selectedCustomTemplate.detectedTags) {
        const clean = rawTag.trim();
        if (
          !clean ||
          clean.startsWith('#') ||
          clean.startsWith('/') ||
          clean.startsWith('tick_') ||
          STANDARD_FORM_COVERED_TAGS.has(clean)
        ) {
          continue;
        }
        const def = knownExtraLabelMap.get(clean);
        keys.set(clean, {
          label: def?.label || `Biến trong mẫu: {${clean}}`,
          placeholder: def?.placeholder || `Nhập giá trị cho {${clean}}`,
          fromTemplate: true,
        });
      }
    }

    // 2. Any values added manually by user
    for (const [k, v] of Object.entries(customMergeVars)) {
      const clean = k.trim();
      if (!clean) continue;
      if (STANDARD_FORM_COVERED_TAGS.has(clean) && !knownExtraLabelMap.has(clean) && !v) continue;
      const existing = keys.get(clean);
      const def = knownExtraLabelMap.get(clean);
      keys.set(clean, {
        label: existing?.label || def?.label || `Biến tùy chỉnh: {${clean}}`,
        placeholder: existing?.placeholder || def?.placeholder || `Giá trị cho {${clean}}`,
        fromTemplate: existing?.fromTemplate,
      });
    }

    // 3. Expose core HANDOVER or LIQUIDATION fields when active
    if (templateKind === 'HANDOVER' && keys.size === 0) {
      for (const def of CA_HANDOVER_VARIABLE_DEFS.slice(0, 6)) {
        keys.set(def.key, {
          label: def.label,
          placeholder: def.placeholder,
        });
      }
    } else if (templateKind === 'LIQUIDATION' && keys.size === 0) {
      for (const def of LIQUIDATION_VARIABLE_DEFS) {
        keys.set(def.key, {
          label: def.label,
          placeholder: def.placeholder,
        });
      }
    }

    return Array.from(keys.entries()).map(([key, meta]) => ({
      key,
      ...meta,
    }));
  }, [selectedCustomTemplate, customMergeVars, templateKind]);

  // Template-aware missing fields calculation for "Chỉ hiện các ô còn thiếu" quick-fill mode
  const missingFieldsInfo = useMemo(() => {
    const templateTagSet = new Set(
      (selectedCustomTemplate?.detectedTags || []).map((t) => t.trim()).filter(Boolean)
    );
    const hasDetectedTags = templateTagSet.size > 0;

    const valuesByKey: Record<string, string> = {
      documentNumber,
      documentDateISO,
      locationName,
      customerName,
      taxId,
      customerAddress,
      representativeName,
      representativeTitle,
      representativeIdCard,
      representativeIdDate,
      representativeIdPlace,
      customerPhone,
      customerEmail,
      businessLicenseNo,
      authorizationDoc,
      customerWebsite,
      customerBankAccount,
      customerBankName,
      handoverNote,
    };

    const relevantKeys: string[] = [];
    const missingKeys = new Set<string>();

    for (const [key, tags] of Object.entries(CORE_MISSING_FIELD_TAGS)) {
      const relevant =
        !hasDetectedTags ||
        ESSENTIAL_CORE_KEYS.has(key) ||
        tags.some((t) => templateTagSet.has(t));
      if (!relevant) continue;
      relevantKeys.push(key);
      if (!(valuesByKey[key] || '').trim()) {
        missingKeys.add(key);
      }
    }

    for (const [key, tags] of Object.entries(EXTRA_MISSING_FIELD_TAGS)) {
      const usedInTemplate = hasDetectedTags && tags.some((t) => templateTagSet.has(t));
      if (!usedInTemplate) continue;
      relevantKeys.push(key);
      if (!(valuesByKey[key] || '').trim()) {
        missingKeys.add(key);
      }
    }

    if (templateKind === 'HANDOVER') {
      relevantKeys.push('handoverNote');
      if (!handoverNote.trim()) {
        missingKeys.add('handoverNote');
      }
    }

    for (const field of dynamicVariableFields) {
      const dynKey = `dyn:${field.key}`;
      relevantKeys.push(dynKey);
      if (!(customMergeVars[field.key] || '').trim()) {
        missingKeys.add(dynKey);
      }
    }

    const totalRelevant = relevantKeys.length;
    const missingCount = missingKeys.size;
    const filledCount = Math.max(0, totalRelevant - missingCount);

    return {
      missingKeys,
      totalRelevant,
      missingCount,
      filledCount,
      hasDetectedTags,
    };
  }, [
    selectedCustomTemplate,
    documentNumber,
    documentDateISO,
    locationName,
    customerName,
    taxId,
    customerAddress,
    representativeName,
    representativeTitle,
    representativeIdCard,
    representativeIdDate,
    representativeIdPlace,
    customerPhone,
    customerEmail,
    businessLicenseNo,
    authorizationDoc,
    customerWebsite,
    customerBankAccount,
    customerBankName,
    handoverNote,
    templateKind,
    dynamicVariableFields,
    customMergeVars,
  ]);

  // Keep pinned snapshot synced when switching template while missing-only mode is active
  useEffect(() => {
    if (!showMissingOnly) return;
    setPinnedMissingKeys(Array.from(missingFieldsInfo.missingKeys));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCustomTemplateId, templateKind]);

  const pinnedMissingSet = useMemo(() => new Set(pinnedMissingKeys), [pinnedMissingKeys]);

  const shouldShowField = (key: string): boolean => {
    if (!showMissingOnly) return true;
    return missingFieldsInfo.missingKeys.has(key) || pinnedMissingSet.has(key);
  };

  const isFieldJustFilled = (key: string): boolean => {
    if (!showMissingOnly) return false;
    return pinnedMissingSet.has(key) && !missingFieldsInfo.missingKeys.has(key);
  };

  const completedInSessionCount = useMemo(() => {
    if (!showMissingOnly || pinnedMissingKeys.length === 0) return 0;
    return pinnedMissingKeys.filter((k) => !missingFieldsInfo.missingKeys.has(k)).length;
  }, [showMissingOnly, pinnedMissingKeys, missingFieldsInfo.missingKeys]);

  const handleToggleMissingOnly = (next: boolean) => {
    setShowMissingOnly(next);
    if (next) {
      setPinnedMissingKeys(Array.from(missingFieldsInfo.missingKeys));
    } else {
      setPinnedMissingKeys([]);
    }
  };

  const handleRefreshMissingList = () => {
    setPinnedMissingKeys(Array.from(missingFieldsInfo.missingKeys));
  };

  const filteredTagGroups = useMemo(() => {
    const q = tagFilter.trim().toLowerCase();
    if (!q) return WORD_MERGE_TAG_GROUPS;
    return WORD_MERGE_TAG_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          item.tag.toLowerCase().includes(q) ||
          item.label.toLowerCase().includes(q) ||
          item.example.toLowerCase().includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [tagFilter]);

  const draftPackageFrequencyMap = useMemo(() => {
    const map = new Map<string, number>();
    const normSelectedSvcs = services.map((s) => s.trim().toLowerCase()).filter(Boolean);

    allRecords.forEach((rec) => {
      const pkgKey = (rec.packageName || '').trim().toLowerCase();
      if (!pkgKey) return;
      const recSvcs = parseRecordServices(rec).map((s) => s.trim().toLowerCase());
      const matchesSvc =
        normSelectedSvcs.length === 0 ||
        recSvcs.some((s) => normSelectedSvcs.includes(s));
      map.set(pkgKey, (map.get(pkgKey) || 0) + (matchesSvc ? 2 : 1));
    });

    Object.entries(pkgPickCounts).forEach(([k, count]) => {
      const key = k.trim().toLowerCase();
      if (!key || !Number.isFinite(count) || count <= 0) return;
      map.set(key, (map.get(key) || 0) + count);
    });

    return map;
  }, [allRecords, pkgPickCounts, services]);

  const totalDraftQuotePackages = useMemo(() => {
    const matched = collectSuggestedPackages(quotes, services, '').length;
    return matched > 0 ? matched : collectSuggestedPackages(quotes, [], '').length;
  }, [quotes, services]);

  const draftQuickPackages = useMemo(() => {
    const hasServiceMatch = collectSuggestedPackages(quotes, services, '').length > 0;
    const raw = hasServiceMatch
      ? collectSuggestedPackages(quotes, services, draftPkgFilter)
      : collectSuggestedPackages(quotes, [], draftPkgFilter);
    return raw
      .map((item, idx) => ({
        ...item,
        baseOrder: idx,
        usageScore:
          draftPackageFrequencyMap.get((item.pkg.packageName || '').trim().toLowerCase()) || 0,
      }))
      .sort((a, b) => {
        if (b.usageScore !== a.usageScore) return b.usageScore - a.usageScore;
        return a.baseOrder - b.baseOrder;
      });
  }, [quotes, services, draftPkgFilter, draftPackageFrequencyMap]);

  const previewRenderSignature = useMemo(
    () =>
      JSON.stringify({
        open,
        activeTab,
        rightPreviewMode,
        templateKind,
        selectedCustomTemplateId,
        documentNumber,
        documentDateISO,
        locationName,
        customerName,
        taxId,
        customerAddress,
        representativeName,
        representativeTitle,
        representativeIdCard,
        representativeIdDate,
        representativeIdPlace,
        customerPhone,
        customerEmail,
        customerWebsite,
        customerBankAccount,
        customerBankName,
        businessLicenseNo,
        authorizationDoc,
        customerCategory,
        registrationType,
        handoverContactName,
        handoverContactTitle,
        handoverContactPhone,
        handoverContactEmail,
        handoverContactIdCard,
        handoverContactIdDate,
        serviceQty,
        taxRatePct,
        serviceTaxOverride,
        handoverNote,
        customMergeVars,
        recordId: effectiveRecord?.id,
        services,
        packageName: effectiveRecord?.packageName,
        cycleMonths: effectiveRecord?.cycleMonths,
        feePreTax: effectiveRecord?.feePreTax,
        taxRateEffective: effectiveRecord?.taxRatePct,
        taxOvrEffective: effectiveRecord?.serviceTaxOverride,
        equipmentFee: effectiveRecord?.equipmentFee,
        equipmentQty: effectiveRecord?.equipmentQty,
      }),
    [
      open,
      activeTab,
      rightPreviewMode,
      templateKind,
      selectedCustomTemplateId,
      documentNumber,
      documentDateISO,
      locationName,
      customerName,
      taxId,
      customerAddress,
      representativeName,
      representativeTitle,
      representativeIdCard,
      representativeIdDate,
      representativeIdPlace,
      customerPhone,
      customerEmail,
      customerWebsite,
      customerBankAccount,
      customerBankName,
      businessLicenseNo,
      authorizationDoc,
      customerCategory,
      registrationType,
      handoverContactName,
      handoverContactTitle,
      handoverContactPhone,
      handoverContactEmail,
      handoverContactIdCard,
      handoverContactIdDate,
      serviceQty,
      taxRatePct,
      serviceTaxOverride,
      handoverNote,
      customMergeVars,
      effectiveRecord,
      services,
    ]
  );

  useEffect(() => {
    if (!open || activeTab !== 'export' || rightPreviewMode !== 'word' || !effectiveRecord) {
      return;
    }
    let cancelled = false;

    if (isSelectedPdfOverlay && selectedCustomTemplate) {
      if (activePdfOverlayDoc?.templateId === selectedCustomTemplate.id) {
        setWordPreviewError('');
        setWordPreviewLoading(false);
        const totalPdf = activePdfOverlayDoc.extracted.pages.length || 1;
        const visiblePdfCount = activePdfOverlayDoc.extracted.pages.filter(
          (p) => !excludedPageIndices.includes(p.pageIndex)
        ).length;
        setOriginalPreviewPageCount(totalPdf);
        setWordPreviewPageCount(Math.max(1, visiblePdfCount));
        return;
      }

      const loadPdfPreview = async () => {
        setWordPreviewLoading(true);
        setWordPreviewError('');
        try {
          const stored = await getWordTemplateBinary(selectedCustomTemplate.id, targetUsername);
          if (!stored) throw new Error('Không tìm thấy dữ liệu file PDF mẫu.');
          if (cancelled) return;
          const extracted = await extractPdfOverlayDocument(stored.binary.slice(0));
          if (cancelled) return;
          setActivePdfOverlayDoc({
            templateId: selectedCustomTemplate.id,
            extracted,
          });
          setOriginalPreviewPageCount(extracted.pages.length || 1);
          setWordPreviewPageCount(
            Math.max(
              1,
              extracted.pages.filter((p) => !excludedPageIndices.includes(p.pageIndex)).length
            )
          );
        } catch (err: unknown) {
          if (!cancelled) {
            setWordPreviewError(
              err instanceof Error ? err.message : 'Không thể hiển thị file PDF mẫu.'
            );
          }
        } finally {
          if (!cancelled) setWordPreviewLoading(false);
        }
      };

      void loadPdfPreview();
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setTimeout(async () => {
      const hostEl = wordPreviewHostRef.current;
      if (!hostEl) return;
      setWordPreviewLoading(true);
      setWordPreviewError('');
      try {
        const parsedQty = parseVnIntegerInput(serviceQty, 1, 1);
        const liveFormValues: WordExportFormValues = {
          templateKind,
          documentNumber: documentNumber.trim() || '01/2026/VNPT',
          documentDateISO,
          locationName: locationName.trim(),
          customerName: customerName.trim(),
          taxId: taxId.trim(),
          customerAddress: customerAddress.trim(),
          representativeName: representativeName.trim(),
          representativeTitle: representativeTitle.trim(),
          representativeIdCard: representativeIdCard.trim(),
          representativeIdDate: representativeIdDate.trim(),
          representativeIdPlace: representativeIdPlace.trim(),
          customerPhone: customerPhone.trim(),
          customerEmail: customerEmail.trim(),
          customerWebsite: customerWebsite.trim(),
          customerBankAccount: customerBankAccount.trim(),
          customerBankName: customerBankName.trim(),
          businessLicenseNo: businessLicenseNo.trim(),
          authorizationDoc: authorizationDoc.trim(),
          customerCategory,
          registrationType,
          handoverContactName: handoverContactName.trim(),
          handoverContactTitle: handoverContactTitle.trim(),
          handoverContactPhone: handoverContactPhone.trim(),
          handoverContactEmail: handoverContactEmail.trim(),
          handoverContactIdCard: handoverContactIdCard.trim(),
          handoverContactIdDate: handoverContactIdDate.trim(),
          serviceQty: parsedQty,
          handoverNote: handoverNote.trim(),
          customMergeVars,
        };

        let previewBlob: Blob;
        if (selectedCustomTemplate) {
          const stored = await getWordTemplateBinary(selectedCustomTemplate.id, targetUsername);
          if (stored) {
            const { mergeCustomDocxTemplate } = await import('../utils/customDocxMerge');
            const res = await mergeCustomDocxTemplate(
              stored.binary,
              effectiveRecord,
              targetProfile,
              targetUsername,
              liveFormValues,
              selectedCustomTemplate.name,
              customMergeVars
            );
            previewBlob = res.blob;
          } else {
            const { generateVnptWordBlob } = await import('../utils/docxExport');
            previewBlob = (
              await generateVnptWordBlob(effectiveRecord, targetProfile, targetUsername, liveFormValues)
            ).blob;
          }
        } else {
          const { generateVnptWordBlob } = await import('../utils/docxExport');
          previewBlob = (
            await generateVnptWordBlob(effectiveRecord, targetProfile, targetUsername, liveFormValues)
          ).blob;
        }

        if (cancelled) return;
        let appliedXmlPrune = false;
        if (excludedPageIndices.length > 0) {
          const pruned = await removePagesFromDocxBlob(previewBlob, excludedPageIndices);
          previewBlob = pruned.blob;
          appliedXmlPrune = pruned.appliedXmlPrune;
        }
        if (cancelled) return;
        const buf = await previewBlob.arrayBuffer();
        if (cancelled || !wordPreviewHostRef.current) return;
        const { renderAsync } = await import('docx-preview');
        if (cancelled || !wordPreviewHostRef.current) return;
        wordPreviewHostRef.current.innerHTML = '';
        await renderAsync(buf, wordPreviewHostRef.current, undefined, {
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          experimental: false,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          ignoreLastRenderedPageBreak: false,
        });
        if (!cancelled && wordPreviewHostRef.current) {
          const { sanitizeRenderedDocxLayout } = await import('../utils/customDocxMerge');
          if (!cancelled && wordPreviewHostRef.current) {
            sanitizeRenderedDocxLayout(wordPreviewHostRef.current);
          }
          let sections = Array.from(wordPreviewHostRef.current.querySelectorAll('section.docx'));
          if (excludedPageIndices.length === 0) {
            setOriginalPreviewPageCount(sections.length || 1);
          } else if (!appliedXmlPrune) {
            const excludedSet = new Set(excludedPageIndices);
            sections.forEach((sec, idx) => {
              if (excludedSet.has(idx)) sec.remove();
            });
            sections = Array.from(wordPreviewHostRef.current.querySelectorAll('section.docx'));
          }
          sections.forEach((sec, idx) => {
            (sec as HTMLElement).dataset.previewPageIndex = String(idx);
            (sec as HTMLElement).title =
              'Nhấp đúp vào trang để mở menu xóa trang dư thừa';
          });
          setWordPreviewPageCount(sections.length || 1);
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setWordPreviewError(
            err instanceof Error ? err.message : 'Không thể dựng bản xem trước Word.'
          );
        }
      } finally {
        if (!cancelled) setWordPreviewLoading(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewRenderSignature, activePdfOverlayDoc, isSelectedPdfOverlay, excludedPageIndices]);

  // Reset deleted pages when switching record, template, or document kind
  useEffect(() => {
    setExcludedPageIndices([]);
    setPageContextMenu(null);
  }, [record?.id, selectedCustomTemplateId, templateKind]);

  useEffect(() => {
    const scrollEl = wordPreviewScrollRef.current;
    if (!scrollEl || rightPreviewMode !== 'word') return;

    const recalc = () => {
      let pageWidth = 794;
      if (isSelectedPdfOverlay && activePdfOverlayDoc?.extracted.pages[0]) {
        pageWidth = Math.round((activePdfOverlayDoc.extracted.pages[0].widthPt || 595) * 1.3333);
      } else if (wordPreviewHostRef.current) {
        const firstPage = wordPreviewHostRef.current.querySelector('section.docx') as HTMLElement | null;
        pageWidth = firstPage?.offsetWidth || 794;
      }
      const availWidth = scrollEl.clientWidth - 20;
      if (availWidth > 120 && pageWidth > 0) {
        const nextScale = Math.min(1, Math.max(0.35, Number((availWidth / pageWidth).toFixed(3))));
        setWordPreviewAutoZoom(nextScale);
      }
    };

    recalc();
    const ro = new ResizeObserver(() => recalc());
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [rightPreviewMode, wordPreviewPageCount, isModalFullscreen, wordPreviewLoading, isSelectedPdfOverlay, activePdfOverlayDoc]);

  if (!open || !record || !metrics) return null;

  const parsedServiceQty = parseVnIntegerInput(serviceQty, 1, 1);

  const formValues: WordExportFormValues = {
    templateKind,
    documentNumber: documentNumber.trim() || '01/2026/VNPT',
    documentDateISO,
    locationName: locationName.trim(),
    customerName: customerName.trim(),
    taxId: taxId.trim(),
    customerAddress: customerAddress.trim(),
    representativeName: representativeName.trim(),
    representativeTitle: representativeTitle.trim(),
    representativeIdCard: representativeIdCard.trim(),
    representativeIdDate: representativeIdDate.trim(),
    representativeIdPlace: representativeIdPlace.trim(),
    customerPhone: customerPhone.trim(),
    customerEmail: customerEmail.trim(),
    customerWebsite: customerWebsite.trim(),
    customerBankAccount: customerBankAccount.trim(),
    customerBankName: customerBankName.trim(),
    businessLicenseNo: businessLicenseNo.trim(),
    authorizationDoc: authorizationDoc.trim(),
    customerCategory,
    registrationType,
    handoverContactName: handoverContactName.trim(),
    handoverContactTitle: handoverContactTitle.trim(),
    handoverContactPhone: handoverContactPhone.trim(),
    handoverContactEmail: handoverContactEmail.trim(),
    handoverContactIdCard: handoverContactIdCard.trim(),
    handoverContactIdDate: handoverContactIdDate.trim(),
    serviceQty: parsedServiceQty,
    handoverNote: handoverNote.trim(),
    customMergeVars,
  };

  const activeRecord = effectiveRecord || record;

  const handleSaveLegalToRecord = async () => {
    if (!onSaveCustomerLegalInfo || (isLocked && !isPreSignDraft)) return;
    setSavingLegal(true);
    try {
      await onSaveCustomerLegalInfo(activeRecord.id, {
        customerName: customerName.trim() || undefined,
        taxId: taxId.trim() || undefined,
        customerAddress: customerAddress.trim() || undefined,
        representativeName: representativeName.trim() || undefined,
        representativeTitle: representativeTitle.trim() || undefined,
        representativeIdCard: representativeIdCard.trim() || undefined,
        representativeIdDate: representativeIdDate.trim() || undefined,
        representativeIdPlace: representativeIdPlace.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        customerEmail: customerEmail.trim() || undefined,
        customerWebsite: customerWebsite.trim() || undefined,
        customerBankAccount: customerBankAccount.trim() || undefined,
        customerBankName: customerBankName.trim() || undefined,
        businessLicenseNo: businessLicenseNo.trim() || undefined,
        authorizationDoc: authorizationDoc.trim() || undefined,
        contractNumber: documentNumber.trim() || undefined,
        customerCategory,
        registrationType,
        handoverContactName: handoverContactName.trim() || undefined,
        handoverContactTitle: handoverContactTitle.trim() || undefined,
        handoverContactPhone: handoverContactPhone.trim() || undefined,
        handoverContactEmail: handoverContactEmail.trim() || undefined,
        handoverContactIdCard: handoverContactIdCard.trim() || undefined,
        handoverContactIdDate: handoverContactIdDate.trim() || undefined,
        serviceQty: parsedServiceQty,
        taxRatePct: resolveTaxRatePct(
          taxRatePct,
          getDefaultTaxRatePct(record?.contractDate || record?.invoiceDate || getTodayISODate())
        ),
        ...(serviceTaxOverride.trim() !== ''
          ? { serviceTaxOverride: parseVnIntegerInput(serviceTaxOverride, 0, 0) }
          : { serviceTaxOverride: undefined }),
      });
      if (documentNumber.trim()) {
        rememberContractNumberPattern(services, documentNumber.trim(), documentDateISO);
      }
    } finally {
      setSavingLegal(false);
    }
  };

  const handleOnlineTaxLookup = async () => {
    if (taxLookingUp) return;
    if (!taxId.trim()) {
      showToast('Vui lòng nhập Mã số thuế doanh nghiệp cần tra cứu.', 'warning');
      return;
    }
    setTaxLookingUp(true);
    try {
      const res = await lookupEnterpriseByTaxId(taxId);
      setTaxId(res.taxId || taxId.trim());
      if (res.customerName) setCustomerName(res.customerName);
      if (res.address) setCustomerAddress(res.address);
      if (res.representativeName && !representativeName.trim()) {
        setRepresentativeName(res.representativeName);
      }
      if (res.businessLicenseNo && !businessLicenseNo.trim()) {
        setBusinessLicenseNo(res.businessLicenseNo);
      }
      if (customerCategory === 'INDIVIDUAL') {
        setCustomerCategory('INDIVIDUAL_IN_ORG');
      }
      showToast(`Đã tra cứu MST ${res.taxId}: ${res.customerName}`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không tra cứu được thông tin MST này.',
        'error'
      );
    } finally {
      setTaxLookingUp(false);
    }
  };

  const handleWordPreviewDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const hostEl = wordPreviewHostRef.current;
    if (!hostEl) return;
    const targetSection = (e.target as HTMLElement | null)?.closest('section.docx') as HTMLElement | null;
    if (!targetSection) return;
    const sections = Array.from(hostEl.querySelectorAll('section.docx'));
    const displayIndex = sections.indexOf(targetSection);
    if (displayIndex < 0) return;

    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();

    const totalOriginal = Math.max(
      originalPreviewPageCount,
      sections.length + excludedPageIndices.length
    );
    const keptOriginals = computeRemainingOriginalPageIndices(totalOriginal, excludedPageIndices);
    const originalPageIndex = keptOriginals[displayIndex] ?? displayIndex;

    setPageContextMenu({
      displayIndex,
      originalPageIndex,
      totalVisiblePages: sections.length,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const handleDeleteContractPage = (originalPageIndex: number, displayIndex: number) => {
    if (wordPreviewPageCount <= 1) {
      showToast('Hợp đồng phải còn tối thiểu 1 trang.', 'warning');
      return;
    }
    setExcludedPageIndices((prev) =>
      prev.includes(originalPageIndex)
        ? prev
        : [...prev, originalPageIndex].sort((a, b) => a - b)
    );
    showToast(`Đã xóa trang ${displayIndex + 1} khỏi hợp đồng.`, 'info');
  };

  const handleRestoreAllPages = () => {
    setExcludedPageIndices([]);
    setPageContextMenu(null);
    showToast('Đã khôi phục toàn bộ các trang gốc của hợp đồng.', 'success');
  };

  const buildCurrentContractDocxArtifact = async (): Promise<{
    blob: Blob;
    fileName: string;
    templateLabel: string;
    appliedXmlPrune: boolean;
  }> => {
    if (selectedCustomTemplate) {
      const stored = await getWordTemplateBinary(selectedCustomTemplate.id, targetUsername);
      if (!stored) {
        throw new Error(
          'Không tìm thấy dữ liệu file mẫu đã tải lên. Vui lòng chọn lại hoặc tải lại file mẫu.'
        );
      }
      if (
        selectedCustomTemplate.templateFormat === 'PDF_OVERLAY' ||
        isPdfBinary(stored.binary)
      ) {
        const extracted = await extractPdfOverlayDocument(stored.binary.slice(0));
        const filteredPages =
          excludedPageIndices.length > 0
            ? extracted.pages.filter((p) => !excludedPageIndices.includes(p.pageIndex))
            : extracted.pages;
        const pagesToExport = filteredPages.length > 0 ? filteredPages : extracted.pages;
        const mergeData = buildWordMergeData(
          activeRecord,
          targetProfile,
          targetUsername,
          formValues,
          customMergeVars
        );
        const { blob } = await exportDocxFromPdfOverlay(
          pagesToExport,
          selectedCustomTemplate.pdfOverlayFields || [],
          mergeData
        );
        return {
          blob,
          fileName: buildGeneratedDocxFileName(
            formValues.documentDateISO || activeRecord.contractDate,
            formValues.customerName || activeRecord.customerName,
            formValues.templateKind
          ),
          templateLabel: selectedCustomTemplate.name,
          appliedXmlPrune: true,
        };
      }
      const { mergeCustomDocxTemplate } = await import('../utils/customDocxMerge');
      const { blob, fileName } = await mergeCustomDocxTemplate(
        stored.binary,
        activeRecord,
        targetProfile,
        targetUsername,
        formValues,
        selectedCustomTemplate.name,
        customMergeVars
      );
      if (excludedPageIndices.length > 0) {
        const pruned = await removePagesFromDocxBlob(blob, excludedPageIndices);
        return {
          blob: pruned.blob,
          fileName,
          templateLabel: selectedCustomTemplate.name,
          appliedXmlPrune: pruned.appliedXmlPrune,
        };
      }
      return {
        blob,
        fileName,
        templateLabel: selectedCustomTemplate.name,
        appliedXmlPrune: true,
      };
    }

    const { generateVnptWordBlob } = await import('../utils/docxExport');
    const { blob, fileName } = await generateVnptWordBlob(
      activeRecord,
      targetProfile,
      targetUsername,
      formValues
    );
    if (excludedPageIndices.length > 0) {
      const pruned = await removePagesFromDocxBlob(blob, excludedPageIndices);
      return {
        blob: pruned.blob,
        fileName,
        templateLabel: 'Mẫu hệ thống VNPT',
        appliedXmlPrune: pruned.appliedXmlPrune,
      };
    }
    return {
      blob,
      fileName,
      templateLabel: 'Mẫu hệ thống VNPT',
      appliedXmlPrune: true,
    };
  };

  const handleSendToScanSign = async () => {
    if (sendingScanSign || exporting) return;
    setSendingScanSign(true);
    try {
      const artifact = await buildCurrentContractDocxArtifact();
      const result = await sendDocxBlobToScanSign({
        blob: artifact.blob,
        sourceFileName: artifact.fileName,
        autoPreset: 'color-ink-bw-doc',
        excludedVisualPageIndices:
          excludedPageIndices.length > 0 && !artifact.appliedXmlPrune
            ? excludedPageIndices
            : [],
      });
      if (result.ok) {
        showToast(result.message, 'success');
      } else {
        showToast(result.message, 'error');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Không thể chuyển hợp đồng sang ScanSign PDF Studio. Vui lòng mở app ScanSign PDF Studio (start-app.bat).',
        'error'
      );
    } finally {
      setSendingScanSign(false);
    }
  };

  const handleDownloadDocx = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      let preAuthorizedDriveToken: string | undefined;
      let driveWarning: string | null = null;
      if (hasDriveSyncConfigured() && getDriveAutoSaveEnabled() && !isDriveConnected()) {
        try {
          preAuthorizedDriveToken =
            (await ensureDriveAccessToken({ interactiveIfNeeded: true })) || undefined;
        } catch (driveAuthErr: unknown) {
          driveWarning =
            driveAuthErr instanceof Error
              ? driveAuthErr.message
              : 'Chưa thể kết nối lại Google Drive.';
        }
      }

      const artifact = await buildCurrentContractDocxArtifact();
      const exportedBlob = artifact.blob;
      const exportedFileName = artifact.fileName;
      const templateLabel = artifact.templateLabel;

      triggerBlobDownload(exportedBlob, exportedFileName);

      // Song song đồng bộ lên Google Drive (đến hết 31/12/2026 lưu vào "VNPT"; từ 01/01/2027 lưu vào "VNPT 2027 / Tháng MM-YYYY / Loại dịch vụ")
      let driveFileId: string | undefined;
      let driveWebViewLink: string | undefined;
      let driveFolderPath: string | undefined;
      if (hasDriveSyncConfigured() && getDriveAutoSaveEnabled() && !driveWarning) {
        try {
          const driveDest = resolveContractDriveDestination({
            contractDateISO: formValues.documentDateISO || activeRecord.contractDate,
            services: services.length > 0 ? services : activeRecord.service,
          });
          const driveRes = await uploadBlobToVnptDrive({
            blob: exportedBlob,
            fileName: exportedFileName,
            rootFolderName: driveDest.rootFolderName,
            subFolderPath: driveDest.subFolderPath,
            tokenOverride: preAuthorizedDriveToken,
            interactiveAuthFallback: !preAuthorizedDriveToken,
          });
          driveFileId = driveRes.fileId;
          driveWebViewLink = driveRes.webViewLink;
          driveFolderPath = driveRes.folderPath;
        } catch (driveErr: unknown) {
          driveWarning =
            driveErr instanceof Error
              ? driveErr.message
              : 'Chưa thể tải bản sao lên Google Drive.';
        }
      }

      // Tự động lưu bản Word đã tạo vào menu "Hợp đồng đã tạo" với tên yyddmm- tên khách hàng
      let savedDisplayName = formatGeneratedContractName(
        formValues.documentDateISO || activeRecord.contractDate,
        formValues.customerName || activeRecord.customerName
      );
      try {
        const binary = await exportedBlob.arrayBuffer();
        if (formValues.documentNumber.trim()) {
          rememberContractNumberPattern(
            services,
            formValues.documentNumber.trim(),
            formValues.documentDateISO || activeRecord.contractDate
          );
        }
        const savedMeta = await saveGeneratedContract({
          ownerUsername: targetUsername,
          recordId: activeRecord.id,
          displayName: savedDisplayName,
          fileName: exportedFileName,
          docKind: formValues.templateKind,
          contractDateISO: formValues.documentDateISO || activeRecord.contractDate,
          contractNumber: formValues.documentNumber,
          customerName: formValues.customerName || activeRecord.customerName,
          taxId: formValues.taxId || activeRecord.taxId,
          serviceName: services.join(', ') || activeRecord.service || '',
          packageName: activeRecord.packageName || '',
          feeAfterTax: metrics.feeAfterTax,
          templateName: templateLabel,
          sizeBytes: exportedBlob.size,
          isPreSignDraft,
          driveFileId,
          driveWebViewLink,
          driveFolderPath,
          draftSnapshot: {
            customerAddress: formValues.customerAddress,
            representativeName: formValues.representativeName,
            representativeTitle: formValues.representativeTitle,
            representativeIdCard: formValues.representativeIdCard,
            representativeIdDate: formValues.representativeIdDate,
            representativeIdPlace: formValues.representativeIdPlace,
            customerPhone: formValues.customerPhone,
            customerEmail: formValues.customerEmail,
            customerWebsite: formValues.customerWebsite,
            customerBankAccount: formValues.customerBankAccount,
            customerBankName: formValues.customerBankName,
            businessLicenseNo: formValues.businessLicenseNo,
            authorizationDoc: formValues.authorizationDoc,
            customerCategory: formValues.customerCategory,
            registrationType: formValues.registrationType,
            handoverContactName: formValues.handoverContactName,
            handoverContactTitle: formValues.handoverContactTitle,
            handoverContactPhone: formValues.handoverContactPhone,
            handoverContactEmail: formValues.handoverContactEmail,
            handoverContactIdCard: formValues.handoverContactIdCard,
            handoverContactIdDate: formValues.handoverContactIdDate,
            services,
            serviceQty: formValues.serviceQty,
            packageName: activeRecord.packageName || '',
            cycleMonths: Number(activeRecord.cycleMonths) >= 0 ? Number(activeRecord.cycleMonths) : 12,
            feePreTax: Math.max(0, Number(activeRecord.feePreTax) || 0),
            taxRatePct: metrics.taxRatePct,
            ...(metrics.isManualTaxAmount ? { serviceTaxOverride: metrics.serviceTaxAmount } : {}),
            equipmentFee: Math.max(0, Number(activeRecord.equipmentFee) || 0),
            equipmentQty: Math.max(0, Math.round(Number(activeRecord.equipmentQty) || 0)),
            preferredTemplateId: selectedCustomTemplate?.id || activeRecord.preferredTemplateId || '',
          },
          binary,
        });
        savedDisplayName = savedMeta.displayName;
        onContractGenerated?.(savedMeta);
        if (driveFileId) {
          showToast(
            `Đã xuất, lưu vào "Hợp đồng đã tạo" & đồng bộ Google Drive (${driveFolderPath || 'VNPT'}): ${savedDisplayName}`,
            'success'
          );
        } else {
          showToast(
            `Đã xuất & lưu vào "Hợp đồng đã tạo": ${savedDisplayName}`,
            'success'
          );
          if (driveWarning) {
            showToast(driveWarning, 'warning');
          }
        }
      } catch {
        showToast(`Đã xuất file Word: ${exportedFileName}`, 'success');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể tạo file Word (.docx).',
        'error'
      );
    } finally {
      setExporting(false);
    }
  };

  const handleDownloadFullZipBundle = async () => {
    if (exportingZip || exporting) return;
    setExportingZip(true);
    try {
      const { exportFullContractZipBundle } = await import('../utils/contractBundleExport');
      const result = await exportFullContractZipBundle({
        record: activeRecord,
        profile: targetProfile,
        targetUsername,
        wordTemplates: customTemplates,
        formOverrides: formValues,
        customMergeVars,
        includeAttachments: true,
      });
      triggerBlobDownload(result.blob, result.fileName);

      if (hasDriveSyncConfigured() && getDriveAutoSaveEnabled() && isDriveConnected()) {
        try {
          const zipDriveDest = resolveContractDriveDestination({
            contractDateISO: formValues.documentDateISO || activeRecord.contractDate,
            services: services.length > 0 ? services : activeRecord.service,
          });
          await uploadBlobToVnptDrive({
            blob: result.blob,
            fileName: result.fileName,
            rootFolderName: zipDriveDest.rootFolderName,
            subFolderPath: zipDriveDest.subFolderPath,
            interactiveAuthFallback: false,
          });
        } catch {
          // Optional Drive mirror; do not block local ZIP download
        }
      }

      showToast(
        `Đã xuất trọn bộ hồ sơ (${result.includedFiles.length} file): ${result.fileName} (${formatBytesReadable(result.sizeBytes)})`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể đóng gói trọn bộ hồ sơ (.zip).',
        'error'
      );
    } finally {
      setExportingZip(false);
    }
  };

  const handleUploadTemplateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const uploadMode = pendingUploadModeRef.current;

    setUploadError('');
    if (files.some((f) => f.size > MAX_WORD_TEMPLATE_BYTES)) {
      setUploadError('Dung lượng mỗi file mẫu vượt quá giới hạn 15 MB.');
      return;
    }

    const primary = files[0];
    setUploadingTemplate(true);
    try {
      if (files.length === 1 && isDocxTemplateFile(primary)) {
        const arrayBuffer = await primary.arrayBuffer();
        if (isZipDocxBinary(arrayBuffer)) {
          const { inspectDocxTemplate } = await import('../utils/customDocxMerge');
          const { detectedTags, delimiterMode } = inspectDocxTemplate(arrayBuffer);

          const cleanName =
            uploadTemplateName.trim() ||
            `${TEMPLATE_LABELS[uploadDocKind].shortTitle}${
              uploadServiceName !== 'ALL' ? ` ${uploadServiceName}` : ' chuẩn'
            } (${primary.name.replace(/\.docx$/i, '')})`;

          if (uploadMode === 'DIRECT') {
            const savedMeta = await saveWordTemplate({
              ownerUsername: targetUsername,
              name: cleanName,
              serviceName: uploadServiceName,
              docKind: uploadDocKind,
              fileName: primary.name,
              sizeBytes: primary.size,
              detectedTags,
              delimiterMode,
              binary: arrayBuffer,
            });
            setUploadTemplateName('');
            await reloadTemplates(services, templateKind, savedMeta.id);
            onTemplateLibraryChanged?.();
            showToast(
              `Đã upload trực tiếp nguyên bản "${savedMeta.name}" (${detectedTags.length} biến sẵn). Giữ nguyên 100% file gốc!`,
              'success'
            );
            return;
          }

          setUploadTemplateName('');
          showToast(
            `Đang mở bản Word gốc "${primary.name}" & AI quét gợi ý gắn biến...`,
            'info'
          );
          setEditingWordTplSource({
            name: cleanName,
            fileName: primary.name,
            originalFileName: primary.name,
            serviceName: uploadServiceName,
            docKind: uploadDocKind,
            isDefault: false,
            binary: arrayBuffer,
            autoDetectMetadata: false,
          });
          return;
        }
      }

      // Non-DOCX or disguised .docx (.doc, PDF, ảnh, HTML, RTF, TXT, Excel) -> convert verbatim to .docx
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
        availableServices: services,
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
        const savedMeta = await saveWordTemplate({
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
          binary: converted.binary,
          originalBinary: converted.originalBinary || converted.binary.slice(0),
        });
        setUploadTemplateName('');
        await reloadTemplates(services, templateKind, savedMeta.id);
        onTemplateLibraryChanged?.();
        showToast(
          `Đã upload nguyên vẹn "${savedMeta.name}" (${detectedTags.length} biến${
            isPdfConverted ? ' · Giữ nguyên 100% PDF gốc' : ''
          }) mà không qua chỉnh sửa AI.`,
          'success'
        );
        return;
      }

      setUploadTemplateName('');
      showToast(
        isPdfConverted
          ? `Đã mở nguyên bản PDF "${converted.originalFileName}" (giữ 100% khung viền, logo & font gốc). Kiểm tra biến trước khi lưu.`
          : `Đã chuyển đổi đủ nội dung gốc "${converted.originalFileName}" sang Word (.docx). Kiểm tra biến trước khi lưu.`,
        'info'
      );
      setEditingWordTplSource({
        name: resolvedName,
        fileName: converted.fileName,
        originalFileName: converted.originalFileName,
        originalMimeType: converted.originalMimeType,
        originalBinary: converted.originalBinary,
        defaultFontFamily: converted.defaultFontFamily,
        defaultFontSizePt: converted.defaultFontSizePt,
        serviceName: resolvedService,
        docKind: resolvedDocKind,
        isDefault: false,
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
        err instanceof Error ? err.message : 'Không thể đọc hoặc chuyển đổi tệp mẫu hợp đồng.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingTemplate(false);
    }
  };

  const handleSetTemplateDefault = async (tpl: CustomWordTemplateMeta) => {
    try {
      await setWordTemplateAsDefault(tpl.id, targetUsername);
      await reloadTemplates(services, templateKind, tpl.id);
      onTemplateLibraryChanged?.();
      showToast(`Đã đặt "${tpl.name}" làm mẫu mặc định.`, 'success');
    } catch {
      showToast('Không thể cập nhật mẫu mặc định.', 'error');
    }
  };

  const handleDeleteTemplate = async (tpl: CustomWordTemplateMeta) => {
    try {
      await deleteWordTemplate(tpl.id, targetUsername);
      setConfirmDeleteId(null);
      await reloadTemplates(
        services,
        templateKind,
        selectedCustomTemplateId === tpl.id ? 'BUILTIN' : selectedCustomTemplateId
      );
      onTemplateLibraryChanged?.();
      showToast(`Đã xóa mẫu "${tpl.name}".`, 'info');
    } catch {
      showToast('Không thể xóa mẫu Word khỏi trình duyệt.', 'error');
    }
  };

  const handleOpenWordEditorForSaved = async (tpl: CustomWordTemplateMeta) => {
    try {
      const stored = await getWordTemplateBinary(tpl.id, targetUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file mẫu gốc của mẫu này.', 'error');
        return;
      }
      const isPdfTpl = tpl.templateFormat === 'PDF_OVERLAY' || isPdfBinary(stored.binary);
      setEditingWordTplSource({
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
      showToast('Không thể mở trình chỉnh sửa cho mẫu này.', 'error');
    }
  };

  const handleOpenCurrentTemplateInWordEditor = async () => {
    if (openingCurrentWordEditor) return;
    setOpeningCurrentWordEditor(true);
    try {
      if (selectedCustomTemplate) {
        await handleOpenWordEditorForSaved(selectedCustomTemplate);
        return;
      }
      const { generateStarterPlaceholderDocx } = await import('../utils/customDocxMerge');
      const svcLabel = services[0] || 'VNPT';
      const { blob, fileName } = await generateStarterPlaceholderDocx(svcLabel, templateKind);
      const binary = await blob.arrayBuffer();
      setEditingWordTplSource({
        name: `${TEMPLATE_LABELS[templateKind].title} (${svcLabel})`,
        fileName,
        originalFileName: fileName,
        serviceName: services[0] || 'ALL',
        docKind: templateKind,
        isDefault: true,
        binary,
        autoDetectMetadata: false,
        precomputedMappings: [],
      });
    } catch {
      showToast('Không thể mở bản Word gốc để chỉnh sửa.', 'error');
    } finally {
      setOpeningCurrentWordEditor(false);
    }
  };

  const handleCopyTag = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
      setCopiedTag(tag);
      showToast(`Đã chép biến ${tag} — dán trực tiếp vào file Word VNPT của bạn.`, 'success');
      window.setTimeout(() => {
        setCopiedTag((cur) => (cur === tag ? null : cur));
      }, 1500);
    } catch {
      showToast(`Hãy gõ hoặc chép thủ công: ${tag}`, 'info');
    }
  };

  const handleDownloadStarterDocx = async () => {
    if (downloadingStarter) return;
    setDownloadingStarter(true);
    try {
      const { generateStarterPlaceholderDocx } = await import('../utils/customDocxMerge');
      const label =
        uploadServiceName !== 'ALL' ? uploadServiceName : services[0] || 'VNPT';
      const { blob, fileName } = await generateStarterPlaceholderDocx(label, uploadDocKind);
      triggerBlobDownload(blob, fileName);
      showToast(`Đã tải mẫu có sẵn biến trộn (${TEMPLATE_LABELS[uploadDocKind].shortTitle}): ${fileName}`, 'success');
    } catch {
      showToast('Không thể tạo file mẫu khởi tạo.', 'error');
    } finally {
      setDownloadingStarter(false);
    }
  };

  const unitHeader = normalizeUnitHeader(targetProfile.unitHeader);

  return (
    <div
      className={`animate-modal-backdrop fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[96] flex items-start sm:items-center justify-center overflow-y-auto ${
        isModalFullscreen ? 'p-0' : 'p-2.5 sm:p-4'
      }`}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`animate-modal-dialog bg-white shadow-2xl w-full border border-slate-200 space-y-3 ${
          isModalFullscreen
            ? 'min-h-screen rounded-none p-3 sm:p-5 m-0'
            : 'rounded-2xl max-w-6xl p-3.5 sm:p-5 my-auto'
        }`}
      >
        {/* Compact Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              <FileSignature className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Xuất Hợp Đồng / Biên Bản (.DOCX)
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Dịch vụ: <strong className="text-slate-700">{services.join(', ') || 'VNPT'}</strong>
                {hasDriveSyncConfigured() && getDriveAutoSaveEnabled() && (
                  <>
                    {' · '}
                    <span className="text-emerald-700 font-medium">
                      Drive:{' '}
                      {
                        resolveContractDriveDestination({
                          contractDateISO: formValues.documentDateISO || activeRecord.contractDate,
                          services: services.length > 0 ? services : activeRecord.service,
                        }).displayPath
                      }
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {activeTab === 'export' && onSaveCustomerLegalInfo && (!isLocked || isPreSignDraft) && (
              <button
                type="button"
                disabled={savingLegal}
                onClick={() => void handleSaveLegalToRecord()}
                className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savingLegal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5 text-[#005aab]" />
                )}
                <span>{isPreSignDraft ? 'Lưu Danh bạ' : 'Lưu Bên A'}</span>
              </button>
            )}
            {activeTab === 'export' && (
              <>
                <button
                  type="button"
                  disabled={exportingZip || exporting}
                  onClick={() => void handleDownloadFullZipBundle()}
                  className="h-8 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                  title="Xuất 1 file .ZIP gồm: Hợp đồng (.docx) + Biên bản bàn giao (.docx) + Giấy báo phí VietQR (.pdf) + Chứng từ đính kèm"
                >
                  {exportingZip ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FolderArchive className="w-3.5 h-3.5" />
                  )}
                  <span>{exportingZip ? 'Đang đóng gói...' : 'Trọn bộ .ZIP'}</span>
                </button>
                <button
                  type="button"
                  disabled={exporting || exportingZip || sendingScanSign}
                  onClick={() => void handleDownloadDocx()}
                  className="h-8 px-3 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {exporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Xuất &amp; Lưu .DOCX</span>
                </button>
                <button
                  type="button"
                  disabled={sendingScanSign || exporting || exportingZip}
                  onClick={() => void handleSendToScanSign()}
                  title="Chuyển nội dung hợp đồng trực tiếp sang ứng dụng ScanSign PDF Studio (start-app.bat) để scan & đóng dấu"
                  className="h-8 px-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                >
                  {sendingScanSign ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Stamp className="w-3.5 h-3.5" />
                  )}
                  <span>{sendingScanSign ? 'Đang chuyển...' : 'Chuyển sang Scan & Đóng dấu'}</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setIsModalFullscreen((v) => !v)}
              className="h-8 px-2.5 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              title={isModalFullscreen ? 'Thu nhỏ hộp thoại' : 'Phóng toàn màn hình'}
            >
              {isModalFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {isModalFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
              </span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Slim Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`h-7 px-3 rounded-md text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'export'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Xuất mẫu hợp đồng</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadDocKind(templateKind);
                setUploadServiceName(services[0] || 'ALL');
                setActiveTab('templates');
              }}
              className={`h-7 px-3 rounded-md text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'templates'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Kho mẫu riêng ({customTemplates.length})</span>
            </button>
          </div>

          {activeTab === 'export' && (
            <div className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
              {(['CONTRACT', 'HANDOVER', 'LIQUIDATION', 'APPENDIX'] as WordTemplateKind[]).map((kind) => {
                const active = templateKind === kind;
                const kindCount = customTemplates.filter((t) => t.docKind === kind).length;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setTemplateKind(kind)}
                    className={`h-7 px-2.5 rounded-md text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1 ${
                      active
                        ? 'bg-white text-[#005aab] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <span>{TEMPLATE_LABELS[kind].shortTitle}</span>
                    {kindCount > 0 && (
                      <span className="text-[10px] font-bold text-emerald-700 tabular-nums">
                        ({kindCount})
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {activeTab === 'export' ? (
          <>
            {/* Compact Template Selector Bar */}
            <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/80 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="flex items-center gap-1.5 shrink-0 text-xs font-bold text-slate-700">
                  <Sparkles className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Phôi Word:</span>
                </div>

                {loadingTemplates ? (
                  <div className="text-xs text-slate-500 flex items-center gap-1.5 py-1 flex-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang tải kho mẫu...</span>
                  </div>
                ) : (
                  <select
                    aria-label="Chọn phôi Word áp dụng"
                    value={selectedCustomTemplateId}
                    onChange={(e) => setSelectedCustomTemplateId(e.target.value)}
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    {templatesForActiveKind.map((tpl) => {
                      const isServiceMatch =
                        tpl.serviceName !== 'ALL' &&
                        services.some(
                          (s) => s.trim().toLowerCase() === tpl.serviceName.trim().toLowerCase()
                        );
                      const tagSuffix =
                        tpl.detectedTags.length > 0
                          ? `${tpl.detectedTags.length} biến`
                          : 'chưa gắn biến';
                      const scopeText =
                        tpl.serviceName === 'ALL'
                          ? 'Mọi DV'
                          : isServiceMatch
                            ? `Khớp ${tpl.serviceName}`
                            : tpl.serviceName;
                      return (
                        <option key={tpl.id} value={tpl.id}>
                          {`${tpl.isDefault ? '★ ' : ''}${tpl.name} (${scopeText} · ${tagSuffix})`}
                        </option>
                      );
                    })}
                    <option value="BUILTIN">
                      Mẫu hệ thống tích hợp sẵn (Nghị định 30/2020)
                    </option>
                  </select>
                )}

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={openingCurrentWordEditor}
                    onClick={() => void handleOpenCurrentTemplateInWordEditor()}
                    title="Mở bản Word gốc để xem & quét chọn / bấm đúp đặt biến trực tiếp"
                    className="h-8 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {openingCurrentWordEditor ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Edit3 className="w-3.5 h-3.5" />
                    )}
                    <span>Sửa Word &amp; biến</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setUploadDocKind(templateKind);
                      setUploadServiceName(services[0] || 'ALL');
                      setActiveTab('templates');
                    }}
                    className="h-8 px-2.5 rounded-lg bg-white hover:bg-blue-50 text-[#005aab] border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <FileUp className="w-3.5 h-3.5" />
                    <span>+ Tải mẫu</span>
                  </button>
                </div>
              </div>

              {selectedCustomTemplate && selectedCustomTemplate.detectedTags.length === 0 && (
                <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 text-amber-600" />
                  <span>
                    File <strong>{selectedCustomTemplate.fileName}</strong> chưa có biến trộn{' '}
                    <code className="font-mono font-bold">{'{ten_khach_hang}'}</code>. Mở tab{' '}
                    <strong>Kho mẫu riêng</strong> để sao chép biến dán vào Word.
                  </span>
                </div>
              )}
            </div>

            {/* Compact Pre-sign Draft & Đã chốt Bar */}
            {isPreSignDraft && (
              <div className="p-2.5 rounded-xl bg-indigo-50/75 border border-indigo-200 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                    <span className="font-bold text-indigo-900 whitespace-nowrap">
                      Đi ký trước:
                    </span>
                    {draftServices.map((svc) => (
                      <span
                        key={svc}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#005aab] text-white text-[11px] font-semibold"
                      >
                        <span>{svc}</span>
                        {draftServices.length > 1 && (
                          <button
                            type="button"
                            onClick={() =>
                              setDraftServices((prev) => prev.filter((item) => item !== svc))
                            }
                            className="hover:text-amber-200 cursor-pointer"
                            aria-label={`Bỏ ${svc}`}
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </span>
                    ))}
                    <select
                      aria-label="Thêm dịch vụ vào hợp đồng"
                      value=""
                      onChange={(e) => {
                        const chosen = e.target.value;
                        if (chosen && !draftServices.includes(chosen)) {
                          setDraftServices((prev) => [...prev, chosen]);
                        }
                      }}
                      className="h-6 px-2 rounded-md border border-indigo-300 bg-white text-[11px] font-semibold text-indigo-800 cursor-pointer"
                    >
                      <option value="">+ Thêm dịch vụ...</option>
                      {selectableServiceNames
                        .filter((s) => !draftServices.includes(s))
                        .map((svc) => (
                          <option key={svc} value={svc}>
                            {svc}
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowDraftPricing((v) => !v)}
                      className="h-7 px-2.5 rounded-md bg-white hover:bg-indigo-100/60 border border-indigo-200 text-indigo-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <span>
                        Gói &amp; Phí
                        {totalDraftQuotePackages > 0 ? ` (${totalDraftQuotePackages})` : ''}
                      </span>
                      {showDraftPricing ? (
                        <ChevronUp className="w-3 h-3" />
                      ) : (
                        <ChevronDown className="w-3 h-3" />
                      )}
                    </button>
                    {onConvertDraftToRecord && (
                      <button
                        type="button"
                        onClick={() => {
                          onConvertDraftToRecord({
                            ...activeRecord,
                            contractDate: formValues.documentDateISO || activeRecord.contractDate,
                            contractNumber: formValues.documentNumber,
                            customerName: formValues.customerName || activeRecord.customerName,
                            taxId: formValues.taxId || activeRecord.taxId,
                            customerAddress: formValues.customerAddress,
                            representativeName: formValues.representativeName,
                            representativeTitle: formValues.representativeTitle,
                            representativeIdCard: formValues.representativeIdCard,
                            representativeIdDate: formValues.representativeIdDate,
                            representativeIdPlace: formValues.representativeIdPlace,
                            customerPhone: formValues.customerPhone,
                            customerEmail: formValues.customerEmail,
                            customerWebsite: formValues.customerWebsite,
                            customerBankAccount: formValues.customerBankAccount,
                            customerBankName: formValues.customerBankName,
                            businessLicenseNo: formValues.businessLicenseNo,
                            authorizationDoc: formValues.authorizationDoc,
                            customerCategory: formValues.customerCategory,
                            registrationType: formValues.registrationType,
                            handoverContactName: formValues.handoverContactName,
                            handoverContactTitle: formValues.handoverContactTitle,
                            handoverContactPhone: formValues.handoverContactPhone,
                            handoverContactEmail: formValues.handoverContactEmail,
                            handoverContactIdCard: formValues.handoverContactIdCard,
                            handoverContactIdDate: formValues.handoverContactIdDate,
                            preferredTemplateId:
                              selectedCustomTemplate?.id || activeRecord.preferredTemplateId,
                          });
                        }}
                        className="h-7 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs cursor-pointer"
                        title="Tạo công việc nhanh với đầy đủ dịch vụ đã chọn"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Đã chốt</span>
                      </button>
                    )}
                  </div>
                </div>

                {showDraftPricing && (
                  <div className="pt-2 border-t border-indigo-200/70 space-y-2.5">
                    {totalDraftQuotePackages > 0 && (
                      <div className="p-2 rounded-lg bg-white/90 border border-indigo-200/80 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-950">
                            <Sparkles className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                            <span>Gợi ý gói cước từ báo giá đã up</span>
                          </span>
                          <div className="flex items-center gap-1.5">
                            {showAllDraftPackages && totalDraftQuotePackages > 4 && (
                              <div className="relative">
                                <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={draftPkgFilter}
                                  onChange={(e) => setDraftPkgFilter(e.target.value)}
                                  placeholder="Tìm gói..."
                                  className="w-32 sm:w-40 h-6 pl-6 pr-6 rounded-md border border-slate-300 bg-white text-[11px]"
                                />
                                {draftPkgFilter && (
                                  <button
                                    type="button"
                                    onClick={() => setDraftPkgFilter('')}
                                    className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                            {draftQuickPackages.length > 2 && (
                              <button
                                type="button"
                                onClick={() => setShowAllDraftPackages((v) => !v)}
                                className="h-6 px-2 rounded-md border border-slate-300 bg-white hover:bg-slate-50 text-[10.5px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                              >
                                {showAllDraftPackages
                                  ? 'Thu gọn'
                                  : `Xem thêm (${draftQuickPackages.length - 2})`}
                              </button>
                            )}
                          </div>
                        </div>

                        {draftQuickPackages.length === 0 ? (
                          <div className="text-[11px] text-slate-500 text-center py-1">
                            Không có gói cước khớp từ khóa &ldquo;{draftPkgFilter.trim()}&rdquo;.
                          </div>
                        ) : (
                          <div
                            className={`grid gap-1.5 ${
                              showAllDraftPackages
                                ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                                : 'grid-cols-1 sm:grid-cols-2'
                            }`}
                          >
                            {(showAllDraftPackages
                              ? draftQuickPackages
                              : draftQuickPackages.slice(0, 2)
                            ).map((item, idx) => {
                              const { pkg, quoteName, resolvedServiceName, usageScore } = item;
                              const sameName =
                                draftPackageName.trim() !== '' &&
                                draftPackageName.trim().toLowerCase() ===
                                  pkg.packageName.trim().toLowerCase();
                              const sameFee =
                                !pkg.feePreTax ||
                                Number(draftFeePreTax) === Number(pkg.feePreTax);
                              const isActive = sameName && sameFee;
                              return (
                                <button
                                  key={`${item.quoteId}-${pkg.id || idx}`}
                                  type="button"
                                  onClick={() => {
                                    setDraftPackageName(pkg.packageName);
                                    if (pkg.cycleMonths !== undefined && pkg.cycleMonths >= 0) {
                                      setDraftCycleMonths(String(pkg.cycleMonths));
                                    }
                                    if (pkg.feePreTax !== undefined && pkg.feePreTax > 0) {
                                      setDraftFeePreTax(String(pkg.feePreTax));
                                    }
                                    if (pkg.equipmentFee !== undefined && pkg.equipmentFee >= 0) {
                                      setDraftEquipmentFee(String(pkg.equipmentFee));
                                    }
                                    if (pkg.equipmentQty !== undefined && pkg.equipmentQty >= 0) {
                                      setDraftEquipmentQty(String(Math.round(pkg.equipmentQty)));
                                    }
                                    if (
                                      resolvedServiceName &&
                                      !draftServices.includes(resolvedServiceName)
                                    ) {
                                      setDraftServices((prev) =>
                                        prev.length === 1 &&
                                        prev[0] === 'VNPT-CA' &&
                                        !draftPackageName.trim()
                                          ? [resolvedServiceName]
                                          : [...prev, resolvedServiceName]
                                      );
                                    }
                                    const normKey = pkg.packageName.trim().toLowerCase();
                                    setPkgPickCounts((prev) => {
                                      const next = {
                                        ...prev,
                                        [normKey]: (prev[normKey] || 0) + 1,
                                      };
                                      try {
                                        safeStorage.setItem(
                                          `vnpt_pkg_pick_freq_v1_${(
                                            targetUsername || 'default'
                                          )
                                            .trim()
                                            .toLowerCase()}`,
                                          JSON.stringify(next)
                                        );
                                      } catch {
                                        // ignore
                                      }
                                      return next;
                                    });
                                    showToast(`Đã chọn gói "${pkg.packageName}"`, 'success');
                                  }}
                                  title={`${pkg.packageName} — Báo giá: ${quoteName}`}
                                  className={`px-2.5 py-1.5 rounded-lg border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                                    isActive
                                      ? 'bg-blue-50/90 border-[#005aab] ring-1 ring-[#005aab]'
                                      : 'bg-slate-50/60 border-slate-200 hover:border-blue-300 hover:bg-blue-50/30'
                                  }`}
                                >
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1 min-w-0">
                                      <span
                                        className={`text-[11px] font-bold truncate ${
                                          isActive ? 'text-[#005aab]' : 'text-slate-900'
                                        }`}
                                      >
                                        {pkg.packageName}
                                      </span>
                                      {usageScore > 0 && (
                                        <span className="px-1 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9px] font-semibold shrink-0">
                                          Hay dùng
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate tabular-nums">
                                      {pkg.cycleMonths ? `${pkg.cycleMonths} tháng` : ''}
                                      {resolvedServiceName
                                        ? `${pkg.cycleMonths ? ' · ' : ''}${resolvedServiceName}`
                                        : ''}
                                      {pkg.equipmentFee && pkg.equipmentFee > 0 ? ' · +TB' : ''}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span
                                      className={`text-[11px] font-bold tabular-nums ${
                                        isActive ? 'text-[#005aab]' : 'text-slate-800'
                                      }`}
                                    >
                                      {pkg.feePreTax ? formatVND(pkg.feePreTax) : 'Tùy chọn'}
                                    </span>
                                    {isActive && (
                                      <span className="w-3.5 h-3.5 rounded-full bg-[#005aab] text-white inline-flex items-center justify-center shrink-0">
                                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                          Gói cước dự kiến
                        </label>
                        <input
                          type="text"
                          value={draftPackageName}
                          onChange={(e) => setDraftPackageName(e.target.value)}
                          placeholder="VD: CA-12T..."
                          className="w-full h-7 px-2 rounded-md border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                          Chu kỳ (tháng)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draftCycleMonths}
                          onChange={(e) => setDraftCycleMonths(e.target.value)}
                          className="w-full h-7 px-2 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                          Phí DV (trước VAT)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draftFeePreTax}
                          onChange={(e) => setDraftFeePreTax(e.target.value)}
                          className="w-full h-7 px-2 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10.5px] font-semibold text-slate-700 mb-0.5">
                          Phí TB (trước VAT)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={draftEquipmentFee}
                          onChange={(e) => setDraftEquipmentFee(e.target.value)}
                          className="w-full h-7 px-2 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Editable Mail-Merge Fields + Live Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
              <div className="lg:col-span-7 p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                {/* Header + Quick-Fill "Chỉ hiện các ô còn thiếu" Switcher */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-bold text-slate-800 flex items-center gap-1.5">
                    <FileCheck2 className="w-4 h-4 text-[#005aab] shrink-0" />
                    <span>Thông tin điền vào mẫu Word</span>
                    <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                      · {missingFieldsInfo.filledCount}/{missingFieldsInfo.totalRelevant} ô
                    </span>
                  </div>

                  <div
                    className="inline-flex items-center p-0.5 rounded-lg studio-recessed gap-0.5 shrink-0"
                    role="group"
                    aria-label="Lọc các ô thông tin"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleMissingOnly(false)}
                      className={`h-6 px-2.5 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                        !showMissingOnly
                          ? 'studio-pill-active text-slate-900'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMissingOnly(true)}
                      title="Ẩn các ô đã tự động điền để tập trung nhập nhanh các ô còn trống"
                      className={`h-6 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap tabular-nums ${
                        showMissingOnly
                          ? missingFieldsInfo.missingCount === 0
                            ? 'studio-pill-active text-emerald-700'
                            : 'studio-pill-active text-amber-700'
                          : missingFieldsInfo.missingCount > 0
                            ? 'text-amber-700 hover:text-amber-800'
                            : 'text-emerald-700 hover:text-emerald-800'
                      }`}
                    >
                      <Filter className="w-3 h-3 shrink-0" />
                      <span>
                        {missingFieldsInfo.missingCount > 0
                          ? `Chỉ ô còn thiếu (${missingFieldsInfo.missingCount})`
                          : 'Đủ thông tin ✓'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Compact Progress & Status Strip when Missing-Only Mode is ON */}
                {showMissingOnly && (
                  <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-2 animate-collapse-reveal">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-1.5 text-slate-700 font-medium tabular-nums">
                        {missingFieldsInfo.missingCount > 0 ? (
                          <>
                            <span className="font-semibold text-amber-700">
                              Còn {missingFieldsInfo.missingCount} ô trống
                            </span>
                            <span className="text-slate-300" aria-hidden="true">·</span>
                            <span className="text-slate-500">
                              Đã ẩn {Math.max(0, missingFieldsInfo.filledCount - completedInSessionCount)} ô có sẵn
                              {missingFieldsInfo.hasDetectedTags ? ' theo biến của phôi Word' : ''}
                            </span>
                          </>
                        ) : (
                          <span className="font-semibold text-emerald-700 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>Đã điền đủ toàn bộ thông tin cho mẫu Word này!</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {completedInSessionCount > 0 && missingFieldsInfo.missingCount > 0 && (
                          <button
                            type="button"
                            onClick={handleRefreshMissingList}
                            className="h-6 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition"
                          >
                            Ẩn {completedInSessionCount} ô vừa điền
                          </button>
                        )}
                        {missingFieldsInfo.missingCount === 0 && (
                          <>
                            <button
                              type="button"
                              disabled={exporting || sendingScanSign}
                              onClick={() => void handleDownloadDocx()}
                              className="h-6 px-2.5 rounded-md bg-[#005aab] hover:bg-[#004687] text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60 transition"
                            >
                              <Download className="w-3 h-3" />
                              <span>Xuất Word ngay</span>
                            </button>
                            <button
                              type="button"
                              disabled={sendingScanSign || exporting}
                              onClick={() => void handleSendToScanSign()}
                              title="Chuyển hợp đồng sang ScanSign PDF Studio (start-app.bat)"
                              className="h-6 px-2.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap disabled:opacity-60 transition"
                            >
                              {sendingScanSign ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Stamp className="w-3 h-3" />
                              )}
                              <span>{sendingScanSign ? 'Đang chuyển...' : 'Chuyển sang Scan & Đóng dấu'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleMissingOnly(false)}
                              className="h-6 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10.5px] font-semibold cursor-pointer whitespace-nowrap transition"
                            >
                              Xem tất cả
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className={`h-full rounded-full studio-progress-fill ${
                          missingFieldsInfo.missingCount === 0 ? 'bg-emerald-500' : 'bg-[#005aab]'
                        }`}
                        style={{
                          width: `${
                            missingFieldsInfo.totalRelevant > 0
                              ? Math.round(
                                  (missingFieldsInfo.filledCount / missingFieldsInfo.totalRelevant) * 100
                                )
                              : 100
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Row 1: Document Number, Date, Location */}
                {(shouldShowField('documentNumber') ||
                  shouldShowField('documentDateISO') ||
                  shouldShowField('locationName')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {shouldShowField('documentNumber') && (
                      <div>
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                            <span>Số văn bản / HĐ</span>
                            {isFieldJustFilled('documentNumber') && (
                              <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                            )}
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              manualDocNumberRef.current = false;
                              const nextNum = suggestNextContractNumber(
                                services,
                                documentDateISO,
                                allRecords,
                                generatedContracts
                              );
                              if (nextNum) {
                                setDocumentNumber(nextNum);
                                showToast(`Đã gợi ý số HĐ tiếp theo: ${nextNum}`, 'info');
                              } else {
                                showToast(
                                  'Chưa có số hợp đồng mẫu trước đó cùng dịch vụ để tăng tự động.',
                                  'info'
                                );
                              }
                            }}
                            title="Tự động gợi ý số hợp đồng kế tiếp (+1) theo dịch vụ"
                            className="text-[10px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5" />
                            <span>Gợi ý số</span>
                          </button>
                        </div>
                        <input
                          type="text"
                          value={documentNumber}
                          onChange={(e) => {
                            manualDocNumberRef.current = true;
                            setDocumentNumber(e.target.value);
                          }}
                          className={`w-full h-8 px-2.5 rounded-md border text-xs font-mono ${
                            isFieldJustFilled('documentNumber')
                              ? 'border-emerald-400 bg-emerald-50/40'
                              : 'border-slate-300 bg-white'
                          }`}
                        />
                      </div>
                    )}
                    {shouldShowField('documentDateISO') && (
                      <div>
                        <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                          <span>Ngày lập văn bản</span>
                          {isFieldJustFilled('documentDateISO') && (
                            <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                          )}
                        </label>
                        <input
                          type="date"
                          value={documentDateISO}
                          onChange={(e) => setDocumentDateISO(e.target.value)}
                          className={`w-full h-8 px-2.5 rounded-md border text-xs tabular-nums ${
                            isFieldJustFilled('documentDateISO')
                              ? 'border-emerald-400 bg-emerald-50/40'
                              : 'border-slate-300 bg-white'
                          }`}
                        />
                      </div>
                    )}
                    {shouldShowField('locationName') && (
                      <div>
                        <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                          <span>Địa danh</span>
                          {isFieldJustFilled('locationName') && (
                            <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={locationName}
                          onChange={(e) => setLocationName(e.target.value)}
                          placeholder="VD: Cần Thơ"
                          className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                            isFieldJustFilled('locationName')
                              ? 'border-emerald-400 bg-emerald-50/40'
                              : 'border-slate-300 bg-white'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Row 2: Customer Name & Tax ID */}
                {(shouldShowField('customerName') || shouldShowField('taxId')) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {shouldShowField('customerName') && (
                      <div className={shouldShowField('taxId') ? 'sm:col-span-2' : 'sm:col-span-3'}>
                        <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                          <span>Tên Bên A (Khách hàng / Đơn vị)</span>
                          {isFieldJustFilled('customerName') && (
                            <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                          )}
                        </label>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className={`w-full h-8 px-2.5 rounded-md border text-xs font-semibold ${
                            isFieldJustFilled('customerName')
                              ? 'border-emerald-400 bg-emerald-50/40'
                              : 'border-slate-300 bg-white'
                          }`}
                        />
                      </div>
                    )}
                    {shouldShowField('taxId') && (
                      <div className={shouldShowField('customerName') ? '' : 'sm:col-span-3'}>
                        <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                          <span>MST / Số CCCD</span>
                          {isFieldJustFilled('taxId') && (
                            <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                          )}
                        </label>
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={taxId}
                            onChange={(e) => setTaxId(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && isEnterpriseTaxIdFormat(taxId)) {
                                e.preventDefault();
                                void handleOnlineTaxLookup();
                              }
                            }}
                            className={`flex-1 min-w-0 h-8 px-2.5 rounded-md border text-xs font-mono ${
                              isFieldJustFilled('taxId')
                                ? 'border-emerald-400 bg-emerald-50/40'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                          <button
                            type="button"
                            disabled={taxLookingUp}
                            onClick={() => void handleOnlineTaxLookup()}
                            title="Tra cứu tên & địa chỉ doanh nghiệp từ cổng thuế theo MST"
                            className={`h-8 px-2 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-60 ${
                              isEnterpriseTaxIdFormat(taxId)
                                ? 'bg-[#005aab] hover:bg-[#004687] text-white border-[#005aab]'
                                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                            }`}
                          >
                            {taxLookingUp ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Globe className="w-3 h-3" />
                            )}
                            <span>Tra</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Row 3: Address */}
                {shouldShowField('customerAddress') && (
                  <div>
                    <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                      <span>Địa chỉ trụ sở / Bàn giao</span>
                      {isFieldJustFilled('customerAddress') && (
                        <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={customerAddress}
                      onChange={(e) => setCustomerAddress(e.target.value)}
                      placeholder="Nhập địa chỉ khách hàng (hoặc quét ĐKKD trong form HĐ)..."
                      className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                        isFieldJustFilled('customerAddress')
                          ? 'border-emerald-400 bg-emerald-50/40'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                  </div>
                )}

                {/* Row 4: Representative, CCCD, Contact, Tax/Qty, Extra VNPT Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {shouldShowField('representativeName') && (
                    <div>
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Người đại diện ký</span>
                        {isFieldJustFilled('representativeName') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={representativeName}
                        onChange={(e) => setRepresentativeName(e.target.value)}
                        placeholder="Nguyễn Văn A"
                        className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                          isFieldJustFilled('representativeName')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                    </div>
                  )}
                  {shouldShowField('representativeTitle') && (
                    <div>
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Chức vụ</span>
                        {isFieldJustFilled('representativeTitle') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={representativeTitle}
                        onChange={(e) => setRepresentativeTitle(e.target.value)}
                        placeholder="Giám đốc"
                        className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                          isFieldJustFilled('representativeTitle')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                    </div>
                  )}
                  {shouldShowField('representativeIdCard') && (
                    <div>
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Số CCCD / Hộ chiếu ĐD</span>
                        {isFieldJustFilled('representativeIdCard') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={representativeIdCard}
                        onChange={(e) => setRepresentativeIdCard(e.target.value)}
                        placeholder="094090013236"
                        className={`w-full h-8 px-2.5 rounded-md border text-xs font-mono tabular-nums ${
                          isFieldJustFilled('representativeIdCard')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                    </div>
                  )}
                  {shouldShowField('representativeIdDate') && (
                    <div>
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Ngày cấp CCCD</span>
                        {isFieldJustFilled('representativeIdDate') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <DateTextWithPicker
                        value={representativeIdDate}
                        onChange={setRepresentativeIdDate}
                        ariaLabel="Ngày cấp CCCD"
                        inputClassName={`h-8 text-xs rounded-md ${
                          isFieldJustFilled('representativeIdDate')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : ''
                        }`}
                      />
                    </div>
                  )}
                  {shouldShowField('representativeIdPlace') && (
                    <div className="sm:col-span-2">
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Nơi cấp CCCD / Hộ chiếu</span>
                        {isFieldJustFilled('representativeIdPlace') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <input
                        type="text"
                        list="vnpt-id-issue-places"
                        value={representativeIdPlace}
                        onChange={(e) => setRepresentativeIdPlace(e.target.value)}
                        placeholder="VD: Cục CSQLHC về TTXH"
                        className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                          isFieldJustFilled('representativeIdPlace')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                      <datalist id="vnpt-id-issue-places">
                        {CCCD_ISSUE_PLACE_SUGGESTIONS.map((place) => (
                          <option key={place} value={place} />
                        ))}
                      </datalist>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {CCCD_ISSUE_PLACE_SUGGESTIONS.map((place) => {
                          const active = representativeIdPlace.trim() === place;
                          return (
                            <button
                              key={place}
                              type="button"
                              onClick={() => setRepresentativeIdPlace(place)}
                              className={`px-2 py-0.5 rounded-md border text-[10.5px] font-medium transition cursor-pointer ${
                                active
                                  ? 'bg-blue-50 border-[#005aab] text-[#005aab] font-semibold'
                                  : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-600'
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
                  )}
                  {shouldShowField('customerPhone') && (
                    <div>
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Số điện thoại</span>
                        {isFieldJustFilled('customerPhone') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <input
                        type="text"
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder="091..."
                        className={`w-full h-8 px-2.5 rounded-md border text-xs tabular-nums ${
                          isFieldJustFilled('customerPhone')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                    </div>
                  )}
                  {shouldShowField('customerEmail') && (
                    <div>
                      <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                        <span>Email nhận HĐ / Chữ ký số</span>
                        {isFieldJustFilled('customerEmail') && (
                          <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                        )}
                      </label>
                      <input
                        type="email"
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="ketoan@congty.vn"
                        className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                          isFieldJustFilled('customerEmail')
                            ? 'border-emerald-400 bg-emerald-50/40'
                            : 'border-slate-300 bg-white'
                        }`}
                      />
                    </div>
                  )}

                  {!showMissingOnly && (
                    <>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            SL dịch vụ
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={serviceQty}
                            onChange={(e) => {
                              setServiceQty(e.target.value);
                              if (serviceTaxOverride.trim() !== '') setServiceTaxOverride('');
                            }}
                            onBlur={() =>
                              setServiceQty(formatQtyVN(parseVnIntegerInput(serviceQty, 1, 1)))
                            }
                            placeholder="VD: 1, 20.000"
                            className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Thuế (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            value={taxRatePct}
                            onChange={(e) => {
                              setTaxRatePct(e.target.value);
                              setServiceTaxOverride('');
                            }}
                            onBlur={() =>
                              setTaxRatePct(
                                String(
                                  resolveTaxRatePct(
                                    taxRatePct,
                                    getDefaultTaxRatePct(record?.contractDate || getTodayISODate())
                                  )
                                )
                              )
                            }
                            placeholder="8"
                            className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-bold text-amber-700 tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Tiền thuế (đ)
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            value={
                              serviceTaxOverride.trim() !== ''
                                ? serviceTaxOverride
                                : formatQtyVN(metrics.serviceTaxAmount)
                            }
                            onFocus={(e) => {
                              if (serviceTaxOverride.trim() === '') {
                                setServiceTaxOverride(formatQtyVN(metrics.serviceTaxAmount));
                              }
                              e.currentTarget.select();
                            }}
                            onChange={(e) => {
                              const raw = e.target.value;
                              setServiceTaxOverride(raw);
                              if (raw.trim() !== '' && metrics.feePreTax > 0) {
                                const amt = parseVnIntegerInput(raw, -1, 0);
                                if (amt >= 0) {
                                  setTaxRatePct(
                                    String(
                                      computeTaxRatePctFromAmount(
                                        amt,
                                        metrics.feePreTax,
                                        metrics.taxRatePct
                                      )
                                    )
                                  );
                                }
                              }
                            }}
                            onBlur={() => {
                              if (serviceTaxOverride.trim() === '') {
                                setServiceTaxOverride('');
                                return;
                              }
                              const parsed = parseVnIntegerInput(serviceTaxOverride, -1, 0);
                              if (parsed < 0) {
                                setServiceTaxOverride('');
                              } else {
                                setServiceTaxOverride(formatQtyVN(parsed));
                              }
                            }}
                            placeholder="Tự tính"
                            className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-semibold tabular-nums text-right"
                          />
                        </div>
                      </div>
                      <div className="flex items-end pb-1 text-[11px] text-slate-600 tabular-nums">
                        <span>
                          Đơn giá trước thuế:{' '}
                          <strong className="text-slate-900">
                            {formatVND(metrics.feePreTax)}
                          </strong>{' '}
                          ({formatVND(metrics.unitFeePreTax)} × {formatQtyVN(parsedServiceQty)}) · Sau thuế {metrics.taxRatePct}%:{' '}
                          <strong className="text-[#005aab]">
                            {formatVND(metrics.serviceAfterTax)}
                          </strong>
                        </span>
                      </div>

                      <div className="sm:col-span-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowExtraContractFields((v) => !v)}
                          className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                        >
                          {showExtraContractFields
                            ? '− Thu gọn thông tin bổ sung (Ngân hàng, ĐKDN, Đối tượng, Đầu mối Mục V)'
                            : '+ Mở thêm thông tin Mẫu VNPT (Ngân hàng, ĐKDN, Đối tượng, Đầu mối Mục V)'}
                        </button>
                      </div>
                    </>
                  )}

                  {/* Extra VNPT Fields: Full block when expanded in All mode, OR only template-required missing fields in Missing-Only mode */}
                  {(!showMissingOnly
                    ? showExtraContractFields
                    : shouldShowField('businessLicenseNo') ||
                      shouldShowField('authorizationDoc') ||
                      shouldShowField('customerWebsite') ||
                      shouldShowField('customerBankAccount') ||
                      shouldShowField('customerBankName')) && (
                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200">
                      {!showMissingOnly && (
                        <>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Đối tượng KH (BM 01)
                            </label>
                            <select
                              value={customerCategory}
                              onChange={(e) =>
                                setCustomerCategory(
                                  e.target.value as 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL'
                                )
                              }
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs"
                            >
                              <option value="INDIVIDUAL_IN_ORG">Cá nhân thuộc tổ chức - DN</option>
                              <option value="ORG">Tổ chức / Doanh nghiệp</option>
                              <option value="INDIVIDUAL">Cá nhân riêng lẻ</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Hình thức cung cấp (BM 01)
                            </label>
                            <select
                              value={registrationType}
                              onChange={(e) => setRegistrationType(e.target.value as 'NEW' | 'RENEW')}
                              className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs"
                            >
                              <option value="NEW">Cấp mới</option>
                              <option value="RENEW">Gia hạn</option>
                            </select>
                          </div>
                        </>
                      )}
                      {shouldShowField('businessLicenseNo') && (
                        <div>
                          <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Số ĐKDN / ĐKHKD / QĐ thành lập</span>
                            {isFieldJustFilled('businessLicenseNo') && (
                              <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                            )}
                          </label>
                          <input
                            type="text"
                            value={businessLicenseNo}
                            onChange={(e) => setBusinessLicenseNo(e.target.value)}
                            placeholder="2200822628"
                            className={`w-full h-8 px-2.5 rounded-md border text-xs font-mono ${
                              isFieldJustFilled('businessLicenseNo')
                                ? 'border-emerald-400 bg-emerald-50/40'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </div>
                      )}
                      {shouldShowField('authorizationDoc') && (
                        <div>
                          <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Giấy ủy quyền số (nếu có)</span>
                            {isFieldJustFilled('authorizationDoc') && (
                              <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                            )}
                          </label>
                          <input
                            type="text"
                            value={authorizationDoc}
                            onChange={(e) => setAuthorizationDoc(e.target.value)}
                            placeholder="Số GUQ"
                            className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                              isFieldJustFilled('authorizationDoc')
                                ? 'border-emerald-400 bg-emerald-50/40'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </div>
                      )}
                      {shouldShowField('customerWebsite') && (
                        <div>
                          <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Website Bên A</span>
                            {isFieldJustFilled('customerWebsite') && (
                              <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                            )}
                          </label>
                          <input
                            type="text"
                            value={customerWebsite}
                            onChange={(e) => setCustomerWebsite(e.target.value)}
                            placeholder="https://congty.vn"
                            className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                              isFieldJustFilled('customerWebsite')
                                ? 'border-emerald-400 bg-emerald-50/40'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </div>
                      )}
                      {shouldShowField('customerBankAccount') && (
                        <div>
                          <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Số tài khoản Bên A</span>
                            {isFieldJustFilled('customerBankAccount') && (
                              <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                            )}
                          </label>
                          <input
                            type="text"
                            value={customerBankAccount}
                            onChange={(e) => setCustomerBankAccount(e.target.value)}
                            placeholder="Số TK ngân hàng KH"
                            className={`w-full h-8 px-2.5 rounded-md border text-xs font-mono ${
                              isFieldJustFilled('customerBankAccount')
                                ? 'border-emerald-400 bg-emerald-50/40'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </div>
                      )}
                      {shouldShowField('customerBankName') && (
                        <div className="sm:col-span-2">
                          <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                            <span>Tại Ngân hàng</span>
                            {isFieldJustFilled('customerBankName') && (
                              <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                            )}
                          </label>
                          <input
                            type="text"
                            value={customerBankName}
                            onChange={(e) => setCustomerBankName(e.target.value)}
                            placeholder="VD: Vietcombank Cần Thơ"
                            className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                              isFieldJustFilled('customerBankName')
                                ? 'border-emerald-400 bg-emerald-50/40'
                                : 'border-slate-300 bg-white'
                            }`}
                          />
                        </div>
                      )}
                      {!showMissingOnly && (
                        <>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Đầu mối bàn giao Mục V (nếu khác ĐD)
                            </label>
                            <input
                              type="text"
                              value={handoverContactName}
                              onChange={(e) => setHandoverContactName(e.target.value)}
                              placeholder="Bỏ trống = lấy theo Người đại diện"
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Chức vụ đầu mối bàn giao
                            </label>
                            <input
                              type="text"
                              value={handoverContactTitle}
                              onChange={(e) => setHandoverContactTitle(e.target.value)}
                              placeholder="Bỏ trống = lấy theo chức vụ ĐD"
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              SĐT đầu mối bàn giao
                            </label>
                            <input
                              type="text"
                              value={handoverContactPhone}
                              onChange={(e) => setHandoverContactPhone(e.target.value)}
                              placeholder="Bỏ trống = lấy SĐT khách hàng"
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Email đầu mối bàn giao
                            </label>
                            <input
                              type="email"
                              value={handoverContactEmail}
                              onChange={(e) => setHandoverContactEmail(e.target.value)}
                              placeholder="Bỏ trống = lấy Email khách hàng"
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Số CCCD đầu mối bàn giao
                            </label>
                            <input
                              type="text"
                              value={handoverContactIdCard}
                              onChange={(e) => setHandoverContactIdCard(e.target.value)}
                              placeholder="Bỏ trống = lấy CCCD người ĐD"
                              className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono tabular-nums"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Ngày cấp CCCD đầu mối
                            </label>
                            <DateTextWithPicker
                              value={handoverContactIdDate}
                              onChange={setHandoverContactIdDate}
                              ariaLabel="Ngày cấp CCCD đầu mối bàn giao"
                              inputClassName="h-8 text-xs rounded-md"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {templateKind === 'HANDOVER' && shouldShowField('handoverNote') && (
                  <div>
                    <label className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-600 mb-1">
                      <span>Ghi chú nghiệm thu kỹ thuật</span>
                      {isFieldJustFilled('handoverNote') && (
                        <span className="text-[10px] font-bold text-emerald-600">✓ Đã điền</span>
                      )}
                    </label>
                    <input
                      type="text"
                      value={handoverNote}
                      onChange={(e) => setHandoverNote(e.target.value)}
                      className={`w-full h-8 px-2.5 rounded-md border text-xs ${
                        isFieldJustFilled('handoverNote')
                          ? 'border-emerald-400 bg-emerald-50/40'
                          : 'border-slate-300 bg-white'
                      }`}
                    />
                  </div>
                )}

                {(() => {
                  const visibleDynamicFields = showMissingOnly
                    ? dynamicVariableFields.filter((f) => shouldShowField(`dyn:${f.key}`))
                    : dynamicVariableFields;
                  if (visibleDynamicFields.length === 0 && showMissingOnly) return null;
                  if (dynamicVariableFields.length === 0) return null;
                  return (
                    <div className="p-2.5 rounded-lg bg-white border border-indigo-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-bold text-indigo-950 flex items-center gap-1.5">
                          <FileSignature className="w-3.5 h-3.5 text-indigo-600" />
                          <span>
                            {templateKind === 'LIQUIDATION'
                              ? 'Thông tin Biên bản thanh lý & biến tùy chỉnh'
                              : templateKind === 'HANDOVER'
                                ? 'Biến động Biên bản bàn giao CA & biến tùy chỉnh'
                                : 'Biến động trong mẫu Word & biến tùy chỉnh'}
                          </span>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {visibleDynamicFields.map((field) => {
                          const dynKey = `dyn:${field.key}`;
                          const justFilled = isFieldJustFilled(dynKey);
                          return (
                            <div key={field.key}>
                              <label className="flex items-center justify-between gap-1 text-[10.5px] font-semibold text-slate-700 mb-0.5">
                                <span className="truncate flex items-center gap-1">
                                  <span>{field.label}</span>
                                  {justFilled && (
                                    <span className="text-[9.5px] font-bold text-emerald-600 shrink-0">
                                      ✓
                                    </span>
                                  )}
                                </span>
                                <code className="text-[10px] font-mono text-[#005aab] shrink-0">
                                  {`{${field.key}}`}
                                </code>
                              </label>
                              <input
                                type="text"
                                value={customMergeVars[field.key] ?? ''}
                                onChange={(e) =>
                                  setCustomMergeVars((prev) => ({
                                    ...prev,
                                    [field.key]: e.target.value,
                                  }))
                                }
                                placeholder={field.placeholder}
                                className={`w-full h-7 px-2 rounded-md border text-xs ${
                                  justFilled
                                    ? 'border-emerald-400 bg-emerald-50/40'
                                    : 'border-slate-300 bg-white'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {!showMissingOnly && (
                        <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-1.5">
                          <input
                            type="text"
                            value={newVarKey}
                            onChange={(e) => setNewVarKey(e.target.value.replace(/[{}]/g, ''))}
                            placeholder="Tên biến thêm (vd: ma_pin)"
                            className="w-36 h-7 px-2 rounded-md border border-slate-300 bg-slate-50 text-[11px] font-mono"
                          />
                          <input
                            type="text"
                            value={newVarValue}
                            onChange={(e) => setNewVarValue(e.target.value)}
                            placeholder="Giá trị biến..."
                            className="flex-1 min-w-[120px] h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const k = newVarKey.trim();
                              if (!k) return;
                              setCustomMergeVars((prev) => ({ ...prev, [k]: newVarValue.trim() }));
                              setNewVarKey('');
                              setNewVarValue('');
                            }}
                            className="h-7 px-2.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Thêm biến</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Right: Authentic Live Word Document Preview OR Structured Summary */}
              <div className="lg:col-span-5 rounded-xl bg-white border border-slate-300 text-slate-900 flex flex-col overflow-hidden text-xs leading-relaxed">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setRightPreviewMode('word')}
                      className={`h-6 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                        rightPreviewMode === 'word'
                          ? 'bg-white text-[#005aab] shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <Eye className="w-3 h-3" />
                      <span>Xem bản Word gốc</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRightPreviewMode('summary')}
                      className={`h-6 px-2 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                        rightPreviewMode === 'summary'
                          ? 'bg-white text-[#005aab] shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <FileText className="w-3 h-3" />
                      <span>Tóm tắt</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={openingCurrentWordEditor}
                    onClick={() => void handleOpenCurrentTemplateInWordEditor()}
                    className="h-6 px-2 rounded-md bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005aab] text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    title="Mở toàn màn hình để quét chọn / bấm đúp đặt biến trực tiếp trên bản Word"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Sửa trực tiếp</span>
                  </button>
                </div>

                {rightPreviewMode === 'word' ? (
                  <div
                    className={`flex-1 flex flex-col bg-slate-200/70 min-h-[420px] ${
                      isModalFullscreen ? 'max-h-[calc(100vh-180px)]' : 'max-h-[580px]'
                    } relative`}
                  >
                    <style>{`
                      .vnpt-modal-word-preview .docx-wrapper {
                        background: transparent !important;
                        padding: 8px !important;
                        display: flex !important;
                        flex-direction: column !important;
                        align-items: center !important;
                        gap: 10px !important;
                      }
                      .vnpt-modal-word-preview .docx-wrapper > section.docx {
                        box-shadow: 0 2px 10px rgba(15, 23, 42, 0.14) !important;
                        margin-bottom: 0 !important;
                        background: #ffffff !important;
                        overflow-y: visible !important;
                        height: auto !important;
                        cursor: pointer !important;
                        transition: outline-color 0.15s ease;
                      }
                      .vnpt-modal-word-preview .docx-wrapper > section.docx:hover {
                        outline: 2px solid rgba(0, 90, 171, 0.35);
                      }
                    `}</style>
                    {wordPreviewLoading && (
                      <div className="absolute top-2 right-2 z-10 px-2 py-1 rounded bg-white/95 border border-slate-200 shadow-xs text-[10.5px] font-semibold text-[#005aab] inline-flex items-center gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Đang cập nhật bản Word...</span>
                      </div>
                    )}
                    {wordPreviewError && (
                      <div className="m-3 p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
                        {wordPreviewError}
                      </div>
                    )}
                    <div
                      ref={wordPreviewScrollRef}
                      className="flex-1 overflow-y-auto overflow-x-hidden p-1.5 vnpt-modal-word-preview"
                    >
                      {isSelectedPdfOverlay &&
                      selectedCustomTemplate &&
                      activePdfOverlayDoc?.templateId === selectedCustomTemplate.id ? (
                        <PdfOverlayCanvas
                          pages={activePdfOverlayDoc.extracted.pages.filter(
                            (p) => !excludedPageIndices.includes(p.pageIndex)
                          )}
                          fields={selectedCustomTemplate.pdfOverlayFields || []}
                          dataMap={buildWordMergeData(
                            activeRecord,
                            targetProfile,
                            targetUsername,
                            formValues,
                            customMergeVars
                          )}
                          editable={false}
                          zoom={wordPreviewAutoZoom}
                          onPageDoubleClick={(origIdx, dispIdx, clientX, clientY) => {
                            const visibleCount = activePdfOverlayDoc.extracted.pages.filter(
                              (p) => !excludedPageIndices.includes(p.pageIndex)
                            ).length;
                            setPageContextMenu({
                              displayIndex: dispIdx,
                              originalPageIndex: origIdx,
                              totalVisiblePages: visibleCount,
                              x: clientX,
                              y: clientY,
                            });
                          }}
                        />
                      ) : (
                        <div
                          ref={wordPreviewHostRef}
                          onDoubleClick={handleWordPreviewDoubleClick}
                          style={{ zoom: wordPreviewAutoZoom }}
                        />
                      )}
                    </div>
                    <div className="px-3 py-1.5 bg-white border-t border-slate-200 text-[10.5px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="truncate">
                          Tên lưu:{' '}
                          <strong className="font-mono text-slate-700">
                            {formatGeneratedContractName(
                              documentDateISO || activeRecord.contractDate,
                              customerName || activeRecord.customerName
                            )}
                          </strong>
                        </span>
                        {excludedPageIndices.length > 0 ? (
                          <button
                            type="button"
                            onClick={handleRestoreAllPages}
                            className="shrink-0 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                            title="Khôi phục lại tất cả các trang đã xóa"
                          >
                            <RotateCcw className="w-2.5 h-2.5" />
                            <span>Đã xóa {excludedPageIndices.length} trang · Khôi phục</span>
                          </button>
                        ) : (
                          <span className="hidden xl:inline text-[10px] text-slate-400 shrink-0">
                            · Nhấp đúp vào trang để xóa trang thừa
                          </span>
                        )}
                      </div>
                      <span className="shrink-0 text-[#005aab] font-semibold tabular-nums">
                        {TEMPLATE_LABELS[templateKind].shortTitle}
                        {wordPreviewPageCount > 0 ? ` · ${wordPreviewPageCount} trang` : ''}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 space-y-3">
                    <div className="border-b border-slate-200 pb-2 text-center">
                      <div className="text-[10px] font-bold text-[#005aab] uppercase">{unitHeader}</div>
                      <div className="text-xs font-extrabold uppercase mt-1">
                        {TEMPLATE_LABELS[templateKind].title}
                      </div>
                      <div className="text-[10.5px] text-slate-500 tabular-nums">
                        Số: {formValues.documentNumber} · {formatDateVN(documentDateISO)}
                      </div>
                    </div>

                    {selectedCustomTemplate && (
                      <div className="p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 space-y-0.5">
                        <div className="font-bold">
                          Đang dùng mẫu riêng: {selectedCustomTemplate.name}
                        </div>
                        <div className="text-[10.5px] text-emerald-700">
                          Giữ nguyên 100% logo, bảng biểu, điều khoản &amp; chữ ký gốc từ file{' '}
                          <span className="font-mono">{selectedCustomTemplate.fileName}</span>.
                        </div>
                      </div>
                    )}

                    <div className="space-y-1 text-[11px]">
                      <div>
                        <span className="text-slate-500">Bên A: </span>
                        <strong className="uppercase">{customerName || '—'}</strong>
                      </div>
                      <div>
                        <span className="text-slate-500">MST/CCCD: </span>
                        <strong className="font-mono">{taxId || '—'}</strong>
                      </div>
                      {customerAddress && (
                        <div>
                          <span className="text-slate-500">Địa chỉ: </span>
                          <span>{customerAddress}</span>
                        </div>
                      )}
                      {representativeName && (
                        <div>
                          <span className="text-slate-500">Đại diện: </span>
                          <span>
                            {representativeName}
                            {representativeTitle ? ` (${representativeTitle})` : ''}
                          </span>
                        </div>
                      )}
                      {representativeIdCard && (
                        <div>
                          <span className="text-slate-500">CCCD ĐD: </span>
                          <span className="font-mono">{representativeIdCard}</span>
                          {representativeIdDate && (
                            <span>
                              {' '}
                              (Cấp:{' '}
                              {/^\d{4}-\d{2}-\d{2}$/.test(representativeIdDate)
                                ? formatDateVN(representativeIdDate)
                                : representativeIdDate}
                              {representativeIdPlace ? ` · ${representativeIdPlace}` : ''})
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1 text-[11px] tabular-nums">
                      <div className="font-bold text-slate-800">
                        {services.length > 0 ? services.join(', ') : 'Dịch vụ VNPT'}
                        {parsedServiceQty > 1 ? ` × ${parsedServiceQty}` : ''}
                      </div>
                      {activeRecord.packageName && (
                        <div className="text-slate-600">Gói: {activeRecord.packageName}</div>
                      )}
                      {parsedServiceQty > 1 && (
                        <div className="text-slate-600">
                          Đơn giá trước thuế: {formatVND(Math.round(metrics.feePreTax / parsedServiceQty))} × {parsedServiceQty}
                        </div>
                      )}
                      <div className="text-slate-600">
                        Mã TB: <span className="font-mono">{activeRecord.subscriberCode || '—'}</span> · Mã TT:{' '}
                        <span className="font-mono">{activeRecord.paymentCode || '—'}</span>
                      </div>
                      {renewalInfo?.hasCycle && (
                        <div className="text-slate-600">
                          Chu kỳ: {activeRecord.cycleMonths} tháng (đến {renewalInfo.expiryVN})
                        </div>
                      )}
                      <div className="pt-1.5 border-t border-slate-200 flex items-center justify-between font-bold text-[#005aab]">
                        <span>Tổng giá trị (đã VAT {metrics.taxRatePct}%):</span>
                        <span>{formatVND(metrics.feeAfterTax)}</span>
                      </div>
                      <div className="text-[10px] italic text-slate-600">
                        {numberToVietnameseCurrencyWords(metrics.feeAfterTax)}
                      </div>
                    </div>

                    <div className="text-[10.5px] text-slate-500">
                      File <strong>.docx</strong> sẽ tải xuống và tự động lưu vào menu{' '}
                      <strong className="text-[#005aab]">Hợp đồng đã tạo</strong> với tên:{' '}
                      <span className="font-mono text-slate-700">
                        {formatGeneratedContractName(
                          documentDateISO || activeRecord.contractDate,
                          customerName || activeRecord.customerName
                        )}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          /* TAB 2: Manage Per-Service Custom VNPT Templates & Placeholder Dictionary */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Upload + Saved Templates List */}
            <div className="lg:col-span-6 space-y-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <FileUp className="w-4 h-4 text-[#005aab]" />
                    <span>Tải lên mẫu Hợp đồng / Biên bản chuẩn VNPT (.docx)</span>
                  </h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Gắn cho dịch vụ
                    </label>
                    <select
                      value={uploadServiceName}
                      onChange={(e) => setUploadServiceName(e.target.value)}
                      className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs"
                    >
                      <option value="ALL">Tất cả dịch vụ (Mẫu dùng chung)</option>
                      {selectableServiceNames.map((svc) => (
                        <option key={svc} value={svc}>
                          {svc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Loại hồ sơ
                    </label>
                    <select
                      value={uploadDocKind}
                      onChange={(e) => setUploadDocKind(e.target.value as WordTemplateKind)}
                      className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs"
                    >
                      <option value="CONTRACT">Hợp đồng cung cấp dịch vụ</option>
                      <option value="HANDOVER">Biên bản bàn giao &amp; nghiệm thu</option>
                      <option value="LIQUIDATION">Biên bản thanh lý hợp đồng</option>
                      <option value="APPENDIX">Phụ lục gia hạn / điều chỉnh</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tên gọi mẫu (tùy chọn)
                  </label>
                  <input
                    type="text"
                    value={uploadTemplateName}
                    onChange={(e) => setUploadTemplateName(e.target.value)}
                    placeholder={`VD: Hợp đồng ${
                      uploadServiceName !== 'ALL' ? uploadServiceName : 'VNPT-CA'
                    } chuẩn 2026`}
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept=".docx,.doc,.pdf,.txt,.md,.html,.htm,.rtf,.xlsx,.xls,.csv,image/*,.jpg,.jpeg,.png,.webp,.heic,.heif"
                  onChange={(e) => void handleUploadTemplateFile(e)}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingTemplate}
                    onClick={() => {
                      pendingUploadModeRef.current = 'DIRECT';
                      fileInputRef.current?.click();
                    }}
                    className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    title="Lưu nguyên bản file mẫu có sẵn biến vào kho mà không qua AI"
                  >
                    {uploadingTemplate && pendingUploadModeRef.current === 'DIRECT' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileUp className="w-4 h-4" />
                    )}
                    <span>Upload trực tiếp (Giữ nguyên)</span>
                  </button>

                  <button
                    type="button"
                    disabled={uploadingTemplate}
                    onClick={() => {
                      pendingUploadModeRef.current = 'AI_EDIT';
                      fileInputRef.current?.click();
                    }}
                    className="h-9 px-3.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    title="Mở bản Word đầy đủ nguyên gốc & nhờ AI quét gợi ý gắn biến"
                  >
                    {uploadingTemplate && pendingUploadModeRef.current === 'AI_EDIT' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>Tải lên &amp; AI chỉnh sửa biến</span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingStarter}
                    onClick={() => void handleDownloadStarterDocx()}
                    className="h-9 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {downloadingStarter ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5 text-[#005aab]" />
                    )}
                    <span>Tải file mẫu có sẵn biến trộn</span>
                  </button>
                </div>

                {uploadError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{uploadError}</span>
                  </div>
                )}

                <p className="text-[11px] text-slate-500 leading-relaxed">
                  File mẫu được lưu an toàn trực tiếp trên trình duyệt của bạn (tối đa 15 MB/file), giữ nguyên 100% logo VNPT, bảng biểu, font chữ và điều khoản gốc. Hỗ trợ cả dạng{' '}
                  <code className="font-mono font-semibold text-slate-700">{'{ten_khach_hang}'}</code> và{' '}
                  <code className="font-mono font-semibold text-slate-700">{'{{ten_khach_hang}}'}</code>.
                </p>
              </div>

              {/* Saved Templates List */}
              <div className="p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">
                    Danh sách mẫu VNPT đã lưu ({customTemplates.length})
                  </h4>
                </div>

                {customTemplates.length === 0 ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    Chưa có mẫu riêng nào. Hãy chọn dịch vụ ở trên và tải file Word chuẩn VNPT (.docx) của bạn lên.
                  </div>
                ) : (
                  <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {customTemplates.map((tpl) => {
                      const recognizedCount = tpl.detectedTags.filter((tag) =>
                        ALL_KNOWN_MERGE_TAGS.has(tag)
                      ).length;
                      return (
                        <div
                          key={tpl.id}
                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                <span className="truncate">{tpl.name}</span>
                                {tpl.templateFormat === 'PDF_OVERLAY' && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                    PDF Nguyên Bản
                                  </span>
                                )}
                              </div>
                              <div className="text-[10.5px] text-slate-500 truncate">
                                {tpl.fileName} · {formatBytesReadable(tpl.sizeBytes)}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
                              <button
                                type="button"
                                onClick={() => void handleOpenWordEditorForSaved(tpl)}
                                className="h-7 px-2 rounded bg-white hover:bg-blue-50 text-[#005aab] border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                title="Hiện file mẫu dạng Word để sửa & gắn biến trực tiếp"
                              >
                                <Sparkles className="w-3 h-3" />
                                <span>Sửa Word &amp; biến</span>
                              </button>
                              {!tpl.isDefault && (
                                <button
                                  type="button"
                                  onClick={() => void handleSetTemplateDefault(tpl)}
                                  className="h-7 px-2 rounded bg-white hover:bg-amber-50 text-amber-700 border border-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  title="Đặt làm mặc định cho dịch vụ"
                                >
                                  <Star className="w-3 h-3" />
                                  <span>Mặc định</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setTemplateKind(tpl.docKind);
                                  setSelectedCustomTemplateId(tpl.id);
                                  setActiveTab('export');
                                }}
                                className="h-7 px-2.5 rounded bg-white hover:bg-blue-50 text-[#005aab] border border-blue-200 text-[11px] font-semibold cursor-pointer"
                              >
                                Dùng ngay
                              </button>
                              {confirmDeleteId === tpl.id ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteTemplate(tpl)}
                                    className="h-7 px-2 rounded bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Xóa hẳn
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
                                  className="w-7 h-7 rounded bg-white hover:bg-red-50 text-slate-400 hover:text-red-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#005aab] border border-blue-200 font-semibold">
                              {tpl.serviceName === 'ALL' ? 'Mọi dịch vụ' : tpl.serviceName}
                            </span>
                            <span className="px-1.5 py-0.5 rounded bg-white text-slate-700 border border-slate-200 font-medium">
                              {TEMPLATE_LABELS[tpl.docKind].shortTitle}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded border font-medium tabular-nums ${
                                recognizedCount > 0
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-amber-50 text-amber-700 border-amber-200'
                              }`}
                            >
                              {recognizedCount > 0
                                ? `Nhận diện ${recognizedCount}/${tpl.detectedTags.length} biến chuẩn`
                                : 'Chưa phát hiện biến trộn'}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Right: 1-Click Copy Variable Dictionary */}
            <div className="lg:col-span-6 p-3.5 rounded-xl bg-white border border-slate-200 space-y-2.5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-bold text-slate-900">
                    Bảng biến trộn dữ liệu (bấm để sao chép dán vào Word)
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Mở mẫu Word chuẩn VNPT của bạn và dán các mã bên dưới vào vị trí cần điền tự động.
                  </p>
                </div>
                <input
                  type="text"
                  value={tagFilter}
                  onChange={(e) => setTagFilter(e.target.value)}
                  placeholder="Tìm biến (vd: mst, dia_chi...)"
                  className="h-7 px-2.5 rounded-md border border-slate-300 bg-slate-50 text-xs w-full sm:w-44"
                />
              </div>

              <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                {filteredTagGroups.map((group) => (
                  <div key={group.groupTitle} className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#005aab] uppercase tracking-wide sticky top-0 bg-white py-0.5">
                      {group.groupTitle}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {group.items.map((item) => {
                        const isCopied = copiedTag === item.tag;
                        return (
                          <button
                            key={item.tag}
                            type="button"
                            onClick={() => void handleCopyTag(item.tag)}
                            className={`p-2 rounded-lg border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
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
                            <span className="shrink-0 text-slate-400">
                              {isCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      <AiTemplateAutoTagModal
        isOpen={Boolean(editingWordTplSource)}
        onClose={() => setEditingWordTplSource(null)}
        templateSource={editingWordTplSource}
        ownerUsername={targetUsername}
        services={availableServices}
        onSavedTemplate={async (savedMeta, appliedCount) => {
          await reloadTemplates(services, templateKind, savedMeta.id);
          onTemplateLibraryChanged?.();
          showToast(
            `Đã cập nhật ${appliedCount} vị trí biến cho mẫu "${savedMeta.name}" (${savedMeta.detectedTags.length} biến).`,
            'success'
          );
        }}
        showToast={showToast}
      />

      <ContractPageActionMenu
        menu={pageContextMenu}
        deletedCount={excludedPageIndices.length}
        onDeletePage={handleDeleteContractPage}
        onRestoreAllPages={handleRestoreAllPages}
        onClose={() => setPageContextMenu(null)}
      />
    </div>
  );
};
