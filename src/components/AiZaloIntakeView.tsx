import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Briefcase,
  Building2,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  ClipboardPaste,
  Contact,
  FilePlus2,
  FileSearch,
  FileSignature,
  FileUp,
  ImagePlus,
  Landmark,
  Loader2,
  MessageCircle,
  MessageSquareText,
  Mic,
  MicOff,
  Palette,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  UserCheck,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import {
  ContractRecord,
  CustomerDirectoryItem,
  PairedTelegramChatEntry,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import {
  DEFAULT_TAX_RATE_PCT,
  buildCustomerDirectory,
  computeTaxRatePctFromAmount,
  formatQtyVN,
  formatVND,
  getTodayISODate,
  parseVnIntegerInput,
  resolveTaxRatePct,
  suggestNextContractNumber,
} from '../utils/formatters';
import { ParsedZaloMessageData, parseZaloMessageWithAi } from '../utils/aiZaloParser';
import {
  TaxLookupResult,
  TaxMatchCheckResult,
  isEnterpriseTaxIdFormat,
  lookupEnterpriseByTaxId,
  verifySingleTaxMatch,
} from '../utils/taxLookup';
import { QuoteTemplateMeta, collectSuggestedPackages } from '../utils/quoteStore';
import { CustomWordTemplateMeta } from '../utils/wordTemplateStore';
import { GeneratedContractMeta } from '../utils/generatedContractStore';
import { prepareFileForOcr } from '../utils/ocr';
import { AiQuotePlanOption } from '../utils/aiWorkspaceTools';
import { TelegramInboxItem, fetchTelegramBotStatus } from '../utils/telegramBotApi';
import { AiAuditPanel } from './AiAuditPanel';
import { AiAnalyticsQaPanel } from './AiAnalyticsQaPanel';
import {
  AiOldContractImportPanel,
  OldContractImportDraft,
} from './AiOldContractImportPanel';
import { AiOutreachWriterPanel } from './AiOutreachWriterPanel';
import { AiSmartQuotePanel } from './AiSmartQuotePanel';
import { AiBankReconcilePanel } from './AiBankReconcilePanel';
import { AiExecutiveBriefPanel } from './AiExecutiveBriefPanel';
import { AiTemplateBuilderPanel } from './AiTemplateBuilderPanel';
import { AiIndustryProposalPanel } from './AiIndustryProposalPanel';
import { AiRfqChecklistPanel } from './AiRfqChecklistPanel';
import { AiTelegramBotPanel } from './AiTelegramBotPanel';
import {
  AiTaxCrossCheckPanel,
  ApplyTaxFixOutcome,
  ApplyTaxFixPayload,
} from './AiTaxCrossCheckPanel';
import { AiPosterStudioPanel } from './AiPosterStudioPanel';
import { AiVoiceAssistantPanel } from './AiVoiceAssistantPanel';
import { requestAiVoiceTranscribe } from '../utils/aiMultimodalApi';

export type AiHubTab =
  | 'zalo'
  | 'telegram'
  | 'posterStudio'
  | 'voiceHub'
  | 'templateBuilder'
  | 'taxCheck'
  | 'industryProposal'
  | 'rfqChecklist'
  | 'quoteAdvisor'
  | 'outreach'
  | 'reconcile'
  | 'audit'
  | 'qa'
  | 'kpiPlan'
  | 'importDoc';

export interface AiIntakeFormDraft {
  zaloRawText: string;
  aiSummaryNote: string;
  customerMatchMode: 'NONE' | 'EXISTING' | 'NEW_TAX_FOUND' | 'NEW_MANUAL';
  existingContractCount: number;
  taxId: string;
  customerName: string;
  customerAddress: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdCard: string;
  representativeIdDate: string;
  representativeIdPlace: string;
  customerPhone: string;
  customerEmail: string;
  customerCategory: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  handoverContactName: string;
  handoverContactTitle: string;
  handoverContactIdCard: string;
  handoverContactIdDate: string;
  handoverContactPhone: string;
  handoverContactEmail: string;
  services: string[];
  registrationType: 'NEW' | 'RENEW';
  packageName: string;
  cycleMonths: string;
  serviceQty: string;
  feePreTax: string;
  taxRatePct: string;
  serviceTaxOverride: string;
  equipmentFee: string;
  equipmentQty: string;
  contractDate: string;
  contractNumber: string;
  note: string;
  saveToCustomerDirectory: boolean;
}

interface AiZaloIntakeViewProps {
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  generatedContracts: GeneratedContractMeta[];
  services: string[];
  quotes: QuoteTemplateMeta[];
  wordTemplates?: CustomWordTemplateMeta[];
  ownerUsername: string;
  isAdminUser?: boolean;
  initialTab?: AiHubTab;
  initialTabRequestKey?: number;
  initialTelegramItemId?: string;
  savedPairedTelegramChats?: PairedTelegramChatEntry[];
  onSavePairedTelegramChats?: (chats: PairedTelegramChatEntry[]) => Promise<void> | void;
  lockedPeriods: Record<string, boolean>;
  selectedPeriod: string;
  monthlyTarget: number;
  senderName: string;
  senderPhone?: string;
  unitName?: string;
  onBackToRecords: () => void;
  onQuickAddService: (serviceName: string) => Promise<string | void> | string | void;
  onCreateWorkRecord: (
    draft: AiIntakeFormDraft,
    options: { openWordExportAfterSave: boolean; openFullModal: boolean }
  ) => Promise<void> | void;
  onExportContractOnly: (draft: AiIntakeFormDraft) => Promise<void> | void;
  onEditRecord: (record: ContractRecord) => void;
  onExportWordRecord: (record: ContractRecord) => void;
  onSyncRecordFromDirectory: (
    record: ContractRecord,
    dir: CustomerDirectoryItem
  ) => Promise<void>;
  onBulkSyncFromDirectory: (
    items: Array<{ record: ContractRecord; dir: CustomerDirectoryItem }>
  ) => Promise<void>;
  onSaveCustomerFromOldDoc: (draft: OldContractImportDraft) => Promise<void>;
  onImportOldContractRecord: (
    draft: OldContractImportDraft,
    options: { openFullModal: boolean }
  ) => Promise<void>;
  onBulkMarkPaid: (
    updates: Array<{ recordId: string; paymentDate: string }>
  ) => Promise<void>;
  onCreateUpsellRecord: (params: {
    baseRecord: ContractRecord;
    serviceName: string;
    packageName?: string;
    feePreTax?: number;
    registrationType: 'NEW' | 'RENEW';
  }) => void;
  onApplyAiQuotePlan: (params: {
    plan: AiQuotePlanOption;
    customer?: CustomerDirectoryItem | null;
    customerNameInput: string;
    taxIdInput: string;
    openWordExportAfterSave: boolean;
  }) => Promise<void> | void;
  onRefreshWordTemplates: () => Promise<void> | void;
  onOpenTemplatesLibrary: () => void;
  onApplyTaxFix: (payload: ApplyTaxFixPayload) => Promise<ApplyTaxFixOutcome>;
  showToast: (msg: string, type?: ToastType) => void;
}

const SAMPLE_ZALO_MESSAGES = [
  {
    label: 'Cấp mới Chữ ký số 3 năm',
    text: 'Anh ơi làm giúp em 1 chữ ký số VNPT-CA cấp mới gói 3 năm kèm Token cho MST 1801234567 nhé. Liên hệ đầu mối chị Lan 0912345678.',
  },
  {
    label: 'Gia hạn Hóa đơn điện tử',
    text: 'MST 1809876543 bên anh sắp hết hạn hóa đơn điện tử VNPT-Invoice, gia hạn giúp anh gói 1.000 số nhé, xuất hóa đơn gửi về ketoan@congty.vn.',
  },
  {
    label: 'Cấp mới Biên lai điện tử',
    text: 'Bên trường mình MST 1801122334 cần đăng ký mới dịch vụ Biên lai điện tử gói 500 biên lai, chu kỳ 12 tháng. Đầu mối thầy Hùng 0988776655.',
  },
];

function createEmptyDraft(defaultService = ''): AiIntakeFormDraft {
  return {
    zaloRawText: '',
    aiSummaryNote: '',
    customerMatchMode: 'NONE',
    existingContractCount: 0,
    taxId: '',
    customerName: '',
    customerAddress: '',
    representativeName: '',
    representativeTitle: '',
    representativeIdCard: '',
    representativeIdDate: '',
    representativeIdPlace: '',
    customerPhone: '',
    customerEmail: '',
    customerCategory: 'INDIVIDUAL_IN_ORG',
    handoverContactName: '',
    handoverContactTitle: '',
    handoverContactIdCard: '',
    handoverContactIdDate: '',
    handoverContactPhone: '',
    handoverContactEmail: '',
    services: defaultService ? [defaultService] : [],
    registrationType: 'NEW',
    packageName: '',
    cycleMonths: '12',
    serviceQty: '1',
    feePreTax: '0',
    taxRatePct: '8',
    serviceTaxOverride: '',
    equipmentFee: '0',
    equipmentQty: '0',
    contractDate: getTodayISODate(),
    contractNumber: '',
    note: '',
    saveToCustomerDirectory: true,
  };
}

function normalizeTaxCompare(val?: string): string {
  return String(val || '')
    .replace(/^mst[:\s]*/i, '')
    .replace(/[\s-]+/g, '')
    .trim()
    .toLowerCase();
}

export const AiZaloIntakeView: React.FC<AiZaloIntakeViewProps> = ({
  records,
  savedCustomers,
  generatedContracts,
  services,
  quotes,
  wordTemplates = [],
  ownerUsername,
  isAdminUser = false,
  initialTab = 'zalo',
  initialTabRequestKey = 0,
  initialTelegramItemId = '',
  savedPairedTelegramChats = [],
  onSavePairedTelegramChats,
  lockedPeriods,
  selectedPeriod,
  monthlyTarget,
  senderName,
  senderPhone = '',
  unitName = '',
  onBackToRecords,
  onQuickAddService,
  onCreateWorkRecord,
  onExportContractOnly,
  onEditRecord,
  onExportWordRecord,
  onSyncRecordFromDirectory,
  onBulkSyncFromDirectory,
  onSaveCustomerFromOldDoc,
  onImportOldContractRecord,
  onBulkMarkPaid,
  onCreateUpsellRecord,
  onApplyAiQuotePlan,
  onRefreshWordTemplates,
  onOpenTemplatesLibrary,
  onApplyTaxFix,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<AiHubTab>(
    !isAdminUser && initialTab === 'telegram' ? 'zalo' : initialTab
  );
  const [draft, setDraft] = useState<AiIntakeFormDraft>(() => createEmptyDraft(services[0] || ''));
  const [analyzing, setAnalyzing] = useState(false);
  const [taxLookingUp, setTaxLookingUp] = useState(false);
  const [zaloTaxCheck, setZaloTaxCheck] = useState<{
    loading: boolean;
    result: TaxMatchCheckResult | null;
  }>({ loading: false, result: null });
  const [unmatchedServiceCandidate, setUnmatchedServiceCandidate] = useState('');
  const [attachedImagePreview, setAttachedImagePreview] = useState<{
    dataUrl: string;
    mimeType: string;
    name: string;
  } | null>(null);
  const [manualContractEdited, setManualContractEdited] = useState(false);
  const [telegramPendingCount, setTelegramPendingCount] = useState(0);
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);
  const [advancedToolsOpen, setAdvancedToolsOpen] = useState<boolean>(() => {
    const coreSet = new Set<AiHubTab>(['zalo', 'quoteAdvisor', 'taxCheck', 'qa', 'telegram']);
    return !coreSet.has(initialTab);
  });
  const [inlineRecording, setInlineRecording] = useState(false);
  const [inlineTranscribing, setInlineTranscribing] = useState(false);
  const inlineRecorderRef = useRef<MediaRecorder | null>(null);
  const inlineStreamRef = useRef<MediaStream | null>(null);
  const inlineChunksRef = useRef<Blob[]>([]);
  const aiMenuBarRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (inlineStreamRef.current) {
        inlineStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleToggleInlineVoice = async () => {
    if (inlineRecording) {
      inlineRecorderRef.current?.stop();
      setInlineRecording(false);
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Trình duyệt không hỗ trợ ghi âm trực tiếp. Hãy mở mục Giọng nói AI để tải tệp âm thanh.', 'warning');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      inlineStreamRef.current = stream;
      inlineChunksRef.current = [];
      const mime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) inlineChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        inlineStreamRef.current = null;
        const blob = new Blob(inlineChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) return;
        setInlineTranscribing(true);
        const reader = new FileReader();
        reader.onloadend = async () => {
          try {
            const dataUrl = String(reader.result || '');
            const res = await requestAiVoiceTranscribe({
              audioDataUrl: dataUrl,
              mimeType: blob.type || 'audio/webm',
            });
            setDraft((prev) => ({
              ...prev,
              zaloRawText: prev.zaloRawText.trim()
                ? `${prev.zaloRawText.trim()}\n${res.transcript}`
                : res.transcript,
            }));
            showToast('Đã chép xong giọng nói vào khung Zalo! Bấm Phân tích để AI tự điền.', 'success');
          } catch (err: unknown) {
            showToast(err instanceof Error ? err.message : 'Không thể chép giọng nói.', 'error');
          } finally {
            setInlineTranscribing(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      inlineRecorderRef.current = recorder;
      recorder.start();
      setInlineRecording(true);
      showToast('Đang lắng nghe... Hãy đọc thông tin khách hàng rồi bấm "Dừng nói".', 'info');
    } catch {
      showToast('Chưa được cấp quyền Micro. Vui lòng bật quyền Micro trên trình duyệt.', 'warning');
    }
  };

  useEffect(() => {
    const targetTab: AiHubTab = !isAdminUser && initialTab === 'telegram' ? 'zalo' : initialTab;
    setActiveTab(targetTab);
    const coreSet = new Set<AiHubTab>(['zalo', 'quoteAdvisor', 'taxCheck', 'qa', 'telegram']);
    if (!coreSet.has(targetTab)) {
      setAdvancedToolsOpen(true);
    }
  }, [initialTab, initialTabRequestKey, isAdminUser]);

  useEffect(() => {
    if (!isAdminUser && activeTab === 'telegram') {
      setActiveTab('zalo');
    }
  }, [isAdminUser, activeTab]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (aiMenuBarRef.current && !aiMenuBarRef.current.contains(e.target as Node)) {
        setMobilePickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobilePickerOpen(false);
    };
    document.addEventListener('click', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('click', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  useEffect(() => {
    if (!isAdminUser) {
      setTelegramPendingCount(0);
      return;
    }
    void fetchTelegramBotStatus(false)
      .then((st) => setTelegramPendingCount(st.pendingCount || 0))
      .catch(() => undefined);
  }, [activeTab, isAdminUser]);

  useEffect(() => {
    if (activeTab !== 'zalo') return;
    const cleanTax = draft.taxId.trim();
    if (!isEnterpriseTaxIdFormat(cleanTax)) {
      setZaloTaxCheck({ loading: false, result: null });
      return;
    }

    let cancelled = false;
    setZaloTaxCheck((prev) => ({ ...prev, loading: true }));
    const timer = window.setTimeout(() => {
      void verifySingleTaxMatch(cleanTax, draft.customerName.trim()).then((res) => {
        if (!cancelled) {
          setZaloTaxCheck({ loading: false, result: res });
        }
      });
    }, 550);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeTab, draft.taxId, draft.customerName]);

  const customerDirectory = useMemo<CustomerDirectoryItem[]>(
    () => buildCustomerDirectory(records, savedCustomers),
    [records, savedCustomers]
  );

  const suggestedPackages = useMemo(
    () => collectSuggestedPackages(quotes, draft.services, ''),
    [quotes, draft.services]
  );

  const findCustomerInDirectory = (taxInput: string, nameInput?: string): CustomerDirectoryItem | null => {
    const normTax = normalizeTaxCompare(taxInput);
    if (normTax) {
      const byTax = customerDirectory.find((c) => normalizeTaxCompare(c.taxId) === normTax);
      if (byTax) return byTax;
    }
    const normName = String(nameInput || '').trim().toLowerCase();
    if (normName) {
      const byName = customerDirectory.find(
        (c) => (c.customerName || '').trim().toLowerCase() === normName
      );
      if (byName) return byName;
    }
    return null;
  };

  const applyExistingCustomerToDraft = (
    prev: AiIntakeFormDraft,
    cust: CustomerDirectoryItem
  ): AiIntakeFormDraft => ({
    ...prev,
    customerMatchMode: 'EXISTING',
    existingContractCount: cust.contractCount || 0,
    taxId: cust.taxId || prev.taxId,
    customerName: cust.customerName || prev.customerName,
    customerAddress: cust.customerAddress || prev.customerAddress,
    representativeName: cust.representativeName || prev.representativeName,
    representativeTitle: cust.representativeTitle || prev.representativeTitle,
    representativeIdCard: cust.representativeIdCard || prev.representativeIdCard,
    representativeIdDate: cust.representativeIdDate || prev.representativeIdDate,
    representativeIdPlace: cust.representativeIdPlace || prev.representativeIdPlace,
    customerPhone: prev.customerPhone || cust.customerPhone || '',
    customerEmail: prev.customerEmail || cust.customerEmail || '',
    customerCategory: cust.customerCategory || prev.customerCategory || 'INDIVIDUAL_IN_ORG',
    handoverContactName: prev.handoverContactName || cust.handoverContactName || '',
    handoverContactTitle: cust.handoverContactTitle || prev.handoverContactTitle || '',
    handoverContactIdCard: prev.handoverContactIdCard || cust.handoverContactIdCard || '',
    handoverContactIdDate: prev.handoverContactIdDate || cust.handoverContactIdDate || '',
    handoverContactPhone: prev.handoverContactPhone || cust.handoverContactPhone || '',
    handoverContactEmail: prev.handoverContactEmail || cust.handoverContactEmail || '',
  });

  const buildDraftFromParsedIntake = (params: {
    parsed: ParsedZaloMessageData;
    rawText: string;
    matchedCustomer: CustomerDirectoryItem | null;
    taxLookup?: TaxLookupResult | null;
  }): AiIntakeFormDraft => {
    const { parsed, rawText, matchedCustomer, taxLookup } = params;
    const matchedKnownServices: string[] = [];
    const candidateList =
      parsed.services.length > 0
        ? parsed.services
        : parsed.serviceName
          ? [parsed.serviceName]
          : [];
    candidateList.forEach((rawSvc) => {
      const exact = services.find((s) => s.toLowerCase() === rawSvc.toLowerCase());
      if (exact) {
        if (!matchedKnownServices.includes(exact)) matchedKnownServices.push(exact);
      } else {
        const fuzzy = services.find(
          (s) =>
            s.toLowerCase().includes(rawSvc.toLowerCase()) ||
            rawSvc.toLowerCase().includes(s.toLowerCase())
        );
        if (fuzzy && !matchedKnownServices.includes(fuzzy)) {
          matchedKnownServices.push(fuzzy);
        } else if (!matchedKnownServices.includes(rawSvc)) {
          matchedKnownServices.push(rawSvc);
        }
      }
    });

    const resolvedSvcs =
      matchedKnownServices.length > 0
        ? matchedKnownServices
        : services[0]
          ? [services[0]]
          : [];
    const quoteCandidates = collectSuggestedPackages(quotes, resolvedSvcs, '');
    const matchedQuoteItem =
      (parsed.matchedQuotePackageName &&
        quoteCandidates.find(
          (q) =>
            q.pkg.packageName.trim().toLowerCase() ===
            parsed.matchedQuotePackageName.trim().toLowerCase()
        )) ||
      (parsed.packageName &&
        quoteCandidates.find((q) => {
          const qPkg = q.pkg.packageName.trim().toLowerCase();
          const pPkg = parsed.packageName.trim().toLowerCase();
          return qPkg === pPkg || qPkg.includes(pPkg) || pPkg.includes(qPkg);
        })) ||
      null;

    const today = getTodayISODate();
    const suggestedNo = suggestNextContractNumber(
      resolvedSvcs,
      today,
      records,
      generatedContracts
    );

    const resolvedCycle =
      parsed.cycleMonths > 0 ? parsed.cycleMonths : matchedQuoteItem?.pkg.cycleMonths ?? 12;
    const resolvedFee =
      parsed.feePreTax > 0 ? parsed.feePreTax : matchedQuoteItem?.pkg.feePreTax ?? 0;
    const resolvedEquipFee =
      parsed.equipmentFee > 0
        ? parsed.equipmentFee
        : matchedQuoteItem?.pkg.equipmentFee ?? 0;
    const resolvedEquipQty =
      parsed.equipmentQty > 0
        ? parsed.equipmentQty
        : matchedQuoteItem?.pkg.equipmentQty ?? 0;

    let built: AiIntakeFormDraft = {
      ...createEmptyDraft(services[0] || ''),
      zaloRawText: rawText,
      aiSummaryNote: parsed.summaryNote || '',
      taxId: parsed.taxId || taxLookup?.taxId || '',
      customerName: parsed.customerName || taxLookup?.customerName || '',
      customerAddress: parsed.customerAddress || taxLookup?.address || '',
      representativeName: parsed.representativeName || taxLookup?.representativeName || '',
      representativeTitle: parsed.representativeTitle || '',
      representativeIdCard: parsed.representativeIdCard || '',
      customerPhone: parsed.phone || '',
      customerEmail: parsed.email || '',
      handoverContactName: parsed.handoverContactName || '',
      handoverContactPhone: parsed.handoverContactPhone || '',
      services: resolvedSvcs,
      registrationType: parsed.registrationType || 'NEW',
      packageName: matchedQuoteItem?.pkg.packageName || parsed.packageName || '',
      cycleMonths: String(resolvedCycle),
      serviceQty: String(parsed.serviceQty || 1),
      feePreTax: String(resolvedFee),
      equipmentFee: String(resolvedEquipFee),
      equipmentQty: String(resolvedEquipQty),
      contractDate: today,
      contractNumber: suggestedNo,
      note: parsed.note || '',
      customerMatchMode: taxLookup?.found ? 'NEW_TAX_FOUND' : 'NEW_MANUAL',
    };

    if (matchedCustomer) {
      built = applyExistingCustomerToDraft(built, matchedCustomer);
    }
    return built;
  };

  const handleAnalyzeZalo = async (overrideRawText?: string) => {
    if (analyzing) return;
    const textToAnalyze =
      typeof overrideRawText === 'string' ? overrideRawText : draft.zaloRawText;
    if (!textToAnalyze.trim() && !attachedImagePreview) {
      showToast('Vui lòng dán tin nhắn Zalo hoặc chọn ảnh chụp tin nhắn khách hàng.', 'warning');
      return;
    }

    setAnalyzing(true);
    setUnmatchedServiceCandidate('');
    try {
      const parsed = await parseZaloMessageWithAi({
        messageText: textToAnalyze,
        dataUrl: attachedImagePreview?.dataUrl,
        mimeType: attachedImagePreview?.mimeType,
        availableServices: services,
        quotes,
      });

      // Match services against configured catalog
      const matchedKnownServices: string[] = [];
      let unmatchedSvc = '';
      (parsed.services.length > 0 ? parsed.services : parsed.serviceName ? [parsed.serviceName] : []).forEach(
        (rawSvc) => {
          const exact = services.find((s) => s.toLowerCase() === rawSvc.toLowerCase());
          if (exact) {
            if (!matchedKnownServices.includes(exact)) matchedKnownServices.push(exact);
          } else {
            const fuzzy = services.find(
              (s) =>
                s.toLowerCase().includes(rawSvc.toLowerCase()) ||
                rawSvc.toLowerCase().includes(s.toLowerCase())
            );
            if (fuzzy) {
              if (!matchedKnownServices.includes(fuzzy)) matchedKnownServices.push(fuzzy);
            } else if (!unmatchedSvc) {
              unmatchedSvc = rawSvc;
            }
          }
        }
      );

      if (matchedKnownServices.length === 0 && unmatchedSvc) {
        setUnmatchedServiceCandidate(unmatchedSvc);
        matchedKnownServices.push(unmatchedSvc);
      }

      // Match package against uploaded quote catalog
      const quoteCandidates = collectSuggestedPackages(quotes, matchedKnownServices, '');
      const matchedQuoteItem =
        (parsed.matchedQuotePackageName &&
          quoteCandidates.find(
            (q) =>
              q.pkg.packageName.trim().toLowerCase() ===
              parsed.matchedQuotePackageName.trim().toLowerCase()
          )) ||
        (parsed.packageName &&
          quoteCandidates.find((q) => {
            const qPkg = q.pkg.packageName.trim().toLowerCase();
            const pPkg = parsed.packageName.trim().toLowerCase();
            return qPkg === pPkg || qPkg.includes(pPkg) || pPkg.includes(qPkg);
          })) ||
        null;

      const today = getTodayISODate();
      const resolvedSvcs =
        matchedKnownServices.length > 0
          ? matchedKnownServices
          : draft.services.length > 0
            ? draft.services
            : services[0]
              ? [services[0]]
              : [];
      const suggestedNo = suggestNextContractNumber(
        resolvedSvcs,
        today,
        records,
        generatedContracts
      );

      const resolvedCycle =
        parsed.cycleMonths > 0
          ? parsed.cycleMonths
          : matchedQuoteItem?.pkg.cycleMonths ?? 12;
      const resolvedFee =
        parsed.feePreTax > 0
          ? parsed.feePreTax
          : matchedQuoteItem?.pkg.feePreTax ?? 0;
      const resolvedEquipFee =
        parsed.equipmentFee > 0
          ? parsed.equipmentFee
          : matchedQuoteItem?.pkg.equipmentFee ?? 0;
      const resolvedEquipQty =
        parsed.equipmentQty > 0
          ? parsed.equipmentQty
          : matchedQuoteItem?.pkg.equipmentQty ?? 0;

      let nextDraft: AiIntakeFormDraft = {
        ...draft,
        aiSummaryNote: parsed.summaryNote,
        taxId: parsed.taxId || draft.taxId,
        customerName: parsed.customerName || '',
        customerAddress: parsed.customerAddress || '',
        representativeName: parsed.representativeName || '',
        representativeTitle: parsed.representativeTitle || '',
        representativeIdCard: parsed.representativeIdCard || '',
        customerPhone: parsed.phone || '',
        customerEmail: parsed.email || '',
        handoverContactName: parsed.handoverContactName || '',
        handoverContactPhone: parsed.handoverContactPhone || '',
        services: resolvedSvcs,
        registrationType: parsed.registrationType,
        packageName: matchedQuoteItem?.pkg.packageName || parsed.packageName || '',
        cycleMonths: String(resolvedCycle),
        serviceQty: String(parsed.serviceQty || 1),
        feePreTax: String(resolvedFee),
        equipmentFee: String(resolvedEquipFee),
        equipmentQty: String(resolvedEquipQty),
        contractDate: today,
        contractNumber: suggestedNo,
        note: parsed.note || '',
      };

      setManualContractEdited(false);

      // Step 2: Check existing customer directory first!
      const existingCustomer = findCustomerInDirectory(
        nextDraft.taxId,
        nextDraft.customerName
      );
      if (existingCustomer) {
        nextDraft = applyExistingCustomerToDraft(nextDraft, existingCustomer);
        setDraft(nextDraft);
        showToast(
          `AI đã nhận diện khách hàng cũ "${existingCustomer.customerName}" và tự động điền hồ sơ!`,
          'success'
        );
        return;
      }

      // Step 3: New customer -> auto-lookup MST online if valid enterprise tax ID
      if (nextDraft.taxId && isEnterpriseTaxIdFormat(nextDraft.taxId)) {
        nextDraft.customerMatchMode = 'NEW_MANUAL';
        setDraft(nextDraft);
        setTaxLookingUp(true);
        try {
          const taxInfo = await lookupEnterpriseByTaxId(nextDraft.taxId);
          setDraft((curr) => ({
            ...curr,
            customerMatchMode: 'NEW_TAX_FOUND',
            taxId: taxInfo.taxId || curr.taxId,
            customerName: taxInfo.customerName || curr.customerName,
            customerAddress: taxInfo.address || curr.customerAddress,
            representativeName: curr.representativeName || taxInfo.representativeName || '',
            customerCategory: 'INDIVIDUAL_IN_ORG',
          }));
          showToast(
            `Khách hàng mới — Đã tra cứu MST ${taxInfo.taxId}: ${taxInfo.customerName}`,
            'success'
          );
        } catch {
          showToast(
            'AI đã bóc tách xong tin nhắn. Chưa tra được MST online, bạn có thể nhập tay thông tin còn thiếu.',
            'info'
          );
        } finally {
          setTaxLookingUp(false);
        }
      } else {
        nextDraft.customerMatchMode = 'NEW_MANUAL';
        setDraft(nextDraft);
        showToast('AI đã bóc tách thông tin tin nhắn Zalo thành công!', 'success');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể phân tích tin nhắn Zalo.',
        'error'
      );
    } finally {
      setAnalyzing(false);
    }
  };

  const handleManualTaxLookup = async () => {
    if (taxLookingUp) return;
    const rawTax = draft.taxId.trim();
    if (!rawTax) {
      showToast('Vui lòng nhập Mã số thuế cần kiểm tra.', 'warning');
      return;
    }

    const existing = findCustomerInDirectory(rawTax);
    if (existing) {
      setDraft((prev) => applyExistingCustomerToDraft(prev, existing));
      showToast(`Đã tìm thấy khách hàng cũ trong Danh bạ: ${existing.customerName}`, 'success');
      return;
    }

    if (!isEnterpriseTaxIdFormat(rawTax)) {
      showToast('Số MST doanh nghiệp cần đúng 10 hoặc 13 chữ số để tra cứu online.', 'warning');
      return;
    }

    setTaxLookingUp(true);
    try {
      const res = await lookupEnterpriseByTaxId(rawTax);
      setDraft((prev) => ({
        ...prev,
        customerMatchMode: 'NEW_TAX_FOUND',
        existingContractCount: 0,
        taxId: res.taxId || prev.taxId,
        customerName: res.customerName || prev.customerName,
        customerAddress: res.address || prev.customerAddress,
        representativeName: prev.representativeName || res.representativeName || '',
      }));
      showToast(`Đã tra cứu MST ${res.taxId}: ${res.customerName}`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không tra cứu được MST này.', 'error');
    } finally {
      setTaxLookingUp(false);
    }
  };

  const handlePasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        showToast('Clipboard hiện đang trống.', 'info');
        return;
      }
      setDraft((prev) => ({ ...prev, zaloRawText: text }));
      showToast('Đã dán nội dung tin nhắn từ bộ nhớ tạm.', 'success');
    } catch {
      showToast('Trình duyệt không cho đọc clipboard tự động — hãy bấm Ctrl+V vào ô tin nhắn.', 'info');
    }
  };

  const handleImagePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const preparedDataUrl = await prepareFileForOcr(file);
      const mimeMatch = /^data:([^;]+);/i.exec(preparedDataUrl);
      setAttachedImagePreview({
        dataUrl: preparedDataUrl,
        mimeType: mimeMatch?.[1] || file.type || 'image/jpeg',
        name: file.name,
      });
      showToast(`Đã đính kèm ảnh chụp Zalo "${file.name}".`, 'info');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể đọc ảnh đã chọn.', 'error');
    }
  };

  const toggleService = (svc: string) => {
    setDraft((prev) => {
      const exists = prev.services.includes(svc);
      const nextServices = exists
        ? prev.services.filter((s) => s !== svc)
        : [...prev.services, svc];
      const nextNo =
        !manualContractEdited && nextServices.length > 0
          ? suggestNextContractNumber(
              nextServices,
              prev.contractDate,
              records,
              generatedContracts
            )
          : prev.contractNumber;
      return { ...prev, services: nextServices, contractNumber: nextNo };
    });
  };

  const svcQtyNum = parseVnIntegerInput(draft.serviceQty, 1, 1);
  const feePreTaxNum = Math.max(0, Number(draft.feePreTax) || 0);
  const taxRateNum = resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT);
  const subtotalPreTax = Math.round(feePreTaxNum * svcQtyNum);
  const equipFeeNum = Math.max(0, Number(draft.equipmentFee) || 0);
  const autoServiceTax = Math.round(subtotalPreTax * (1 + taxRateNum / 100)) - subtotalPreTax;
  const hasManualTaxOvr = draft.serviceTaxOverride.trim() !== '';
  const serviceTaxNum = hasManualTaxOvr
    ? parseVnIntegerInput(draft.serviceTaxOverride, 0, 0)
    : autoServiceTax;
  const equipAfterTaxNum = Math.round(equipFeeNum * (1 + taxRateNum / 100));
  const totalAfterTax = subtotalPreTax + serviceTaxNum + equipAfterTaxNum;

  const coreTools: Array<{
    id: AiHubTab;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'zalo',
      label: 'Bóc tách Zalo',
      desc: 'Dán tin nhắn hoặc ảnh Zalo để AI tự điền thông tin khách hàng & hợp đồng',
      icon: Wand2,
    },
    {
      id: 'quoteAdvisor',
      label: 'Tư vấn Báo giá',
      desc: 'Gợi ý gói cước VNPT phù hợp và tính nhanh báo giá cho khách hàng',
      icon: Calculator,
    },
    {
      id: 'taxCheck',
      label: 'Đối soát MST (Thuế)',
      desc: 'Kiểm tra chéo mã số thuế và tên doanh nghiệp chuẩn xác',
      icon: ShieldAlert,
    },
    {
      id: 'qa',
      label: 'Hỏi – đáp số liệu',
      desc: 'Tra cứu nhanh doanh thu, công nợ, gia hạn và tiến độ KPI',
      icon: MessageSquareText,
    },
    ...(isAdminUser
      ? [
          {
            id: 'telegram' as const,
            label: 'Bot Telegram',
            desc: 'Nhận yêu cầu từ Telegram, tự bóc tách và xuất hợp đồng',
            icon: Send,
            badge: telegramPendingCount,
          },
        ]
      : []),
  ];

  const advancedGroups: Array<{
    title: string;
    items: Array<{
      id: AiHubTab;
      label: string;
      desc: string;
      icon: React.ComponentType<{ className?: string }>;
    }>;
  }> = [
    {
      title: 'Hồ sơ & Đối soát',
      items: [
        {
          id: 'templateBuilder',
          label: 'Tạo Hợp đồng mẫu',
          desc: 'Tự động gắn biến chuẩn cho phôi hợp đồng Word (.docx)',
          icon: FileUp,
        },
        {
          id: 'importDoc',
          label: 'Đọc HĐ cũ / Biên bản',
          desc: 'Trích xuất thông tin từ hợp đồng cũ hoặc biên bản bàn giao',
          icon: FileSearch,
        },
        {
          id: 'reconcile',
          label: 'Đối soát Chuyển khoản',
          desc: 'Khớp sao kê chuyển khoản với các hợp đồng công nợ',
          icon: Landmark,
        },
        {
          id: 'audit',
          label: 'Kiểm tra chéo hồ sơ',
          desc: 'Rà soát thiếu sót dữ liệu, MST hoặc hồ sơ chưa hoàn chỉnh',
          icon: ShieldCheck,
        },
      ],
    },
    {
      title: 'Bán hàng & KPI',
      items: [
        {
          id: 'outreach',
          label: 'Soạn CSKH & Bán chéo',
          desc: 'Gợi ý lời nhắn chăm sóc khách hàng và giới thiệu thêm dịch vụ',
          icon: MessageCircle,
        },
        {
          id: 'industryProposal',
          label: 'Giải pháp theo ngành',
          desc: 'Tư vấn bộ dịch vụ số VNPT theo từng lĩnh vực khách hàng',
          icon: Briefcase,
        },
        {
          id: 'rfqChecklist',
          label: 'Checklist Chào giá',
          desc: 'Tổng hợp danh mục hồ sơ từ công văn mời chào giá / dự án',
          icon: ClipboardList,
        },
        {
          id: 'kpiPlan',
          label: 'Báo cáo & Kế hoạch KPI',
          desc: 'Tóm tắt hiệu suất kỳ lương và đề xuất kế hoạch hoàn thành chỉ tiêu',
          icon: Target,
        },
      ],
    },
    {
      title: 'Đa phương tiện',
      items: [
        {
          id: 'voiceHub',
          label: 'Giọng nói AI',
          desc: 'Ghi âm hoặc tải tệp âm thanh để chuyển giọng nói thành văn bản',
          icon: Mic,
        },
        {
          id: 'posterStudio',
          label: 'Tạo Poster VNPT',
          desc: 'Thiết kế nhanh ấn phẩm giới thiệu dịch vụ VNPT theo mẫu',
          icon: Palette,
        },
      ],
    },
  ];

  const allAdvancedItems = advancedGroups.flatMap((g) => g.items);
  const allAiTools = [...coreTools, ...allAdvancedItems];
  const currentToolMeta = allAiTools.find((t) => t.id === activeTab) || coreTools[0];
  const isAdvancedActive = allAdvancedItems.some((t) => t.id === activeTab);

  const handleSelectAiTab = (tabId: AiHubTab) => {
    setActiveTab(tabId);
    setMobilePickerOpen(false);
    if (allAdvancedItems.some((t) => t.id === tabId)) {
      setAdvancedToolsOpen(true);
    }
  };

  return (
    <section
      aria-label="Trợ lý AI VNPT"
      className="bg-white rounded-xl border border-slate-200 flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0"
    >
      {/* Desktop Calm Left Tool Sidebar */}
      <aside className="hidden lg:flex lg:w-[232px] lg:shrink-0 flex-col border-r border-slate-200 bg-slate-50/60">
        <div className="px-3.5 py-3 border-b border-slate-200/80 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#005aab] shrink-0" />
            <span className="text-xs font-bold text-slate-900 truncate">Trợ lý AI</span>
          </div>
          <span className="text-[11px] font-medium text-slate-400 tabular-nums">
            {allAiTools.length} công cụ
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          {/* Core Daily Tools */}
          <div className="space-y-0.5">
            <div className="px-2 pb-1 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
              Dùng thường xuyên
            </div>
            {coreTools.map((tool) => {
              const Icon = tool.icon;
              const active = activeTab === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => handleSelectAiTab(tool.id)}
                  className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                    active
                      ? 'bg-[#005aab] text-white'
                      : 'text-slate-700 hover:bg-white hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">{tool.label}</span>
                  </span>
                  {typeof tool.badge === 'number' && tool.badge > 0 && (
                    <span
                      className={`text-[11px] font-bold tabular-nums shrink-0 ${
                        active ? 'text-sky-100' : 'text-amber-600'
                      }`}
                    >
                      {tool.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Collapsible Advanced Tools */}
          <div className="pt-2 border-t border-slate-200/80">
            <button
              type="button"
              onClick={() => setAdvancedToolsOpen((prev) => !prev)}
              aria-expanded={advancedToolsOpen}
              className={`w-full px-2 py-1.5 rounded-lg text-left text-[11px] font-semibold flex items-center justify-between gap-2 transition cursor-pointer ${
                isAdvancedActive && !advancedToolsOpen
                  ? 'text-[#005aab] bg-blue-50/70'
                  : 'text-slate-500 hover:text-slate-800 hover:bg-white/80'
              }`}
            >
              <span>Công cụ chuyên sâu ({allAdvancedItems.length})</span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                  advancedToolsOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {advancedToolsOpen && (
              <div className="mt-2 space-y-3">
                {advancedGroups.map((group) => (
                  <div key={group.title} className="space-y-0.5">
                    <div className="px-2 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.title}
                    </div>
                    {group.items.map((tool) => {
                      const Icon = tool.icon;
                      const active = activeTab === tool.id;
                      return (
                        <button
                          key={tool.id}
                          type="button"
                          onClick={() => handleSelectAiTab(tool.id)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center gap-2 transition cursor-pointer ${
                            active
                              ? 'bg-blue-50 text-[#005aab] font-semibold'
                              : 'text-slate-600 hover:bg-white hover:text-slate-900'
                          }`}
                        >
                          <Icon
                            className={`w-3.5 h-3.5 shrink-0 ${
                              active ? 'text-[#005aab]' : 'text-slate-400'
                            }`}
                          />
                          <span className="truncate">{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Row Active Tool Header (+ Mobile Tool Picker) */}
        <div
          ref={aiMenuBarRef}
          className="px-3 sm:px-4 py-2.5 bg-slate-50/60 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBackToRecords}
              title="Quay lại Bảng công việc"
              aria-label="Quay lại Bảng công việc"
              className="lg:hidden h-8 w-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            {/* Mobile / Tablet Compact Tool Switcher */}
            <div className="relative lg:hidden min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobilePickerOpen((prev) => !prev)}
                aria-expanded={mobilePickerOpen}
                aria-haspopup="menu"
                className="h-8 max-w-full px-2.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-xs font-bold text-slate-900 inline-flex items-center gap-2 cursor-pointer"
              >
                <currentToolMeta.icon className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <span className="truncate">{currentToolMeta.label}</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform ${
                    mobilePickerOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {mobilePickerOpen && (
                <>
                  <div
                    className="fixed inset-0 bg-slate-900/35 z-40"
                    onClick={() => setMobilePickerOpen(false)}
                    aria-hidden="true"
                  />
                  <div
                    role="menu"
                    className="animate-collapse-reveal fixed inset-x-3 top-24 max-h-[72vh] overflow-y-auto sm:inset-auto sm:absolute sm:left-0 sm:top-auto sm:mt-1.5 sm:w-72 rounded-xl bg-white border border-slate-200 shadow-2xl p-2 z-50 space-y-2.5"
                  >
                    <div className="flex items-center justify-between px-2 py-1 border-b border-slate-100 sm:hidden">
                      <span className="text-xs font-bold text-slate-900">Chọn công cụ AI</span>
                      <button
                        type="button"
                        onClick={() => setMobilePickerOpen(false)}
                        className="p-1 rounded-md text-slate-400 hover:text-slate-700"
                        aria-label="Đóng"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-0.5">
                      <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Dùng thường xuyên
                      </div>
                      {coreTools.map((tool) => {
                        const Icon = tool.icon;
                        const active = activeTab === tool.id;
                        return (
                          <button
                            key={tool.id}
                            type="button"
                            role="menuitem"
                            onClick={() => handleSelectAiTab(tool.id)}
                            className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer ${
                              active ? 'bg-blue-50 text-[#005aab]' : 'text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#005aab]' : 'text-slate-500'}`} />
                              <span className="truncate">{tool.label}</span>
                            </span>
                            {typeof tool.badge === 'number' && tool.badge > 0 && (
                              <span className="text-[11px] font-bold text-amber-600 tabular-nums">
                                {tool.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {advancedGroups.map((group) => (
                      <div key={group.title} className="pt-1.5 border-t border-slate-100 space-y-0.5">
                        <div className="px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          {group.title}
                        </div>
                        {group.items.map((tool) => {
                          const Icon = tool.icon;
                          const active = activeTab === tool.id;
                          return (
                            <button
                              key={tool.id}
                              type="button"
                              role="menuitem"
                              onClick={() => handleSelectAiTab(tool.id)}
                              className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium flex items-center gap-2 cursor-pointer ${
                                active
                                  ? 'bg-blue-50 text-[#005aab] font-semibold'
                                  : 'text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#005aab]' : 'text-slate-400'}`} />
                              <span className="truncate">{tool.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Desktop Clean Tool Title & 1-Line Purpose */}
            <div className="hidden lg:flex items-baseline gap-2.5 min-w-0">
              <h2 className="text-sm font-bold text-slate-900 whitespace-nowrap">
                {currentToolMeta.label}
              </h2>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <p className="text-xs text-slate-500 truncate">{currentToolMeta.desc}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {activeTab === 'zalo' && (
              <button
                type="button"
                onClick={() => {
                  setDraft(createEmptyDraft(services[0] || ''));
                  setAttachedImagePreview(null);
                  setUnmatchedServiceCandidate('');
                  setManualContractEdited(false);
                }}
                title="Làm mới biểu mẫu"
                className="h-8 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Làm mới</span>
              </button>
            )}
          </div>
        </div>

        <div key={activeTab} className="animate-tab-panel flex-1 flex flex-col min-w-0">
      {isAdminUser && activeTab === 'telegram' ? (
        <AiTelegramBotPanel
          isAdminUser={isAdminUser}
          ownerUsername={ownerUsername}
          ownerDisplayName={senderName}
          records={records}
          monthlyTarget={monthlyTarget}
          selectedPeriod={selectedPeriod}
          services={services}
          quotes={quotes}
          customerDirectory={customerDirectory}
          initialSelectedItemId={initialTelegramItemId}
          savedPairedChats={savedPairedTelegramChats}
          onSavePairedChats={onSavePairedTelegramChats}
          onLinkToZaloDraft={(tgItem, matchedCustomer) => {
            const nextDraft = buildDraftFromParsedIntake({
              parsed: tgItem.parsed,
              rawText: tgItem.rawText,
              matchedCustomer,
              taxLookup: tgItem.taxLookup,
            });
            setDraft(nextDraft);
            setAttachedImagePreview(null);
            setManualContractEdited(false);
            setActiveTab('zalo');
            showToast(
              `Đã link thông tin từ Telegram (${
                nextDraft.customerName || nextDraft.taxId || tgItem.senderName
              }) sang biểu mẫu tạo hợp đồng!`,
              'success'
            );
          }}
          onCreateWorkFromTelegram={async (tgItem, matchedCustomer, options) => {
            const nextDraft = buildDraftFromParsedIntake({
              parsed: tgItem.parsed,
              rawText: tgItem.rawText,
              matchedCustomer,
              taxLookup: tgItem.taxLookup,
            });
            await onCreateWorkRecord(nextDraft, options);
          }}
          onExportDraftFromTelegram={async (tgItem, matchedCustomer) => {
            const nextDraft = buildDraftFromParsedIntake({
              parsed: tgItem.parsed,
              rawText: tgItem.rawText,
              matchedCustomer,
              taxLookup: tgItem.taxLookup,
            });
            await onExportContractOnly(nextDraft);
          }}
          showToast={showToast}
        />
      ) : activeTab === 'templateBuilder' ? (
        <div className="p-4 sm:p-5 flex-1">
          <AiTemplateBuilderPanel
            ownerUsername={ownerUsername}
            services={services}
            existingTemplates={wordTemplates}
            onSavedTemplate={async (savedMeta, appliedCount) => {
              await onRefreshWordTemplates();
              showToast(
                `Đã lưu mẫu "${savedMeta.name}" (${appliedCount} vị trí tách/chỉnh, ${savedMeta.detectedTags.length} biến chuẩn).`,
                'success'
              );
            }}
            onOpenTemplatesLibrary={onOpenTemplatesLibrary}
            showToast={showToast}
          />
        </div>
      ) : activeTab === 'taxCheck' ? (
        <div className="p-4 sm:p-5 flex-1">
          <AiTaxCrossCheckPanel
            records={records}
            savedCustomers={savedCustomers}
            onApplyTaxFix={onApplyTaxFix}
            showToast={showToast}
          />
        </div>
      ) : activeTab === 'outreach' ? (
        <AiOutreachWriterPanel
          records={records}
          services={services}
          quotes={quotes}
          senderName={senderName}
          onCreateUpsellRecord={onCreateUpsellRecord}
          showToast={showToast}
        />
      ) : activeTab === 'industryProposal' ? (
        <AiIndustryProposalPanel
          services={services}
          quotes={quotes}
          customerDirectory={customerDirectory}
          senderName={senderName}
          onApplyPlanToWork={onApplyAiQuotePlan}
          showToast={showToast}
        />
      ) : activeTab === 'rfqChecklist' ? (
        <AiRfqChecklistPanel
          services={services}
          onCreateProjectWork={(params) =>
            void onApplyAiQuotePlan({
              ...params,
              customer: null,
            })
          }
          showToast={showToast}
        />
      ) : activeTab === 'quoteAdvisor' ? (
        <AiSmartQuotePanel
          services={services}
          quotes={quotes}
          customerDirectory={customerDirectory}
          onApplyPlanToWork={onApplyAiQuotePlan}
          showToast={showToast}
        />
      ) : activeTab === 'reconcile' ? (
        <AiBankReconcilePanel
          records={records}
          lockedPeriods={lockedPeriods}
          onBulkMarkPaid={onBulkMarkPaid}
          showToast={showToast}
        />
      ) : activeTab === 'audit' ? (
        <AiAuditPanel
          records={records}
          savedCustomers={savedCustomers}
          generatedContracts={generatedContracts}
          lockedPeriods={lockedPeriods}
          selectedPeriod={selectedPeriod}
          onEditRecord={onEditRecord}
          onExportWordRecord={onExportWordRecord}
          onSyncRecordFromDirectory={onSyncRecordFromDirectory}
          onBulkSyncFromDirectory={onBulkSyncFromDirectory}
          showToast={showToast}
        />
      ) : activeTab === 'qa' ? (
        <AiAnalyticsQaPanel
          records={records}
          selectedPeriod={selectedPeriod}
          monthlyTarget={monthlyTarget}
          onEditRecord={onEditRecord}
          onExportWordRecord={onExportWordRecord}
          showToast={showToast}
        />
      ) : activeTab === 'kpiPlan' ? (
        <AiExecutiveBriefPanel
          records={records}
          selectedPeriod={selectedPeriod}
          monthlyTarget={monthlyTarget}
          senderName={senderName}
          onEditRecord={onEditRecord}
          onExportWordRecord={onExportWordRecord}
          showToast={showToast}
        />
      ) : activeTab === 'importDoc' ? (
        <AiOldContractImportPanel
          records={records}
          savedCustomers={savedCustomers}
          services={services}
          onQuickAddService={onQuickAddService}
          onSaveCustomerOnly={onSaveCustomerFromOldDoc}
          onImportOldContractRecord={onImportOldContractRecord}
          showToast={showToast}
        />
      ) : activeTab === 'posterStudio' ? (
        <AiPosterStudioPanel
          senderName={senderName}
          senderPhone={senderPhone}
          unitName={unitName}
          showToast={showToast}
        />
      ) : activeTab === 'voiceHub' ? (
        <AiVoiceAssistantPanel
          records={records}
          selectedPeriod={selectedPeriod}
          monthlyTarget={monthlyTarget}
          senderName={senderName}
          onSendTranscriptToZalo={(transcriptText, autoParse) => {
            setDraft((prev) => ({ ...prev, zaloRawText: transcriptText }));
            setActiveTab('zalo');
            if (autoParse) {
              window.setTimeout(() => {
                void handleAnalyzeZalo(transcriptText);
              }, 80);
            } else {
              showToast('Đã chuyển nội dung giọng nói sang khung tin nhắn Zalo.', 'info');
            }
          }}
          showToast={showToast}
        />
      ) : (
      /* Main Split Content: Zalo Intake */
      <div className="p-3 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 flex-1">
        {/* LEFT COLUMN: Zalo Message Input */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <ClipboardPaste className="w-4 h-4 text-[#005aab]" />
                <span>1. Tin nhắn Zalo khách hàng gửi</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={inlineTranscribing}
                  onClick={() => void handleToggleInlineVoice()}
                  className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 transition ${
                    inlineRecording
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  {inlineTranscribing ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : inlineRecording ? (
                    <MicOff className="w-3 h-3" />
                  ) : (
                    <Mic className="w-3 h-3 text-slate-500" />
                  )}
                  <span>
                    {inlineTranscribing ? 'Đang chép...' : inlineRecording ? 'Dừng nói' : 'Nói nhanh'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => void handlePasteFromClipboard()}
                  className="h-7 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ClipboardPaste className="w-3 h-3 text-slate-500" />
                  <span>Dán nhanh</span>
                </button>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="h-7 px-2 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-700 inline-flex items-center gap-1 cursor-pointer transition"
                >
                  <ImagePlus className="w-3 h-3 text-slate-500" />
                  <span>Ảnh Zalo</span>
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleImagePick(e)}
                  className="hidden"
                />
              </div>
            </div>

            <textarea
              rows={7}
              value={draft.zaloRawText}
              onChange={(e) => setDraft((prev) => ({ ...prev, zaloRawText: e.target.value }))}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  void handleAnalyzeZalo();
                }
              }}
              placeholder="Ví dụ: Em làm giúp anh chữ ký số VNPT-CA cấp mới gói 3 năm cho MST 1801234567, đầu mối chị Lan 0912345678..."
              className="w-full p-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#005aab]/15 focus:border-[#005aab]"
            />

            {attachedImagePreview && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-white border border-slate-200">
                <div className="flex items-center gap-2 min-w-0">
                  <img
                    src={attachedImagePreview.dataUrl}
                    alt="Ảnh chụp Zalo"
                    className="w-9 h-9 rounded object-cover border border-slate-200 shrink-0"
                  />
                  <span className="text-[11px] font-medium text-slate-700 truncate">
                    {attachedImagePreview.name}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImagePreview(null)}
                  className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer shrink-0"
                >
                  Gỡ ảnh
                </button>
              </div>
            )}

            <button
              type="button"
              disabled={analyzing}
              onClick={() => void handleAnalyzeZalo()}
              className="w-full h-10 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>AI đang phân tích &amp; tra cứu khách hàng...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-4 h-4" />
                  <span>Phân tích &amp; Tự động điền (Ctrl + Enter)</span>
                </>
              )}
            </button>

            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-slate-500">
                Mẫu thử nhanh:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SAMPLE_ZALO_MESSAGES.map((sample) => (
                  <button
                    key={sample.label}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, zaloRawText: sample.text }))
                    }
                    className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-medium text-slate-600 cursor-pointer transition"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {draft.aiSummaryNote && (
            <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs text-indigo-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                <span>Tóm tắt AI đã nhận diện</span>
              </div>
              <p className="text-[11.5px] leading-relaxed">{draft.aiSummaryNote}</p>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Structured Extracted Fields + Actions */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          {/* Customer Recognition Status Banner */}
          {draft.customerMatchMode === 'EXISTING' && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-emerald-900">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  <strong>Khách hàng cũ</strong> (đã có {draft.existingContractCount} hợp đồng) — Đã tự động lấy đầy đủ thông tin từ Danh bạ khách hàng.
                </span>
              </div>
            </div>
          )}
          {draft.customerMatchMode === 'NEW_TAX_FOUND' && (
            <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-blue-900">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#005aab] shrink-0" />
                <span>
                  <strong>Khách hàng mới</strong> — Đã tự động tra cứu thông tin doanh nghiệp theo MST. Vui lòng nhập bổ sung CCCD/SĐT/Đầu mối nếu cần.
                </span>
              </div>
            </div>
          )}
          {draft.customerMatchMode === 'NEW_MANUAL' && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs text-amber-900">
              <div className="flex items-center gap-2">
                <Building2 className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Chưa thấy trong Danh bạ khách cũ — Hãy kiểm tra lại MST hoặc nhập thêm thông tin bên dưới.
                </span>
              </div>
            </div>
          )}

          {/* Section 1: Customer Info & MST Auto Lookup */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Contact className="w-4 h-4 text-[#005aab]" />
                <span>2. Thông tin Khách hàng &amp; Pháp lý</span>
              </span>

              {customerDirectory.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const picked = customerDirectory.find(
                      (c) =>
                        `${c.taxId}__${c.customerName}` === e.target.value
                    );
                    if (picked) {
                      setDraft((prev) => applyExistingCustomerToDraft(prev, picked));
                      showToast(`Đã điền thông tin từ Danh bạ: ${picked.customerName}`, 'success');
                    }
                  }}
                  aria-label="Chọn nhanh từ danh bạ khách hàng"
                  className="h-7 px-2 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-medium text-slate-700 max-w-[220px]"
                >
                  <option value="">-- Chọn từ Danh bạ KH ({customerDirectory.length}) --</option>
                  {customerDirectory.slice(0, 80).map((c) => (
                    <option
                      key={`${c.taxId}__${c.customerName}`}
                      value={`${c.taxId}__${c.customerName}`}
                    >
                      {c.taxId ? `${c.taxId} - ` : ''}
                      {c.customerName}
                    </option>
                  ))}
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Mã số thuế / CCCD
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={draft.taxId}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, taxId: e.target.value }))
                    }
                    placeholder="VD: 1801234567"
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono font-semibold"
                  />
                  <button
                    type="button"
                    disabled={taxLookingUp}
                    onClick={() => void handleManualTaxLookup()}
                    title="Kiểm tra danh bạ hoặc tra cứu MST doanh nghiệp"
                    className="h-8 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0 disabled:opacity-60"
                  >
                    {taxLookingUp ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Search className="w-3.5 h-3.5" />
                    )}
                    <span>Tra MST</span>
                  </button>
                </div>
              </div>

              <div className="sm:col-span-7">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tên đơn vị / Khách hàng <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={draft.customerName}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customerName: e.target.value }))
                  }
                  placeholder="Tên công ty / hộ kinh doanh / cá nhân"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold"
                />
              </div>

              {(zaloTaxCheck.loading ||
                (zaloTaxCheck.result &&
                  zaloTaxCheck.result.verdict !== 'MATCH' &&
                  zaloTaxCheck.result.verdict !== 'SKIPPED')) && (
                <div className="sm:col-span-12">
                  {zaloTaxCheck.loading ? (
                    <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005aab] shrink-0" />
                      <span>Đang đối soát MST với Trang Tổng cục Thuế...</span>
                    </div>
                  ) : (
                    zaloTaxCheck.result && (
                      <div
                        className={`px-3 py-2 rounded-lg border text-[11.5px] flex flex-wrap items-center justify-between gap-2 ${
                          zaloTaxCheck.result.verdict === 'MISMATCH' ||
                          zaloTaxCheck.result.verdict === 'NOT_FOUND'
                            ? 'bg-rose-50 border-rose-200 text-rose-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                          <div className="space-y-0.5 min-w-0">
                            <div className="font-bold">
                              Cảnh báo đối soát Thuế: {zaloTaxCheck.result.reason}
                            </div>
                            {zaloTaxCheck.result.officialName && (
                              <div className="text-[11px]">
                                Gợi ý tên đúng trên trang Thuế:{' '}
                                <strong>{zaloTaxCheck.result.officialName}</strong>
                              </div>
                            )}
                          </div>
                        </div>
                        {zaloTaxCheck.result.officialName &&
                          zaloTaxCheck.result.officialName !== draft.customerName && (
                            <button
                              type="button"
                              onClick={() => {
                                const res = zaloTaxCheck.result!;
                                setDraft((prev) => ({
                                  ...prev,
                                  customerName: res.officialName,
                                  customerAddress:
                                    res.officialAddress || prev.customerAddress,
                                }));
                                showToast(
                                  `Đã cập nhật tên chuẩn từ trang thuế: ${res.officialName}`,
                                  'success'
                                );
                              }}
                              className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span>Đổi sang tên đúng</span>
                            </button>
                          )}
                      </div>
                    )
                  )}
                </div>
              )}

              <div className="sm:col-span-12">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Địa chỉ trụ sở / thường trú
                </label>
                <input
                  type="text"
                  value={draft.customerAddress}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customerAddress: e.target.value }))
                  }
                  placeholder="Số nhà, đường, phường/xã, tỉnh/thành phố..."
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Người đại diện
                </label>
                <input
                  type="text"
                  value={draft.representativeName}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, representativeName: e.target.value }))
                  }
                  placeholder="Họ và tên ĐDPL"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Chức vụ
                </label>
                <input
                  type="text"
                  value={draft.representativeTitle}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, representativeTitle: e.target.value }))
                  }
                  placeholder="VD: Giám đốc"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  CCCD người đại diện
                </label>
                <input
                  type="text"
                  value={draft.representativeIdCard}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, representativeIdCard: e.target.value }))
                  }
                  placeholder="12 số CCCD"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  SĐT khách hàng
                </label>
                <input
                  type="text"
                  value={draft.customerPhone}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customerPhone: e.target.value }))
                  }
                  placeholder="09..."
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Email khách hàng
                </label>
                <input
                  type="email"
                  value={draft.customerEmail}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, customerEmail: e.target.value }))
                  }
                  placeholder="email@congty.vn"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Đầu mối tiếp nhận &amp; SĐT
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={draft.handoverContactName}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, handoverContactName: e.target.value }))
                    }
                    placeholder="Tên đầu mối"
                    className="h-8 px-2 rounded-lg border border-slate-300 text-xs"
                  />
                  <input
                    type="text"
                    value={draft.handoverContactPhone}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, handoverContactPhone: e.target.value }))
                    }
                    placeholder="SĐT đầu mối"
                    className="h-8 px-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={draft.saveToCustomerDirectory}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    saveToCustomerDirectory: e.target.checked,
                  }))
                }
                className="w-3.5 h-3.5 rounded text-[#005aab]"
              />
              <span>Lưu/cập nhật thông tin khách hàng này vào Danh bạ KH</span>
            </label>
          </div>

          {/* Section 2: Service, Type, Package, Cycle & Contract Number */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
              <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>3. Loại dịch vụ, Loại hình, Gói cước &amp; Chu kỳ</span>
              </span>

              {/* Registration Type */}
              <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-100 gap-0.5">
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, registrationType: 'NEW' }))
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    draft.registrationType === 'NEW'
                      ? 'bg-[#005aab] text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Cấp mới
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({ ...prev, registrationType: 'RENEW' }))
                  }
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition cursor-pointer ${
                    draft.registrationType === 'RENEW'
                      ? 'bg-amber-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gia hạn
                </button>
              </div>
            </div>

            {/* Service Chips */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Dịch vụ VNPT đã nhận diện:
                </span>
                {unmatchedServiceCandidate &&
                  !services.some(
                    (s) => s.toLowerCase() === unmatchedServiceCandidate.toLowerCase()
                  ) && (
                    <button
                      type="button"
                      onClick={async () => {
                        const candidate = unmatchedServiceCandidate.trim();
                        if (!candidate) return;
                        const saved = await onQuickAddService(candidate);
                        const addedName = typeof saved === 'string' && saved.trim() ? saved.trim() : candidate;
                        setDraft((prev) => {
                          if (prev.services.includes(addedName)) return prev;
                          const nextServices = [...prev.services, addedName];
                          const nextNo =
                            !manualContractEdited && nextServices.length > 0
                              ? suggestNextContractNumber(
                                  nextServices,
                                  prev.contractDate,
                                  records,
                                  generatedContracts
                                )
                              : prev.contractNumber;
                          return { ...prev, services: nextServices, contractNumber: nextNo };
                        });
                        setUnmatchedServiceCandidate('');
                      }}
                      className="text-[11px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Thêm "{unmatchedServiceCandidate}" vào danh mục</span>
                    </button>
                  )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Array.from(new Set([...services, ...draft.services])).map((svc) => {
                  const selected = draft.services.includes(svc);
                  return (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => toggleService(svc)}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold transition cursor-pointer ${
                        selected
                          ? 'bg-blue-50 border-[#005aab] text-[#005aab] ring-1 ring-[#005aab]/30'
                          : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                      }`}
                    >
                      {svc}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Package Suggestions from Quotes */}
            {suggestedPackages.length > 0 && (
              <div className="space-y-1">
                <div className="text-[11px] font-semibold text-indigo-700">
                  Gợi ý gói cước từ Báo giá đã tải:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedPackages.slice(0, 6).map((item) => (
                    <button
                      key={`${item.quoteId}_${item.pkg.id}`}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          packageName: item.pkg.packageName,
                          cycleMonths:
                            item.pkg.cycleMonths !== undefined
                              ? String(item.pkg.cycleMonths)
                              : prev.cycleMonths,
                          feePreTax:
                            item.pkg.feePreTax !== undefined
                              ? String(item.pkg.feePreTax)
                              : prev.feePreTax,
                          equipmentFee:
                            item.pkg.equipmentFee !== undefined
                              ? String(item.pkg.equipmentFee)
                              : prev.equipmentFee,
                          equipmentQty:
                            item.pkg.equipmentQty !== undefined
                              ? String(item.pkg.equipmentQty)
                              : prev.equipmentQty,
                        }))
                      }
                      className={`px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer transition ${
                        draft.packageName.trim().toLowerCase() ===
                        item.pkg.packageName.trim().toLowerCase()
                          ? 'bg-indigo-50 border-indigo-400 text-indigo-800 font-semibold'
                          : 'bg-slate-50 hover:bg-indigo-50/70 border-slate-200 text-slate-700'
                      }`}
                    >
                      {item.pkg.packageName}
                      {item.pkg.feePreTax ? ` · ${formatVND(item.pkg.feePreTax)}` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-5">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tên gói cước
                </label>
                <input
                  type="text"
                  value={draft.packageName}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, packageName: e.target.value }))
                  }
                  placeholder="VD: VNPT-CA 3 năm + Token"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold"
                />
              </div>

              <div className="sm:col-span-4">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Chu kỳ (tháng)
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={0}
                    value={draft.cycleMonths}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, cycleMonths: e.target.value }))
                    }
                    className="w-16 h-8 px-2 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
                  />
                  {[6, 12, 24, 36].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, cycleMonths: String(m) }))
                      }
                      className={`px-1.5 h-8 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                        Number(draft.cycleMonths) === m
                          ? 'bg-[#005aab] text-white border-[#005aab]'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {m}T
                    </button>
                  ))}
                </div>
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Phí DV trước thuế
                </label>
                <input
                  type="number"
                  min={0}
                  value={draft.feePreTax}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, feePreTax: e.target.value }))
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-bold text-[#005aab] tabular-nums"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ngày lập HĐ
                </label>
                <input
                  type="date"
                  value={draft.contractDate}
                  onChange={(e) => {
                    const nextDate = e.target.value || getTodayISODate();
                    setDraft((prev) => ({
                      ...prev,
                      contractDate: nextDate,
                      contractNumber: !manualContractEdited
                        ? suggestNextContractNumber(
                            prev.services,
                            nextDate,
                            records,
                            generatedContracts
                          )
                        : prev.contractNumber,
                    }));
                  }}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  SL dịch vụ
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={draft.serviceQty}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, serviceQty: e.target.value }))
                  }
                  onBlur={() =>
                    setDraft((prev) => ({
                      ...prev,
                      serviceQty: formatQtyVN(parseVnIntegerInput(prev.serviceQty, 1, 1)),
                    }))
                  }
                  placeholder="VD: 1, 20.000, 100.000"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Thuế (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.5"
                  value={draft.taxRatePct}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      taxRatePct: e.target.value,
                      serviceTaxOverride: '',
                    }))
                  }
                  onBlur={() =>
                    setDraft((prev) => ({
                      ...prev,
                      taxRatePct: String(resolveTaxRatePct(prev.taxRatePct, DEFAULT_TAX_RATE_PCT)),
                    }))
                  }
                  placeholder="8"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-bold text-amber-700 tabular-nums"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tiền thuế (đ)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={
                    hasManualTaxOvr ? draft.serviceTaxOverride : formatQtyVN(autoServiceTax)
                  }
                  onFocus={(e) => {
                    if (!hasManualTaxOvr) {
                      setDraft((prev) => ({
                        ...prev,
                        serviceTaxOverride: formatQtyVN(autoServiceTax),
                      }));
                    }
                    e.currentTarget.select();
                  }}
                  onChange={(e) => {
                    const raw = e.target.value;
                    setDraft((prev) => {
                      const amt = parseVnIntegerInput(raw, -1, 0);
                      const nextPct =
                        raw.trim() !== '' && subtotalPreTax > 0 && amt >= 0
                          ? String(
                              computeTaxRatePctFromAmount(amt, subtotalPreTax, taxRateNum)
                            )
                          : prev.taxRatePct;
                      return { ...prev, serviceTaxOverride: raw, taxRatePct: nextPct };
                    });
                  }}
                  onBlur={() =>
                    setDraft((prev) => {
                      if (prev.serviceTaxOverride.trim() === '') {
                        return { ...prev, serviceTaxOverride: '' };
                      }
                      const parsed = parseVnIntegerInput(prev.serviceTaxOverride, -1, 0);
                      return {
                        ...prev,
                        serviceTaxOverride: parsed >= 0 ? formatQtyVN(parsed) : '',
                      };
                    })
                  }
                  placeholder="Tự tính"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 text-right tabular-nums"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Số hợp đồng gợi ý tự động
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="text"
                    value={draft.contractNumber}
                    onChange={(e) => {
                      setManualContractEdited(true);
                      setDraft((prev) => ({ ...prev, contractNumber: e.target.value }));
                    }}
                    placeholder="Tự gợi ý theo loại dịch vụ..."
                    className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono font-semibold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setManualContractEdited(false);
                      setDraft((prev) => ({
                        ...prev,
                        contractNumber: suggestNextContractNumber(
                          prev.services,
                          prev.contractDate,
                          records,
                          generatedContracts
                        ),
                      }));
                    }}
                    title="Gợi ý lại số hợp đồng"
                    className="h-8 px-2.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Gợi ý</span>
                  </button>
                </div>
              </div>

              <div className="sm:col-span-12">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ghi chú công việc
                </label>
                <input
                  type="text"
                  value={draft.note}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, note: e.target.value }))
                  }
                  placeholder="Ghi chú thêm (nếu có)..."
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Action Footer */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2.5">
            <div className="text-xs text-slate-600 tabular-nums flex flex-wrap items-center gap-x-2">
              <span>
                Đơn giá trước thuế:{' '}
                <strong className="text-slate-900">{formatVND(subtotalPreTax)}</strong>
              </span>
              <span className="text-slate-300">·</span>
              <span>
                Tổng tiền sau thuế ({taxRateNum}%):{' '}
                <strong className="text-[#005aab]">{formatVND(totalAfterTax)}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  void onCreateWorkRecord(draft, {
                    openWordExportAfterSave: false,
                    openFullModal: true,
                  })
                }
                className="h-9 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Mở form chi tiết</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void onCreateWorkRecord(draft, {
                    openWordExportAfterSave: false,
                    openFullModal: false,
                  })
                }
                className="h-9 px-3 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Đưa vào Công việc</span>
              </button>

              <button
                type="button"
                onClick={() => void onExportContractOnly(draft)}
                className="h-9 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
              >
                <FileSignature className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Xuất Hợp đồng</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void onCreateWorkRecord(draft, {
                    openWordExportAfterSave: true,
                    openFullModal: false,
                  })
                }
                className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Lưu CV &amp; Xuất HĐ</span>
              </button>
            </div>
          </div>
        </div>
      </div>
      )}
        </div>
      </div>
    </section>
  );
};
