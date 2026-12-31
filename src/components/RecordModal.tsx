import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Contact,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FilePlus2,
  FileSignature,
  Globe,
  KeyRound,
  Loader2,
  MapPin,
  Navigation,
  Paperclip,
  Plus,
  PlusCircle,
  QrCode,
  ReceiptText,
  Save,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import {
  EnterpriseSearchCandidate,
  EnterpriseSearchLookupResult,
  TaxMatchCheckResult,
  isEnterpriseTaxIdFormat,
  lookupEnterpriseByTaxId,
  lookupEnterpriseWithSearchGrounding,
  verifySingleTaxMatch,
} from '../utils/taxLookup';
import {
  ContractAttachment,
  ContractRecord,
  CustomerDirectoryItem,
  SavedCustomerEntry,
  ToastType,
  TokenInventoryItem,
} from '../types';
import {
  DEFAULT_TAX_RATE_PCT,
  buildCustomerDirectory,
  computeTaxRatePctFromAmount,
  formatDateVN,
  formatPeriodLabel,
  formatQtyVN,
  formatVND,
  getDefaultTaxRatePct,
  getTodayISODate,
  getYearMonth,
  isPeriodLocked,
  parseRecordServices,
  parseVNDateInputToISO,
  parseVnIntegerInput,
  resolveTaxRatePct,
  suggestNextContractNumber,
} from '../utils/formatters';
import {
  ParsedEInvoiceData,
  inferCycleMonthsFromDescription,
  matchVnptServicesFromDescription,
  normalizeEInvoiceDateToISO,
  parseEInvoiceFile,
} from '../utils/invoiceParser';
import { fileToAttachment, MAX_ATTACHMENTS_PER_RECORD } from '../utils/attachments';
import {
  CustomerOcrCandidate,
  ExtractedCustomerInfo,
  OcrSideHint,
  extractCustomerFromDataUrl,
  OCR_DOC_TYPE_LABELS,
  prepareFileForOcr,
} from '../utils/ocr';
import { AttachmentsEditor } from './AttachmentsEditor';
import { CameraCaptureModal } from './CameraCaptureModal';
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
import {
  CCCD_ISSUE_PLACE_SUGGESTIONS,
  DateTextWithPicker,
} from './DateTextWithPicker';
import {
  CustomWordTemplateMeta,
  findMatchingCustomTemplate,
} from '../utils/wordTemplateStore';
import {
  getAutoDeductedQtyForContract,
  getTokenInStockCount,
  isVnptCaServicesList,
} from '../utils/tokenInventory';
import {
  QuoteConversionPrefill,
  QuotePackageItem,
  QuoteTemplateMeta,
  SuggestedQuotePackage,
  collectSuggestedPackages,
  getQuoteBinary,
  getQuotePackages,
  sortQuotesForServices,
} from '../utils/quoteStore';
import { safeStorage } from '../services/storage';
import { GeneratedContractMeta } from '../utils/generatedContractStore';

export interface DraftConversionPrefill {
  generatedContractId?: string;
  displayName?: string;
  contractNumber?: string;
  contractDate?: string;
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
  registrationType?: 'NEW' | 'RENEW';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  services?: string[];
  serviceQty?: number;
  packageName?: string;
  cycleMonths?: number;
  feePreTax?: number;
  taxRatePct?: number;
  serviceTaxOverride?: number;
  equipmentFee?: number;
  equipmentQty?: number;
  preferredTemplateId?: string;
  paymentCode?: string;
  subscriberCode?: string;
  invoiceNo?: string;
  invoiceDate?: string;
  note?: string;
  sourceBadge?: string;
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  serviceSerial?: string;
  serviceAccount?: string;
}

interface RecordModalProps {
  open: boolean;
  editingRecord: ContractRecord | null;
  allRecords: ContractRecord[];
  generatedContracts?: GeneratedContractMeta[];
  savedCustomers?: SavedCustomerEntry[];
  prefillCustomer?: CustomerDirectoryItem | null;
  prefillInvoice?: ParsedEInvoiceData | null;
  prefillDraft?: DraftConversionPrefill | null;
  prefillQuote?: QuoteConversionPrefill | null;
  targetUsername?: string;
  services: string[];
  docStatuses: string[];
  lockedPeriods: Record<string, boolean>;
  wordTemplates?: CustomWordTemplateMeta[];
  quotes?: QuoteTemplateMeta[];
  onOpenTemplatesMenu?: () => void;
  onOpenQuotesMenu?: () => void;
  onClose: () => void;
  onSave: (
    record: ContractRecord,
    isEdit: boolean,
    options?: { openWordExport?: boolean }
  ) => Promise<void>;
  onOpenCustomOption: (type: 'service' | 'docStatus') => void;
  onQuickAddService: (serviceName: string) => Promise<string>;
  onLinkCustomer?: (payload: {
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
    handoverContactPhone?: string;
    handoverContactEmail?: string;
    handoverContactIdCard?: string;
    handoverContactIdDate?: string;
    customerLat?: number;
    customerLng?: number;
    customerLocationNote?: string;
    onebssCustomerCode?: string;
    attachments: ContractAttachment[];
  }) => Promise<void> | void;
  tokenInventory?: TokenInventoryItem[];
  onIssueTokenFromInventory?: (
    tokenId: string,
    info: { customerName: string; taxId: string; contractId?: string }
  ) => Promise<void> | void;
  autoOpenCamera?: boolean;
  onAutoOpenCameraConsumed?: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const RecordModal: React.FC<RecordModalProps> = ({
  open,
  editingRecord,
  allRecords,
  generatedContracts = [],
  savedCustomers = [],
  prefillCustomer = null,
  prefillInvoice = null,
  prefillDraft = null,
  prefillQuote = null,
  targetUsername = '',
  services,
  docStatuses,
  lockedPeriods,
  wordTemplates = [],
  quotes = [],
  onOpenTemplatesMenu,
  onOpenQuotesMenu,
  onClose,
  onSave,
  onOpenCustomOption,
  onQuickAddService,
  onLinkCustomer,
  tokenInventory = [],
  onIssueTokenFromInventory,
  autoOpenCamera = false,
  onAutoOpenCameraConsumed,
  showToast,
}) => {
  const [contractDate, setContractDate] = useState(getTodayISODate());
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [docStatus, setDocStatus] = useState('Đủ hồ sơ');
  const [paymentCode, setPaymentCode] = useState('');
  const [subscriberCode, setSubscriberCode] = useState('');
  const [onebssTransactionCode, setOnebssTransactionCode] = useState('');
  const [onebssCustomerCode, setOnebssCustomerCode] = useState('');
  const [selectedInventoryTokenId, setSelectedInventoryTokenId] = useState('');
  const [taxId, setTaxId] = useState('');
  const [customerName, setCustomerName] = useState('');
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
  const [contractNumber, setContractNumber] = useState('');
  const [customerCategory, setCustomerCategory] = useState<'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL'>('INDIVIDUAL_IN_ORG');
  const [registrationType, setRegistrationType] = useState<'NEW' | 'RENEW'>('NEW');
  const [handoverContactName, setHandoverContactName] = useState('');
  const [handoverContactTitle, setHandoverContactTitle] = useState('');
  const [handoverContactPhone, setHandoverContactPhone] = useState('');
  const [handoverContactEmail, setHandoverContactEmail] = useState('');
  const [handoverContactIdCard, setHandoverContactIdCard] = useState('');
  const [handoverContactIdDate, setHandoverContactIdDate] = useState('');
  const [customerLat, setCustomerLat] = useState<number | undefined>(undefined);
  const [customerLng, setCustomerLng] = useState<number | undefined>(undefined);
  const [customerLocationNote, setCustomerLocationNote] = useState('');
  const [gpsCoordInput, setGpsCoordInput] = useState('');
  const [gpsLoading, setGpsLoading] = useState(false);
  const [serviceSerial, setServiceSerial] = useState('');
  const [serviceAccount, setServiceAccount] = useState('');
  const [servicePassword, setServicePassword] = useState('');
  const [servicePortalUrl, setServicePortalUrl] = useState('');
  const [showServicePassword, setShowServicePassword] = useState(false);
  const [showHandoverVault, setShowHandoverVault] = useState(false);
  const [showLegalDetails, setShowLegalDetails] = useState(false);
  const [activeModalTab, setActiveModalTab] = useState<'core' | 'legal' | 'attachments'>('core');

  const [cycleMonths, setCycleMonths] = useState('12');
  const [serviceQty, setServiceQty] = useState('1');
  const [packageName, setPackageName] = useState('');
  const [feePreTax, setFeePreTax] = useState('');
  const [taxRatePct, setTaxRatePct] = useState(() => String(getDefaultTaxRatePct()));
  const manualTaxRateRef = useRef(false);
  const [serviceTaxOverride, setServiceTaxOverride] = useState('');
  const [equipmentFee, setEquipmentFee] = useState('0');
  const [equipmentQty, setEquipmentQty] = useState('0');
  const [showEquipmentFields, setShowEquipmentFields] = useState(false);
  const [invoiceDateText, setInvoiceDateText] = useState('');
  const [invoiceDateISO, setInvoiceDateISO] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [paymentDateText, setPaymentDateText] = useState('');
  const [paymentDateISO, setPaymentDateISO] = useState('');
  const [unitSalaryPct, setUnitSalaryPct] = useState('10');
  const [commissionPct, setCommissionPct] = useState('0');
  const [note, setNote] = useState('');
  const [attachments, setAttachments] = useState<ContractAttachment[]>([]);
  const [preferredTemplateId, setPreferredTemplateId] = useState('');
  const [selectedQuoteId, setSelectedQuoteId] = useState('');
  const [appliedQuoteBanner, setAppliedQuoteBanner] = useState<{
    id: string;
    name: string;
    fileName: string;
  } | null>(null);
  const [quoteActionBusy, setQuoteActionBusy] = useState(false);
  const [pkgQuickFilter, setPkgQuickFilter] = useState('');
  const [showAllQuickPackages, setShowAllQuickPackages] = useState(false);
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
  const manualTemplateOverrideRef = useRef(false);
  const manualContractNumberRef = useRef(false);

  // Directory lookup state
  const [custDirSearch, setCustDirSearch] = useState('');
  const [custDirOpen, setCustDirOpen] = useState(false);
  const [historyBadgeCount, setHistoryBadgeCount] = useState<number | null>(null);

  // Multi-service dropdown state
  const [svcDropdownOpen, setSvcDropdownOpen] = useState(false);
  const [svcSearch, setSvcSearch] = useState('');

  // E-Invoice XML / PDF & Camera Field OCR import state
  const [invoiceParsing, setInvoiceParsing] = useState(false);
  const [taxOnlineLookingUp, setTaxOnlineLookingUp] = useState(false);
  const [aiEnterpriseQuery, setAiEnterpriseQuery] = useState('');
  const [mobileShowCompanySearch, setMobileShowCompanySearch] = useState(false);
  const [aiEnterpriseLoading, setAiEnterpriseLoading] = useState(false);
  const [aiEnterpriseResult, setAiEnterpriseResult] = useState<EnterpriseSearchLookupResult | null>(
    null
  );
  const [aiEnterpriseError, setAiEnterpriseError] = useState('');
  const [selectedGroundedKey, setSelectedGroundedKey] = useState('');
  const [taxMatchCheck, setTaxMatchCheck] = useState<{
    loading: boolean;
    result: TaxMatchCheckResult | null;
  }>({ loading: false, result: null });
  const [fieldOcrScanning, setFieldOcrScanning] = useState(false);
  const [fieldOcrProgress, setFieldOcrProgress] = useState('');
  const [fieldCameraModalOpen, setFieldCameraModalOpen] = useState(false);
  const [qrScanOpen, setQrScanOpen] = useState(false);
  const [qrScanMode, setQrScanMode] = useState<'auto' | 'serial'>('auto');
  const [appliedInvoiceInfo, setAppliedInvoiceInfo] = useState<ParsedEInvoiceData | null>(null);
  const [appliedFieldOcrInfo, setAppliedFieldOcrInfo] = useState<ExtractedCustomerInfo | null>(null);

  const custDirWrapperRef = useRef<HTMLDivElement>(null);
  const multiSvcWrapperRef = useRef<HTMLDivElement>(null);
  const svcSearchInputRef = useRef<HTMLInputElement>(null);
  const aiEnterpriseInputRef = useRef<HTMLInputElement>(null);
  const feePreTaxRef = useRef<HTMLInputElement>(null);
  const invoiceDateRef = useRef<HTMLInputElement>(null);
  const paymentDateRef = useRef<HTMLInputElement>(null);
  const invoiceFileInputRef = useRef<HTMLInputElement>(null);
  const initializedSessionKeyRef = useRef<string | null>(null);

  const customerDirectory = useMemo(
    () => buildCustomerDirectory(allRecords, savedCustomers),
    [allRecords, savedCustomers]
  );

  useEffect(() => {
    if (!open || !isEnterpriseTaxIdFormat(taxId)) {
      setTaxMatchCheck({ loading: false, result: null });
      return;
    }
    let cancelled = false;
    setTaxMatchCheck((prev) => ({ ...prev, loading: true }));
    const timer = window.setTimeout(() => {
      void verifySingleTaxMatch(taxId, customerName.trim()).then((res) => {
        if (!cancelled) {
          setTaxMatchCheck({ loading: false, result: res });
        }
      });
    }, 550);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, taxId, customerName]);

  useEffect(() => {
    if (open && autoOpenCamera) {
      setFieldCameraModalOpen(true);
      onAutoOpenCameraConsumed?.();
    }
  }, [open, autoOpenCamera, onAutoOpenCameraConsumed]);

  useEffect(() => {
    if (!open) {
      initializedSessionKeyRef.current = null;
      setShowEquipmentFields(false);
      setActiveModalTab('core');
      setAiEnterpriseQuery('');
      setMobileShowCompanySearch(false);
      setAiEnterpriseLoading(false);
      setAiEnterpriseResult(null);
      setAiEnterpriseError('');
      setSelectedGroundedKey('');
      return;
    }

    const sessionKey = editingRecord
      ? `edit:${editingRecord.id}`
      : prefillDraft
        ? `draft:${prefillDraft.generatedContractId || ''}:${prefillDraft.taxId || ''}:${prefillDraft.customerName || ''}`
        : prefillQuote
          ? `quote:${prefillQuote.quoteId}:${prefillQuote.selectedPackageId || prefillQuote.packageName || ''}`
          : prefillInvoice
            ? `inv:${prefillInvoice.fileName || ''}:${prefillInvoice.invoiceNo || ''}:${prefillInvoice.taxId || ''}`
            : prefillCustomer
              ? `cust:${prefillCustomer.taxId || ''}:${prefillCustomer.customerName || ''}`
              : 'new';

    if (initializedSessionKeyRef.current === sessionKey) {
      return;
    }
    initializedSessionKeyRef.current = sessionKey;

    setCustDirSearch('');
    setCustDirOpen(false);
    setSvcDropdownOpen(false);
    setSvcSearch('');
    setAiEnterpriseQuery('');
    setMobileShowCompanySearch(false);
    setAiEnterpriseLoading(false);
    setAiEnterpriseResult(null);
    setAiEnterpriseError('');
    setSelectedGroundedKey('');

    if (editingRecord) {
      setContractDate(editingRecord.contractDate || getTodayISODate());
      setDocStatus(editingRecord.docStatus || docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode(editingRecord.paymentCode || '');
      setSubscriberCode(editingRecord.subscriberCode || '');
      setOnebssTransactionCode(editingRecord.onebssTransactionCode || '');
      setSelectedInventoryTokenId('');
      setSelectedServices(parseRecordServices(editingRecord));
      const cleanTax = String(editingRecord.taxId || '').trim().toLowerCase();
      const found = cleanTax
        ? customerDirectory.find((c) => c.taxId && c.taxId.toLowerCase() === cleanTax)
        : null;
      setOnebssCustomerCode(editingRecord.onebssCustomerCode || found?.onebssCustomerCode || '');

      setTaxId(editingRecord.taxId || '');
      setCustomerName(editingRecord.customerName || '');
      const nextAddr = editingRecord.customerAddress || found?.customerAddress || '';
      const nextRep = editingRecord.representativeName || found?.representativeName || '';
      const nextRepTitle = editingRecord.representativeTitle || found?.representativeTitle || '';
      const nextRepIdCard = editingRecord.representativeIdCard || found?.representativeIdCard || '';
      const nextRepIdDate = editingRecord.representativeIdDate || found?.representativeIdDate || '';
      const nextRepIdPlace = editingRecord.representativeIdPlace || found?.representativeIdPlace || '';
      const nextPhone = editingRecord.customerPhone || found?.customerPhone || '';
      const nextEmail = editingRecord.customerEmail || found?.customerEmail || '';
      const nextWebsite = editingRecord.customerWebsite || found?.customerWebsite || '';
      const nextBankAcc = editingRecord.customerBankAccount || found?.customerBankAccount || '';
      const nextBankName = editingRecord.customerBankName || found?.customerBankName || '';
      const nextBizLic = editingRecord.businessLicenseNo || found?.businessLicenseNo || '';
      const nextAuthDoc = editingRecord.authorizationDoc || found?.authorizationDoc || '';
      const nextCat = editingRecord.customerCategory || found?.customerCategory || 'INDIVIDUAL_IN_ORG';
      setCustomerAddress(nextAddr);
      setRepresentativeName(nextRep);
      setRepresentativeTitle(nextRepTitle);
      setRepresentativeIdCard(nextRepIdCard);
      setRepresentativeIdDate(nextRepIdDate);
      setRepresentativeIdPlace(nextRepIdPlace);
      setCustomerPhone(nextPhone);
      setCustomerEmail(nextEmail);
      setCustomerWebsite(nextWebsite);
      setCustomerBankAccount(nextBankAcc);
      setCustomerBankName(nextBankName);
      setBusinessLicenseNo(nextBizLic);
      setAuthorizationDoc(nextAuthDoc);
      setContractNumber(editingRecord.contractNumber || '');
      setCustomerCategory(nextCat);
      setRegistrationType(editingRecord.registrationType || 'NEW');
      setHandoverContactName(editingRecord.handoverContactName || found?.handoverContactName || '');
      setHandoverContactTitle(editingRecord.handoverContactTitle || found?.handoverContactTitle || '');
      setHandoverContactPhone(editingRecord.handoverContactPhone || found?.handoverContactPhone || '');
      setHandoverContactEmail(editingRecord.handoverContactEmail || found?.handoverContactEmail || '');
      setHandoverContactIdCard(
        editingRecord.handoverContactIdCard || found?.handoverContactIdCard || ''
      );
      setHandoverContactIdDate(
        editingRecord.handoverContactIdDate || found?.handoverContactIdDate || ''
      );
      const editLat = hasValidCoordinates(editingRecord.customerLat, editingRecord.customerLng)
        ? editingRecord.customerLat
        : hasValidCoordinates(found?.customerLat, found?.customerLng)
          ? found?.customerLat
          : undefined;
      const editLng = hasValidCoordinates(editingRecord.customerLat, editingRecord.customerLng)
        ? editingRecord.customerLng
        : hasValidCoordinates(found?.customerLat, found?.customerLng)
          ? found?.customerLng
          : undefined;
      setCustomerLat(editLat);
      setCustomerLng(editLng);
      setCustomerLocationNote(
        editingRecord.customerLocationNote || found?.customerLocationNote || ''
      );
      setGpsCoordInput(
        hasValidCoordinates(editLat, editLng) ? formatCoordinates(editLat, editLng) : ''
      );
      setServiceSerial(editingRecord.serviceSerial || '');
      setServiceAccount(editingRecord.serviceAccount || '');
      setServicePassword(editingRecord.servicePassword || '');
      setServicePortalUrl(editingRecord.servicePortalUrl || '');
      setShowServicePassword(false);
      setShowHandoverVault(
        Boolean(
          editingRecord.serviceSerial ||
            editingRecord.serviceAccount ||
            editingRecord.servicePassword ||
            editingRecord.servicePortalUrl
        )
      );
      manualContractNumberRef.current = Boolean(editingRecord.contractNumber?.trim());
      setShowLegalDetails(
        Boolean(
          nextAddr ||
            nextRep ||
            nextRepIdCard ||
            nextPhone ||
            editingRecord.contractNumber ||
            nextBankAcc ||
            nextBizLic
        )
      );

      setCycleMonths(String(Number(editingRecord.cycleMonths) >= 0 ? Number(editingRecord.cycleMonths) : 12));
      setServiceQty(formatQtyVN(parseVnIntegerInput(editingRecord.serviceQty, 1, 1)));
      setPackageName(editingRecord.packageName || '');
      setFeePreTax(String(Number(editingRecord.feePreTax) || 0));
      manualTaxRateRef.current = true;
      setTaxRatePct(
        String(
          resolveTaxRatePct(
            editingRecord.taxRatePct,
            getDefaultTaxRatePct(editingRecord.contractDate || editingRecord.invoiceDate || '2026-12-31')
          )
        )
      );
      setServiceTaxOverride(
        editingRecord.serviceTaxOverride !== undefined &&
          editingRecord.serviceTaxOverride !== null &&
          Number.isFinite(Number(editingRecord.serviceTaxOverride))
          ? formatQtyVN(Math.max(0, Math.round(Number(editingRecord.serviceTaxOverride))))
          : ''
      );
      setEquipmentFee(String(Number(editingRecord.equipmentFee) || 0));
      setEquipmentQty(String(Number(editingRecord.equipmentQty) || 0));

      const invIso = editingRecord.invoiceDate || '';
      setInvoiceDateISO(invIso);
      setInvoiceDateText(invIso ? formatDateVN(invIso) : '');
      setInvoiceNo(editingRecord.invoiceNo || '');

      const payIso = editingRecord.paymentDate || '';
      setPaymentDateISO(payIso);
      setPaymentDateText(payIso ? formatDateVN(payIso) : '');

      setUnitSalaryPct(String(Number(editingRecord.unitSalaryPct) || 0));
      setCommissionPct(String(Number(editingRecord.commissionPct) || 0));
      setNote(editingRecord.note || '');
      setAttachments(Array.isArray(editingRecord.attachments) ? editingRecord.attachments : []);
      if (editingRecord.preferredTemplateId) {
        setPreferredTemplateId(editingRecord.preferredTemplateId);
        manualTemplateOverrideRef.current = true;
      } else {
        const autoTpl = findMatchingCustomTemplate(
          wordTemplates,
          parseRecordServices(editingRecord),
          'CONTRACT'
        );
        setPreferredTemplateId(autoTpl ? autoTpl.id : '');
        manualTemplateOverrideRef.current = false;
      }

      setHistoryBadgeCount(found ? found.contractCount : null);
      setAppliedInvoiceInfo(null);
      setAppliedFieldOcrInfo(null);
      setSelectedQuoteId('');
      setAppliedQuoteBanner(null);
      setInvoiceParsing(false);
      setFieldOcrScanning(false);
    } else if (prefillInvoice) {
      const invIso = prefillInvoice.invoiceDate || '';
      const matchedSvcs = matchVnptServicesFromDescription(
        prefillInvoice.serviceDescription,
        services
      );
      const inferredCycle = inferCycleMonthsFromDescription(
        prefillInvoice.serviceDescription
      );
      const cleanTax = String(prefillInvoice.taxId || '').trim().toLowerCase();
      const found = cleanTax
        ? customerDirectory.find((c) => c.taxId && c.taxId.toLowerCase() === cleanTax)
        : null;

      setContractDate(invIso || getTodayISODate());
      setSelectedServices(matchedSvcs);
      setDocStatus(docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode(prefillInvoice.customerCode || '');
      setSubscriberCode('');
      setOnebssTransactionCode('');
      setOnebssCustomerCode(found?.onebssCustomerCode || '');
      setSelectedInventoryTokenId('');
      setTaxId(prefillInvoice.taxId || '');
      setCustomerName(prefillInvoice.customerName || found?.customerName || '');
      const invAddr = prefillInvoice.customerAddress || found?.customerAddress || '';
      const invPhone = prefillInvoice.customerPhone || found?.customerPhone || '';
      const invEmail = prefillInvoice.customerEmail || found?.customerEmail || '';
      setCustomerAddress(invAddr);
      setRepresentativeName(found?.representativeName || '');
      setRepresentativeTitle(found?.representativeTitle || '');
      setRepresentativeIdCard(found?.representativeIdCard || '');
      setRepresentativeIdDate(found?.representativeIdDate || '');
      setRepresentativeIdPlace(found?.representativeIdPlace || '');
      setCustomerPhone(invPhone);
      setCustomerEmail(invEmail);
      setCustomerWebsite(found?.customerWebsite || '');
      setCustomerBankAccount(found?.customerBankAccount || '');
      setCustomerBankName(found?.customerBankName || '');
      setBusinessLicenseNo(found?.businessLicenseNo || '');
      setAuthorizationDoc(found?.authorizationDoc || '');
      setContractNumber('');
      setCustomerCategory(found?.customerCategory || 'INDIVIDUAL_IN_ORG');
      setRegistrationType('NEW');
      setHandoverContactName(found?.handoverContactName || '');
      setHandoverContactTitle(found?.handoverContactTitle || '');
      setHandoverContactPhone(found?.handoverContactPhone || '');
      setHandoverContactEmail(found?.handoverContactEmail || '');
      setHandoverContactIdCard(found?.handoverContactIdCard || '');
      setHandoverContactIdDate(found?.handoverContactIdDate || '');
      const invLat = hasValidCoordinates(found?.customerLat, found?.customerLng)
        ? found?.customerLat
        : undefined;
      const invLng = hasValidCoordinates(found?.customerLat, found?.customerLng)
        ? found?.customerLng
        : undefined;
      setCustomerLat(invLat);
      setCustomerLng(invLng);
      setCustomerLocationNote(found?.customerLocationNote || '');
      setGpsCoordInput(
        hasValidCoordinates(invLat, invLng) ? formatCoordinates(invLat, invLng) : ''
      );
      setServiceSerial('');
      setServiceAccount('');
      setServicePassword('');
      setServicePortalUrl('');
      setShowServicePassword(false);
      setShowHandoverVault(false);
      manualContractNumberRef.current = false;
      setShowLegalDetails(
        Boolean(invAddr || invPhone || found?.representativeName || found?.representativeIdCard)
      );
      setCycleMonths(String(inferredCycle ?? 12));
      setServiceQty('1');
      setPackageName(prefillInvoice.serviceDescription || '');
      setFeePreTax(prefillInvoice.feePreTax > 0 ? String(prefillInvoice.feePreTax) : '');
      const inferredTaxPct = (() => {
        const pre = Number(prefillInvoice.feePreTax) || 0;
        const post = Number(prefillInvoice.totalAfterTax) || 0;
        if (pre > 0 && post >= pre) {
          const ratioPct = ((post - pre) / pre) * 100;
          const common = [0, 5, 8, 10];
          const near = common.find((r) => Math.abs(ratioPct - r) < 0.25);
          if (near !== undefined) return near;
          return Math.round(ratioPct * 100) / 100;
        }
        return getDefaultTaxRatePct(invIso || getTodayISODate());
      })();
      manualTaxRateRef.current = Boolean(
        (Number(prefillInvoice.feePreTax) || 0) > 0 &&
          (Number(prefillInvoice.totalAfterTax) || 0) >= (Number(prefillInvoice.feePreTax) || 0)
      );
      setTaxRatePct(String(inferredTaxPct));
      const preInv = Number(prefillInvoice.feePreTax) || 0;
      const postInv = Number(prefillInvoice.totalAfterTax) || 0;
      if (
        preInv > 0 &&
        postInv >= preInv &&
        Math.round(preInv * (1 + inferredTaxPct / 100)) !== Math.round(postInv)
      ) {
        setServiceTaxOverride(formatQtyVN(Math.round(postInv - preInv)));
      } else {
        setServiceTaxOverride('');
      }
      setEquipmentFee('0');
      setEquipmentQty('0');
      setInvoiceDateISO(invIso);
      setInvoiceDateText(invIso ? formatDateVN(invIso) : '');
      setInvoiceNo(prefillInvoice.invoiceNo || '');
      setPaymentDateText('');
      setPaymentDateISO('');
      setUnitSalaryPct('10');
      setCommissionPct('0');
      setNote('');
      setAttachments(
        found?.savedAttachments ? [...found.savedAttachments] : []
      );
      const autoInvTpl = findMatchingCustomTemplate(wordTemplates, matchedSvcs, 'CONTRACT');
      setPreferredTemplateId(autoInvTpl ? autoInvTpl.id : '');
      manualTemplateOverrideRef.current = false;
      setHistoryBadgeCount(found ? found.contractCount : null);
      setAppliedInvoiceInfo(prefillInvoice);
      setAppliedFieldOcrInfo(null);
      setSelectedQuoteId('');
      setAppliedQuoteBanner(null);
      setInvoiceParsing(false);
      setFieldOcrScanning(false);
    } else if (prefillDraft) {
      const cleanTax = String(prefillDraft.taxId || '').trim().toLowerCase();
      const found = cleanTax
        ? customerDirectory.find((c) => c.taxId && c.taxId.toLowerCase() === cleanTax)
        : customerDirectory.find(
            (c) =>
              c.customerName &&
              prefillDraft.customerName &&
              c.customerName.trim().toLowerCase() === prefillDraft.customerName.trim().toLowerCase()
          );

      const matchedSvcs =
        Array.isArray(prefillDraft.services) && prefillDraft.services.length > 0
          ? prefillDraft.services.filter(Boolean)
          : found?.lastServices?.slice(0, 1) || [];

      setContractDate(prefillDraft.contractDate || getTodayISODate());
      setSelectedServices(matchedSvcs);
      setDocStatus(docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode(prefillDraft.paymentCode || '');
      setSubscriberCode(prefillDraft.subscriberCode || '');
      setOnebssTransactionCode(prefillDraft.onebssTransactionCode || '');
      setOnebssCustomerCode(prefillDraft.onebssCustomerCode || found?.onebssCustomerCode || '');
      setTaxId(prefillDraft.taxId || found?.taxId || '');
      setCustomerName(prefillDraft.customerName || found?.customerName || '');
      const nextAddr = prefillDraft.customerAddress || found?.customerAddress || '';
      const nextRep = prefillDraft.representativeName || found?.representativeName || '';
      const nextRepTitle = prefillDraft.representativeTitle || found?.representativeTitle || '';
      const nextRepIdCard = prefillDraft.representativeIdCard || found?.representativeIdCard || '';
      const nextRepIdDate = prefillDraft.representativeIdDate || found?.representativeIdDate || '';
      const nextRepIdPlace = prefillDraft.representativeIdPlace || found?.representativeIdPlace || '';
      const nextPhone = prefillDraft.customerPhone || found?.customerPhone || '';
      const nextEmail = prefillDraft.customerEmail || found?.customerEmail || '';
      setCustomerAddress(nextAddr);
      setRepresentativeName(nextRep);
      setRepresentativeTitle(nextRepTitle);
      setRepresentativeIdCard(nextRepIdCard);
      setRepresentativeIdDate(nextRepIdDate);
      setRepresentativeIdPlace(nextRepIdPlace);
      setCustomerPhone(nextPhone);
      setCustomerEmail(nextEmail);
      setCustomerWebsite(prefillDraft.customerWebsite || found?.customerWebsite || '');
      setCustomerBankAccount(prefillDraft.customerBankAccount || found?.customerBankAccount || '');
      setCustomerBankName(prefillDraft.customerBankName || found?.customerBankName || '');
      setBusinessLicenseNo(prefillDraft.businessLicenseNo || found?.businessLicenseNo || '');
      setAuthorizationDoc(prefillDraft.authorizationDoc || found?.authorizationDoc || '');
      setContractNumber(prefillDraft.contractNumber || '');
      setCustomerCategory(prefillDraft.customerCategory || found?.customerCategory || 'INDIVIDUAL_IN_ORG');
      setRegistrationType(prefillDraft.registrationType || 'NEW');
      setHandoverContactName(prefillDraft.handoverContactName || found?.handoverContactName || '');
      setHandoverContactTitle(prefillDraft.handoverContactTitle || found?.handoverContactTitle || '');
      setHandoverContactPhone(prefillDraft.handoverContactPhone || found?.handoverContactPhone || '');
      setHandoverContactEmail(prefillDraft.handoverContactEmail || found?.handoverContactEmail || '');
      setHandoverContactIdCard(
        prefillDraft.handoverContactIdCard || found?.handoverContactIdCard || ''
      );
      setHandoverContactIdDate(
        prefillDraft.handoverContactIdDate || found?.handoverContactIdDate || ''
      );
      const draftLat = hasValidCoordinates(found?.customerLat, found?.customerLng)
        ? found?.customerLat
        : undefined;
      const draftLng = hasValidCoordinates(found?.customerLat, found?.customerLng)
        ? found?.customerLng
        : undefined;
      setCustomerLat(draftLat);
      setCustomerLng(draftLng);
      setCustomerLocationNote(found?.customerLocationNote || '');
      setGpsCoordInput(
        hasValidCoordinates(draftLat, draftLng) ? formatCoordinates(draftLat, draftLng) : ''
      );
      setServiceSerial(prefillDraft.serviceSerial || '');
      setServiceAccount(prefillDraft.serviceAccount || '');
      setServicePassword('');
      setServicePortalUrl('');
      setShowServicePassword(false);
      setShowHandoverVault(Boolean(prefillDraft.serviceSerial || prefillDraft.serviceAccount));
      manualContractNumberRef.current = Boolean(prefillDraft.contractNumber?.trim());
      setShowLegalDetails(
        Boolean(
          nextAddr ||
            nextRep ||
            nextRepIdCard ||
            nextPhone ||
            prefillDraft.contractNumber ||
            prefillDraft.businessLicenseNo
        )
      );
      setCycleMonths(
        String(
          typeof prefillDraft.cycleMonths === 'number' && prefillDraft.cycleMonths >= 0
            ? prefillDraft.cycleMonths
            : 12
        )
      );
      setServiceQty(formatQtyVN(parseVnIntegerInput(prefillDraft.serviceQty, 1, 1)));
      setPackageName(prefillDraft.packageName || '');
      setFeePreTax(
        prefillDraft.feePreTax && prefillDraft.feePreTax > 0 ? String(prefillDraft.feePreTax) : ''
      );
      manualTaxRateRef.current = prefillDraft.taxRatePct !== undefined;
      setTaxRatePct(
        String(
          resolveTaxRatePct(
            prefillDraft.taxRatePct,
            getDefaultTaxRatePct(prefillDraft.contractDate || getTodayISODate())
          )
        )
      );
      setServiceTaxOverride(
        prefillDraft.serviceTaxOverride !== undefined &&
          prefillDraft.serviceTaxOverride !== null &&
          Number.isFinite(Number(prefillDraft.serviceTaxOverride))
          ? formatQtyVN(Math.max(0, Math.round(Number(prefillDraft.serviceTaxOverride))))
          : ''
      );
      setEquipmentFee(
        String(prefillDraft.equipmentFee && prefillDraft.equipmentFee > 0 ? prefillDraft.equipmentFee : 0)
      );
      setEquipmentQty(
        String(
          prefillDraft.equipmentQty && prefillDraft.equipmentQty > 0
            ? Math.round(prefillDraft.equipmentQty)
            : 0
        )
      );
      const draftInvIso = prefillDraft.invoiceDate || '';
      setInvoiceDateText(draftInvIso ? formatDateVN(draftInvIso) : '');
      setInvoiceDateISO(draftInvIso);
      setInvoiceNo(prefillDraft.invoiceNo || '');
      setPaymentDateText('');
      setPaymentDateISO('');
      setUnitSalaryPct('10');
      setCommissionPct('0');
      setNote(prefillDraft.note || '');
      setAttachments(
        found?.savedAttachments ? [...found.savedAttachments] : []
      );
      if (prefillDraft.preferredTemplateId) {
        setPreferredTemplateId(prefillDraft.preferredTemplateId);
        manualTemplateOverrideRef.current = true;
      } else {
        const autoDraftTpl = findMatchingCustomTemplate(wordTemplates, matchedSvcs, 'CONTRACT');
        setPreferredTemplateId(autoDraftTpl ? autoDraftTpl.id : '');
        manualTemplateOverrideRef.current = false;
      }
      setHistoryBadgeCount(found ? found.contractCount : null);
      setAppliedInvoiceInfo(null);
      setAppliedFieldOcrInfo(null);
      setSelectedQuoteId('');
      setAppliedQuoteBanner(null);
      setInvoiceParsing(false);
      setFieldOcrScanning(false);
    } else if (prefillQuote) {
      const matchedSvcs =
        prefillQuote.serviceName && prefillQuote.serviceName !== 'ALL'
          ? [prefillQuote.serviceName]
          : [];
      setContractDate(getTodayISODate());
      setSelectedServices(matchedSvcs);
      setDocStatus(docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode('');
      setSubscriberCode('');
      setTaxId('');
      setCustomerName('');
      setCustomerAddress('');
      setRepresentativeName('');
      setRepresentativeTitle('');
      setRepresentativeIdCard('');
      setRepresentativeIdDate('');
      setRepresentativeIdPlace('');
      setCustomerPhone('');
      setCustomerEmail('');
      setCustomerWebsite('');
      setCustomerBankAccount('');
      setCustomerBankName('');
      setBusinessLicenseNo('');
      setAuthorizationDoc('');
      setContractNumber(
        suggestNextContractNumber(matchedSvcs, getTodayISODate(), allRecords, generatedContracts)
      );
      setCustomerCategory('INDIVIDUAL_IN_ORG');
      setRegistrationType('NEW');
      setHandoverContactName('');
      setHandoverContactTitle('');
      setHandoverContactPhone('');
      setHandoverContactEmail('');
      setHandoverContactIdCard('');
      setHandoverContactIdDate('');
      setCustomerLat(undefined);
      setCustomerLng(undefined);
      setCustomerLocationNote('');
      setGpsCoordInput('');
      setServiceSerial('');
      setServiceAccount('');
      setServicePassword('');
      setServicePortalUrl('');
      setShowServicePassword(false);
      setShowHandoverVault(false);
      manualContractNumberRef.current = false;
      setShowLegalDetails(false);
      setCycleMonths(
        prefillQuote.cycleMonths !== undefined && prefillQuote.cycleMonths >= 0
          ? String(prefillQuote.cycleMonths)
          : '12'
      );
      setServiceQty('1');
      setPackageName(prefillQuote.packageName || '');
      setFeePreTax(
        prefillQuote.feePreTax && prefillQuote.feePreTax > 0 ? String(prefillQuote.feePreTax) : ''
      );
      manualTaxRateRef.current = false;
      setTaxRatePct(String(getDefaultTaxRatePct()));
      setServiceTaxOverride('');
      setEquipmentFee(
        prefillQuote.equipmentFee && prefillQuote.equipmentFee > 0
          ? String(prefillQuote.equipmentFee)
          : '0'
      );
      setEquipmentQty(
        prefillQuote.equipmentQty && prefillQuote.equipmentQty > 0
          ? String(Math.round(prefillQuote.equipmentQty))
          : '0'
      );
      setInvoiceDateText('');
      setInvoiceDateISO('');
      setInvoiceNo('');
      setPaymentDateText('');
      setPaymentDateISO('');
      setUnitSalaryPct('10');
      setCommissionPct('0');
      setNote(prefillQuote.note || '');
      setAttachments([]);
      const autoQuoteTpl = findMatchingCustomTemplate(wordTemplates, matchedSvcs, 'CONTRACT');
      setPreferredTemplateId(autoQuoteTpl ? autoQuoteTpl.id : '');
      manualTemplateOverrideRef.current = false;
      setHistoryBadgeCount(null);
      setAppliedInvoiceInfo(null);
      setAppliedFieldOcrInfo(null);
      setSelectedQuoteId(prefillQuote.quoteId);
      setAppliedQuoteBanner({
        id: prefillQuote.quoteId,
        name: prefillQuote.name,
        fileName: prefillQuote.fileName,
      });
      setInvoiceParsing(false);
      setFieldOcrScanning(false);
    } else {
      setContractDate(getTodayISODate());
      setSelectedServices([]);
      setDocStatus(docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode('');
      setSubscriberCode('');
      setOnebssTransactionCode('');
      setOnebssCustomerCode(prefillCustomer?.onebssCustomerCode || '');
      setSelectedInventoryTokenId('');
      setTaxId(prefillCustomer?.taxId || '');
      setCustomerName(prefillCustomer?.customerName || '');
      const nextAddr = prefillCustomer?.customerAddress || '';
      const nextRep = prefillCustomer?.representativeName || '';
      const nextRepTitle = prefillCustomer?.representativeTitle || '';
      const nextRepIdCard = prefillCustomer?.representativeIdCard || '';
      const nextRepIdDate = prefillCustomer?.representativeIdDate || '';
      const nextRepIdPlace = prefillCustomer?.representativeIdPlace || '';
      const nextPhone = prefillCustomer?.customerPhone || '';
      const nextEmail = prefillCustomer?.customerEmail || '';
      setCustomerAddress(nextAddr);
      setRepresentativeName(nextRep);
      setRepresentativeTitle(nextRepTitle);
      setRepresentativeIdCard(nextRepIdCard);
      setRepresentativeIdDate(nextRepIdDate);
      setRepresentativeIdPlace(nextRepIdPlace);
      setCustomerPhone(nextPhone);
      setCustomerEmail(nextEmail);
      setCustomerWebsite(prefillCustomer?.customerWebsite || '');
      setCustomerBankAccount(prefillCustomer?.customerBankAccount || '');
      setCustomerBankName(prefillCustomer?.customerBankName || '');
      setBusinessLicenseNo(prefillCustomer?.businessLicenseNo || '');
      setAuthorizationDoc(prefillCustomer?.authorizationDoc || '');
      setContractNumber('');
      setCustomerCategory(prefillCustomer?.customerCategory || 'INDIVIDUAL_IN_ORG');
      setRegistrationType('NEW');
      setHandoverContactName(prefillCustomer?.handoverContactName || '');
      setHandoverContactTitle(prefillCustomer?.handoverContactTitle || '');
      setHandoverContactPhone(prefillCustomer?.handoverContactPhone || '');
      setHandoverContactEmail(prefillCustomer?.handoverContactEmail || '');
      setHandoverContactIdCard(prefillCustomer?.handoverContactIdCard || '');
      setHandoverContactIdDate(prefillCustomer?.handoverContactIdDate || '');
      const preLat = hasValidCoordinates(prefillCustomer?.customerLat, prefillCustomer?.customerLng)
        ? prefillCustomer?.customerLat
        : undefined;
      const preLng = hasValidCoordinates(prefillCustomer?.customerLat, prefillCustomer?.customerLng)
        ? prefillCustomer?.customerLng
        : undefined;
      setCustomerLat(preLat);
      setCustomerLng(preLng);
      setCustomerLocationNote(prefillCustomer?.customerLocationNote || '');
      setGpsCoordInput(
        hasValidCoordinates(preLat, preLng) ? formatCoordinates(preLat, preLng) : ''
      );
      setServiceSerial('');
      setServiceAccount('');
      setServicePassword('');
      setServicePortalUrl('');
      setShowServicePassword(false);
      setShowHandoverVault(false);
      manualContractNumberRef.current = false;
      setShowLegalDetails(Boolean(nextAddr || nextRep || nextRepIdCard || nextPhone));
      setCycleMonths('12');
      setServiceQty('1');
      setPackageName('');
      setFeePreTax('');
      manualTaxRateRef.current = false;
      setTaxRatePct(String(getDefaultTaxRatePct()));
      setServiceTaxOverride('');
      setEquipmentFee('0');
      setEquipmentQty('0');
      setInvoiceDateText('');
      setInvoiceDateISO('');
      setInvoiceNo('');
      setPaymentDateText('');
      setPaymentDateISO('');
      setUnitSalaryPct('10');
      setCommissionPct('0');
      setNote('');
      setAttachments(
        prefillCustomer?.savedAttachments ? [...prefillCustomer.savedAttachments] : []
      );
      setPreferredTemplateId('');
      manualTemplateOverrideRef.current = false;
      setHistoryBadgeCount(prefillCustomer ? prefillCustomer.contractCount : null);
      setAppliedInvoiceInfo(null);
      setAppliedFieldOcrInfo(null);
      setSelectedQuoteId('');
      setAppliedQuoteBanner(null);
      setPkgQuickFilter('');
      setShowAllQuickPackages(false);
      setInvoiceParsing(false);
      setFieldOcrScanning(false);
    }
    // Intentionally exclude customerDirectory, services, and docStatuses so background syncs or quick-adding a service never wipe in-progress typing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingRecord, prefillCustomer, prefillInvoice, prefillDraft, prefillQuote]);

  useEffect(() => {
    if (!open || editingRecord || manualContractNumberRef.current) return;
    if (selectedServices.length === 0) {
      setContractNumber('');
      return;
    }
    const nextNum = suggestNextContractNumber(
      selectedServices,
      contractDate,
      allRecords,
      generatedContracts
    );
    setContractNumber(nextNum);
  }, [open, editingRecord, selectedServices, contractDate, allRecords, generatedContracts]);

  useEffect(() => {
    if (!open || editingRecord || manualTaxRateRef.current || serviceTaxOverride.trim() !== '') {
      return;
    }
    const nextDefault = String(getDefaultTaxRatePct(contractDate));
    setTaxRatePct((cur) => (cur === '8' || cur === '10' || cur === '' ? nextDefault : cur));
  }, [open, editingRecord, contractDate, serviceTaxOverride]);

  useEffect(() => {
    if (!open || manualTemplateOverrideRef.current) return;
    const autoTpl = findMatchingCustomTemplate(wordTemplates, selectedServices, 'CONTRACT');
    setPreferredTemplateId(autoTpl ? autoTpl.id : '');
  }, [open, selectedServices, wordTemplates]);

  useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (custDirWrapperRef.current && !custDirWrapperRef.current.contains(e.target as Node)) {
        setCustDirOpen(false);
      }
      if (multiSvcWrapperRef.current && !multiSvcWrapperRef.current.contains(e.target as Node)) {
        setSvcDropdownOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, [open]);

  // Keep selected docStatus synced if added via CustomOptionModal
  useEffect(() => {
    if (open && docStatuses.length > 0 && !docStatuses.includes(docStatus)) {
      setDocStatus(docStatuses[docStatuses.length - 1]);
    }
  }, [docStatuses, docStatus, open]);

  const packageFrequencyMap = useMemo(() => {
    const map = new Map<string, number>();
    const normSelectedSvcs = selectedServices.map((s) => s.trim().toLowerCase()).filter(Boolean);

    allRecords.forEach((rec) => {
      const pkgKey = (rec.packageName || '').trim().toLowerCase();
      if (!pkgKey) return;
      const recSvcs = parseRecordServices(rec).map((s) => s.trim().toLowerCase());
      const matchesSvc =
        normSelectedSvcs.length === 0 ||
        recSvcs.some((s) => normSelectedSvcs.includes(s));
      const weight = matchesSvc ? 2 : 1;
      map.set(pkgKey, (map.get(pkgKey) || 0) + weight);
    });

    Object.entries(pkgPickCounts).forEach(([k, count]) => {
      const key = k.trim().toLowerCase();
      if (!key || !Number.isFinite(count) || count <= 0) return;
      map.set(key, (map.get(key) || 0) + count);
    });

    return map;
  }, [allRecords, pkgPickCounts, selectedServices]);

  if (!open) return null;

  const filteredDirectory = (() => {
    const kw = custDirSearch.trim().toLowerCase();
    return kw
      ? customerDirectory.filter(
          (c) => c.taxId.toLowerCase().includes(kw) || c.customerName.toLowerCase().includes(kw)
        )
      : customerDirectory.slice(0, 8);
  })();

  const handleSelectDirectoryItem = (item: CustomerDirectoryItem) => {
    if (item.taxId) setTaxId(item.taxId);
    if (item.customerName) setCustomerName(item.customerName);
    if (item.customerAddress) setCustomerAddress(item.customerAddress);
    if (item.representativeName) setRepresentativeName(item.representativeName);
    if (item.representativeTitle) setRepresentativeTitle(item.representativeTitle);
    if (item.representativeIdCard) setRepresentativeIdCard(item.representativeIdCard);
    if (item.representativeIdDate) setRepresentativeIdDate(item.representativeIdDate);
    if (item.representativeIdPlace) setRepresentativeIdPlace(item.representativeIdPlace);
    if (item.customerPhone) setCustomerPhone(item.customerPhone);
    if (item.customerEmail) setCustomerEmail(item.customerEmail);
    if (item.customerWebsite) setCustomerWebsite(item.customerWebsite);
    if (item.customerBankAccount) setCustomerBankAccount(item.customerBankAccount);
    if (item.customerBankName) setCustomerBankName(item.customerBankName);
    if (item.businessLicenseNo) setBusinessLicenseNo(item.businessLicenseNo);
    if (item.authorizationDoc) setAuthorizationDoc(item.authorizationDoc);
    if (item.customerCategory) setCustomerCategory(item.customerCategory);
    if (item.handoverContactName) setHandoverContactName(item.handoverContactName);
    if (item.handoverContactTitle) setHandoverContactTitle(item.handoverContactTitle);
    if (item.handoverContactPhone) setHandoverContactPhone(item.handoverContactPhone);
    if (item.handoverContactEmail) setHandoverContactEmail(item.handoverContactEmail);
    if (item.handoverContactIdCard) setHandoverContactIdCard(item.handoverContactIdCard);
    if (item.handoverContactIdDate) setHandoverContactIdDate(item.handoverContactIdDate);
    if (hasValidCoordinates(item.customerLat, item.customerLng)) {
      setCustomerLat(item.customerLat);
      setCustomerLng(item.customerLng);
      setGpsCoordInput(formatCoordinates(item.customerLat, item.customerLng));
    }
    if (item.customerLocationNote) setCustomerLocationNote(item.customerLocationNote);
    if (
      item.customerAddress ||
      item.representativeName ||
      item.representativeIdCard ||
      item.customerPhone ||
      item.customerBankAccount ||
      item.businessLicenseNo
    ) {
      setShowLegalDetails(true);
    }
    const linkedCount = item.savedAttachments?.length || 0;
    if (attachments.length === 0 && linkedCount > 0 && item.savedAttachments) {
      setAttachments([...item.savedAttachments]);
    }
    setCustDirSearch(`${item.taxId ? `${item.taxId} - ` : ''}${item.customerName}`);
    setCustDirOpen(false);
    setHistoryBadgeCount(item.contractCount);
    showToast(
      attachments.length === 0 && linkedCount > 0
        ? `Đã điền thông tin "${item.customerName}" và gắn ${linkedCount} ảnh minh chứng.`
        : `Đã điền thông tin khách hàng "${item.customerName}".`,
      'success'
    );
  };

  const handleTaxIdLookup = (rawTax: string, notifyOnMatch: boolean) => {
    const cleanTax = rawTax.trim().toLowerCase();
    if (!cleanTax) {
      setHistoryBadgeCount(null);
      return;
    }
    const found = customerDirectory.find((c) => c.taxId && c.taxId.toLowerCase() === cleanTax);
    if (found) {
      if (!customerName.trim() || notifyOnMatch) {
        setCustomerName(found.customerName);
      }
      if (found.customerAddress && !customerAddress.trim()) setCustomerAddress(found.customerAddress);
      if (found.representativeName && !representativeName.trim()) {
        setRepresentativeName(found.representativeName);
      }
      if (found.representativeTitle && !representativeTitle.trim()) {
        setRepresentativeTitle(found.representativeTitle);
      }
      if (found.representativeIdCard && !representativeIdCard.trim()) {
        setRepresentativeIdCard(found.representativeIdCard);
      }
      if (found.representativeIdDate && !representativeIdDate.trim()) {
        setRepresentativeIdDate(found.representativeIdDate);
      }
      if (found.representativeIdPlace && !representativeIdPlace.trim()) {
        setRepresentativeIdPlace(found.representativeIdPlace);
      }
      if (found.customerPhone && !customerPhone.trim()) setCustomerPhone(found.customerPhone);
      if (found.customerEmail && !customerEmail.trim()) setCustomerEmail(found.customerEmail);
      if (found.customerWebsite && !customerWebsite.trim()) setCustomerWebsite(found.customerWebsite);
      if (found.customerBankAccount && !customerBankAccount.trim()) {
        setCustomerBankAccount(found.customerBankAccount);
      }
      if (found.customerBankName && !customerBankName.trim()) {
        setCustomerBankName(found.customerBankName);
      }
      if (found.businessLicenseNo && !businessLicenseNo.trim()) {
        setBusinessLicenseNo(found.businessLicenseNo);
      }
      if (found.authorizationDoc && !authorizationDoc.trim()) {
        setAuthorizationDoc(found.authorizationDoc);
      }
      if (found.customerCategory) {
        setCustomerCategory(found.customerCategory);
      }
      if (found.handoverContactName && !handoverContactName.trim()) {
        setHandoverContactName(found.handoverContactName);
      }
      if (found.handoverContactTitle && !handoverContactTitle.trim()) {
        setHandoverContactTitle(found.handoverContactTitle);
      }
      if (found.handoverContactPhone && !handoverContactPhone.trim()) {
        setHandoverContactPhone(found.handoverContactPhone);
      }
      if (found.handoverContactEmail && !handoverContactEmail.trim()) {
        setHandoverContactEmail(found.handoverContactEmail);
      }
      if (found.handoverContactIdCard && !handoverContactIdCard.trim()) {
        setHandoverContactIdCard(found.handoverContactIdCard);
      }
      if (found.handoverContactIdDate && !handoverContactIdDate.trim()) {
        setHandoverContactIdDate(found.handoverContactIdDate);
      }
      if (
        hasValidCoordinates(found.customerLat, found.customerLng) &&
        !hasValidCoordinates(customerLat, customerLng)
      ) {
        setCustomerLat(found.customerLat);
        setCustomerLng(found.customerLng);
        setGpsCoordInput(formatCoordinates(found.customerLat, found.customerLng));
      }
      if (found.customerLocationNote && !customerLocationNote.trim()) {
        setCustomerLocationNote(found.customerLocationNote);
      }
      setHistoryBadgeCount(found.contractCount);
      if (notifyOnMatch && found.customerName) {
        showToast(`Tự động điền tên KH theo MST: ${found.customerName}`, 'info');
      }
    } else {
      setHistoryBadgeCount(null);
    }
  };

  const handleOnlineTaxLookup = async () => {
    if (taxOnlineLookingUp) return;
    if (!taxId.trim()) {
      showToast('Vui lòng nhập Mã số thuế doanh nghiệp cần tra cứu.', 'warning');
      return;
    }
    setTaxOnlineLookingUp(true);
    try {
      const res = await lookupEnterpriseByTaxId(taxId);
      setTaxId(res.taxId || taxId.trim());
      if (res.customerName) {
        setCustomerName(res.customerName);
      }
      if (res.address) {
        setCustomerAddress(res.address);
        setShowLegalDetails(true);
      }
      if (res.representativeName && !representativeName.trim()) {
        setRepresentativeName(res.representativeName);
        setShowLegalDetails(true);
      }
      if (res.businessLicenseNo && !businessLicenseNo.trim()) {
        setBusinessLicenseNo(res.businessLicenseNo);
      }
      if (customerCategory === 'INDIVIDUAL') {
        setCustomerCategory('INDIVIDUAL_IN_ORG');
      }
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
      setTaxOnlineLookingUp(false);
    }
  };

  const handleCaptureCurrentGps = async () => {
    if (gpsLoading) return;
    setGpsLoading(true);
    try {
      const pos = await requestCurrentGpsPosition();
      setCustomerLat(pos.lat);
      setCustomerLng(pos.lng);
      setGpsCoordInput(formatCoordinates(pos.lat, pos.lng));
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

  const handleApplyGpsCoordInput = (raw: string, notify = true) => {
    setGpsCoordInput(raw);
    const trimmed = raw.trim();
    if (!trimmed) {
      setCustomerLat(undefined);
      setCustomerLng(undefined);
      return;
    }
    const parsed = parseCoordinatesFromInput(trimmed);
    if (parsed) {
      setCustomerLat(parsed.lat);
      setCustomerLng(parsed.lng);
      if (notify) {
        showToast(
          `Đã nhận tọa độ khách hàng: ${formatCoordinates(parsed.lat, parsed.lng)}`,
          'success'
        );
      }
    } else if (notify) {
      showToast(
        'Chưa nhận diện được tọa độ. Dán dạng "10.0452, 105.7469" hoặc link Google Maps có chứa tọa độ.',
        'warning'
      );
    }
  };

  const handleClearGps = () => {
    setCustomerLat(undefined);
    setCustomerLng(undefined);
    setCustomerLocationNote('');
    setGpsCoordInput('');
    showToast('Đã xóa tọa độ GPS khỏi hợp đồng này.', 'info');
  };

  const handleCopyGpsForZalo = async () => {
    if (!hasValidCoordinates(customerLat, customerLng)) return;
    const text = buildShareLocationText({
      customerName: customerName.trim(),
      address: customerAddress.trim(),
      note: customerLocationNote.trim(),
      lat: customerLat,
      lng: customerLng,
    });
    try {
      await navigator.clipboard.writeText(text);
      showToast('Đã sao chép vị trí & link Google Maps để gửi Zalo!', 'success');
    } catch {
      showToast('Không thể sao chép tự động — hãy bấm mở Google Maps.', 'warning');
    }
  };

  const lookupTaxIdSilently = async (targetTax: string) => {
    const clean = targetTax.trim();
    if (!clean) return;
    const localFound = customerDirectory.find(
      (c) => c.taxId && c.taxId.toLowerCase() === clean.toLowerCase()
    );
    if (localFound) {
      handleTaxIdLookup(clean, false);
      return;
    }
    if (!isEnterpriseTaxIdFormat(clean)) return;
    setTaxOnlineLookingUp(true);
    try {
      const res = await lookupEnterpriseByTaxId(clean);
      if (res.taxId) setTaxId(res.taxId);
      if (res.customerName) setCustomerName(res.customerName);
      if (res.address) {
        setCustomerAddress(res.address);
        setShowLegalDetails(true);
      }
      if (res.representativeName && !representativeName.trim()) {
        setRepresentativeName(res.representativeName);
        setShowLegalDetails(true);
      }
      if (res.businessLicenseNo && !businessLicenseNo.trim()) {
        setBusinessLicenseNo(res.businessLicenseNo);
      }
      if (customerCategory === 'INDIVIDUAL') {
        setCustomerCategory('INDIVIDUAL_IN_ORG');
      }
      showToast(`QR GPKD/MST → Đã tự điền: ${res.customerName || clean}`, 'success');
    } catch {
      showToast(`Đã điền MST ${clean} từ QR. Bạn có thể bấm Tra MST hoặc nhập tên KH.`, 'info');
    } finally {
      setTaxOnlineLookingUp(false);
    }
  };

  const handleQrDecoded = (res: ParsedQrResult) => {
    if (qrScanMode === 'serial') {
      const serial = (res.serialCandidate || res.raw || '').trim();
      if (serial) {
        setServiceSerial(serial);
        setShowHandoverVault(true);
        showToast(`Đã quét Serial USB Token: ${serial}`, 'success');
      }
      return;
    }

    if (res.kind === 'CCCD') {
      const filled: string[] = [];
      if (res.idCard) {
        setRepresentativeIdCard(res.idCard);
        filled.push('Số CCCD');
      }
      if (res.fullName) {
        setRepresentativeName(res.fullName);
        filled.push('Họ tên');
      }
      if (res.issueDateISO) {
        setRepresentativeIdDate(res.issueDateISO);
        filled.push('Ngày cấp');
      }
      if (!representativeIdPlace.trim()) {
        setRepresentativeIdPlace(res.issuePlace || 'Cục Cảnh sát QLHC về TTXH');
      }
      if (res.address && (!customerAddress.trim() || customerCategory === 'INDIVIDUAL')) {
        setCustomerAddress(res.address);
        filled.push('Địa chỉ');
      }
      if (!customerName.trim() && res.fullName) {
        setCustomerName(res.fullName);
      }
      if (!taxId.trim() && res.idCard) {
        setTaxId(res.idCard);
        if (!customerName.trim()) {
          setCustomerCategory('INDIVIDUAL');
        }
      }
      setShowLegalDetails(true);
      showToast(
        `Đã quét QR CCCD (${filled.join(', ')}) — không tốn AI!`,
        'success'
      );
      return;
    }

    if (res.kind === 'EINVOICE') {
      const filled: string[] = [];
      if (res.invoiceNo) {
        setInvoiceNo(res.invoiceNo);
        filled.push(`Số HĐ ${res.invoiceNo}`);
      }
      if (res.invoiceDateISO) {
        setInvoiceDateISO(res.invoiceDateISO);
        setInvoiceDateText(formatDateVN(res.invoiceDateISO));
        filled.push(`Ngày ${formatDateVN(res.invoiceDateISO)}`);
      }
      if (res.totalAmount && res.totalAmount > 0 && !feePreTax.trim()) {
        const rate = resolveTaxRatePct(taxRatePct, DEFAULT_TAX_RATE_PCT);
        const estimatedPreTax = Math.round(res.totalAmount / (1 + rate / 100));
        setFeePreTax(String(estimatedPreTax));
        filled.push('Phí trước thuế');
      }
      if (res.taxId) {
        if (!taxId.trim()) setTaxId(res.taxId);
        filled.push(`MST ${res.taxId}`);
        if (!customerName.trim()) {
          void lookupTaxIdSilently(res.taxId);
        }
      }
      showToast(
        filled.length > 0
          ? `Đã đọc QR Hóa đơn điện tử: ${filled.join(' · ')}`
          : 'Đã đọc QR Hóa đơn điện tử.',
        'success'
      );
      return;
    }

    if (res.kind === 'GPKD_MST' && res.taxId) {
      setTaxId(res.taxId);
      setBusinessLicenseNo((prev) => prev.trim() || res.taxId || '');
      setShowLegalDetails(true);
      void lookupTaxIdSilently(res.taxId);
      return;
    }

    const serialVal = (res.serialCandidate || res.raw || '').trim();
    if (serialVal) {
      setServiceSerial(serialVal);
      setShowHandoverVault(true);
      showToast(`Đã lưu nhanh mã quét vào Serial USB Token: ${serialVal}`, 'success');
    }
  };

  const applyGroundedEnterpriseCandidate = (
    candidate: EnterpriseSearchCandidate,
    notify = true
  ) => {
    const filledFields: string[] = [];
    if (candidate.taxId) {
      setTaxId(candidate.taxId);
      filledFields.push('MST');
    }
    if (candidate.customerName) {
      setCustomerName(candidate.customerName);
      filledFields.push('Tên công ty');
    }
    if (candidate.address) {
      setCustomerAddress(candidate.address);
      filledFields.push('Địa chỉ');
      setShowLegalDetails(true);
    }
    if (candidate.representativeName) {
      setRepresentativeName(candidate.representativeName);
      filledFields.push('Đại diện PL');
      setShowLegalDetails(true);
    }
    if (candidate.representativeTitle) {
      setRepresentativeTitle(candidate.representativeTitle);
    }
    const licenseNo = candidate.businessLicenseNo || candidate.taxId;
    if (licenseNo) {
      setBusinessLicenseNo(licenseNo);
    }
    if (candidate.phone && !customerPhone.trim()) {
      setCustomerPhone(candidate.phone);
    }
    if (customerCategory === 'INDIVIDUAL') {
      setCustomerCategory('INDIVIDUAL_IN_ORG');
    }
    setSelectedGroundedKey(candidate.taxId || candidate.customerName);

    if (notify) {
      const lowerStatus = (candidate.status || '').toLowerCase();
      if (
        lowerStatus.includes('ngừng') ||
        lowerStatus.includes('tạm') ||
        lowerStatus.includes('khóa') ||
        lowerStatus.includes('giải thể')
      ) {
        showToast(
          `Đã điền ${filledFields.join(', ')} cho "${candidate.customerName || candidate.taxId}". Lưu ý trạng thái thuế: ${candidate.status}`,
          'warning'
        );
      } else {
        showToast(
          `Đã điền ${filledFields.join(', ')} từ Google Search: ${candidate.customerName || candidate.taxId}`,
          'success'
        );
      }
    }
  };

  const handleGoogleEnterpriseLookup = async () => {
    if (aiEnterpriseLoading) return;
    const typedBox = aiEnterpriseQuery.trim();
    const fallbackTax = taxId.trim();
    const fallbackName = customerName.trim();

    let reqQuery = '';
    let reqTaxId = '';

    if (typedBox) {
      if (isEnterpriseTaxIdFormat(typedBox)) {
        reqTaxId = typedBox;
      } else {
        reqQuery = typedBox;
      }
    } else {
      if (isEnterpriseTaxIdFormat(fallbackTax)) {
        reqTaxId = fallbackTax;
      }
      if (fallbackName) {
        reqQuery = fallbackName;
      } else if (fallbackTax && !reqTaxId) {
        reqQuery = fallbackTax;
      }
    }

    if (!reqQuery && !reqTaxId) {
      setAiEnterpriseError('Nhập Tên công ty hoặc MST vào ô tra cứu (hoặc ô Khách hàng / MST bên dưới).');
      aiEnterpriseInputRef.current?.focus();
      return;
    }

    setAiEnterpriseLoading(true);
    setAiEnterpriseError('');
    try {
      const res = await lookupEnterpriseWithSearchGrounding({
        query: reqQuery || undefined,
        taxId: reqTaxId || undefined,
      });
      setAiEnterpriseResult(res);
      setSelectedGroundedKey('');

      if (!res.found || res.candidates.length === 0) {
        setAiEnterpriseError(
          `Không tìm thấy thông tin doanh nghiệp khớp "${res.searchedQuery}" trên Google Search. Hãy thử ghi thêm tỉnh/thành phố hoặc nhập đúng MST 10 số.`
        );
        return;
      }

      if (res.candidates.length === 1) {
        applyGroundedEnterpriseCandidate(res.candidates[0], true);
      } else {
        showToast(
          `Tìm thấy ${res.candidates.length} doanh nghiệp từ Google Search. Chọn đúng đơn vị để tự động điền.`,
          'info'
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể tra cứu doanh nghiệp qua Google Search lúc này.';
      setAiEnterpriseError(msg);
      showToast(msg, 'error');
    } finally {
      setAiEnterpriseLoading(false);
    }
  };

  interface FieldOcrSnapshot {
    taxId: string;
    customerName: string;
    customerAddress: string;
    representativeName: string;
    representativeTitle: string;
    representativeIdCard: string;
    representativeIdDate: string;
    representativeIdPlace: string;
    businessLicenseNo: string;
    customerBankAccount: string;
    customerBankName: string;
    customerPhone: string;
    customerEmail: string;
    feePreTax: string;
    packageName: string;
    paymentCode: string;
    selectedServicesCount: number;
  }

  const applyFieldOcrResult = (
    extracted: ExtractedCustomerInfo,
    overwrite = true,
    snapshot?: FieldOcrSnapshot,
    sideHint?: OcrSideHint
  ): FieldOcrSnapshot => {
    const cur: FieldOcrSnapshot = snapshot ?? {
      taxId,
      customerName,
      customerAddress,
      representativeName,
      representativeTitle,
      representativeIdCard,
      representativeIdDate,
      representativeIdPlace,
      businessLicenseNo,
      customerBankAccount,
      customerBankName,
      customerPhone,
      customerEmail,
      feePreTax,
      packageName,
      paymentCode,
      selectedServicesCount: selectedServices.length,
    };

    const isCccdScanForExistingOrg =
      extracted.docType === 'CCCD' &&
      cur.taxId.trim().length > 0 &&
      cur.customerName.trim().length > 0 &&
      cur.taxId.trim() !== extracted.taxId;
    const isSecondarySide =
      sideHint === 'CCCD_BACK' || sideHint === 'GPKD_PAGE2';
    const allowPrimaryOverwrite = overwrite && !isSecondarySide;

    if (!isCccdScanForExistingOrg && extracted.taxId && (allowPrimaryOverwrite || !cur.taxId.trim())) {
      cur.taxId = extracted.taxId;
      setTaxId(extracted.taxId);
      handleTaxIdLookup(extracted.taxId, false);
    }
    if (!isCccdScanForExistingOrg && extracted.customerName && (allowPrimaryOverwrite || !cur.customerName.trim())) {
      cur.customerName = extracted.customerName;
      setCustomerName(extracted.customerName);
    }
    if (!isCccdScanForExistingOrg && extracted.address && (allowPrimaryOverwrite || !cur.customerAddress.trim())) {
      cur.customerAddress = extracted.address;
      setCustomerAddress(extracted.address);
      setShowLegalDetails(true);
    }
    if (extracted.docType === 'CCCD' && !isCccdScanForExistingOrg && allowPrimaryOverwrite) {
      setCustomerCategory('INDIVIDUAL');
    } else if (extracted.docType === 'DKKD') {
      setCustomerCategory('INDIVIDUAL_IN_ORG');
    }
    if (extracted.representativeName && (allowPrimaryOverwrite || !cur.representativeName.trim())) {
      if (!isCccdScanForExistingOrg || !cur.representativeName.trim()) {
        cur.representativeName = extracted.representativeName;
        setRepresentativeName(extracted.representativeName);
        setShowLegalDetails(true);
      }
    }
    if (
      extracted.representativeTitle &&
      (!isCccdScanForExistingOrg || !cur.representativeTitle.trim()) &&
      (allowPrimaryOverwrite || !cur.representativeTitle.trim())
    ) {
      cur.representativeTitle = extracted.representativeTitle;
      setRepresentativeTitle(extracted.representativeTitle);
      setShowLegalDetails(true);
    }
    const ocrIdCard =
      extracted.representativeIdCard || (extracted.docType === 'CCCD' ? extracted.taxId : '');
    if (ocrIdCard && (allowPrimaryOverwrite || !cur.representativeIdCard.trim())) {
      cur.representativeIdCard = ocrIdCard;
      setRepresentativeIdCard(ocrIdCard);
      setShowLegalDetails(true);
    }
    if (extracted.representativeIdDate && (overwrite || !cur.representativeIdDate.trim())) {
      const normalizedIso = normalizeEInvoiceDateToISO(extracted.representativeIdDate);
      const nextDate = normalizedIso || extracted.representativeIdDate;
      cur.representativeIdDate = nextDate;
      setRepresentativeIdDate(nextDate);
      setShowLegalDetails(true);
    }
    if (extracted.representativeIdPlace && (overwrite || !cur.representativeIdPlace.trim())) {
      cur.representativeIdPlace = extracted.representativeIdPlace;
      setRepresentativeIdPlace(extracted.representativeIdPlace);
      setShowLegalDetails(true);
    }
    if (extracted.businessLicenseNo && (overwrite || !cur.businessLicenseNo.trim())) {
      cur.businessLicenseNo = extracted.businessLicenseNo;
      setBusinessLicenseNo(extracted.businessLicenseNo);
      setShowLegalDetails(true);
    }
    if (extracted.customerBankAccount && (overwrite || !cur.customerBankAccount.trim())) {
      cur.customerBankAccount = extracted.customerBankAccount;
      setCustomerBankAccount(extracted.customerBankAccount);
      setShowLegalDetails(true);
    }
    if (extracted.customerBankName && (overwrite || !cur.customerBankName.trim())) {
      cur.customerBankName = extracted.customerBankName;
      setCustomerBankName(extracted.customerBankName);
      setShowLegalDetails(true);
    }
    if (extracted.phone && (overwrite || !cur.customerPhone.trim())) {
      cur.customerPhone = extracted.phone;
      setCustomerPhone(extracted.phone);
      setShowLegalDetails(true);
    }
    if (extracted.email && (overwrite || !cur.customerEmail.trim())) {
      cur.customerEmail = extracted.email;
      setCustomerEmail(extracted.email);
      setShowLegalDetails(true);
    }

    if (extracted.docType === 'INVOICE' || extracted.invoiceNo || (extracted.feePreTax && extracted.feePreTax > 0)) {
      const invIso = extracted.invoiceDate ? normalizeEInvoiceDateToISO(extracted.invoiceDate) : '';
      if (invIso) {
        setInvoiceDateISO(invIso);
        setInvoiceDateText(formatDateVN(invIso));
      }
      if (extracted.invoiceNo) {
        setInvoiceNo(extracted.invoiceNo);
      }
      if (extracted.feePreTax && extracted.feePreTax > 0 && (!editingRecord || !(Number(cur.feePreTax) > 0))) {
        cur.feePreTax = String(extracted.feePreTax);
        setFeePreTax(String(extracted.feePreTax));
      }
      if (extracted.serviceDescription && !cur.packageName.trim()) {
        cur.packageName = extracted.serviceDescription;
        setPackageName(extracted.serviceDescription);
      }
      if (extracted.customerCode && !cur.paymentCode.trim()) {
        cur.paymentCode = extracted.customerCode;
        setPaymentCode(extracted.customerCode);
      }
      if (cur.selectedServicesCount === 0 && extracted.serviceDescription) {
        const matched = matchVnptServicesFromDescription(extracted.serviceDescription, services);
        if (matched.length > 0) {
          cur.selectedServicesCount = matched.length;
          setSelectedServices(matched);
        }
      }
      if (!editingRecord && extracted.serviceDescription) {
        const inferred = inferCycleMonthsFromDescription(extracted.serviceDescription);
        if (inferred !== null) setCycleMonths(String(inferred));
      }
    }

    return cur;
  };

  const applyFieldOcrCandidate = (cand: CustomerOcrCandidate) => {
    if (cand.customerName) setCustomerName(cand.customerName);
    if (cand.taxId) setTaxId(cand.taxId);
    if (cand.address) {
      setCustomerAddress(cand.address);
      setShowLegalDetails(true);
    }
    if (cand.representativeName) {
      setRepresentativeName(cand.representativeName);
      setShowLegalDetails(true);
    }
    if (cand.representativeTitle) {
      setRepresentativeTitle(cand.representativeTitle);
    }
    if (cand.phone) {
      setCustomerPhone(cand.phone);
      setShowLegalDetails(true);
    }
    showToast(
      `Đã chọn ${cand.label}: ${[cand.customerName, cand.taxId ? `MST ${cand.taxId}` : ''].filter(Boolean).join(' · ')}`,
      'success'
    );
  };

  const processFieldOcrFiles = async (files: File[], sideHints?: OcrSideHint[]) => {
    if (files.length === 0) return;
    setFieldOcrScanning(true);
    setFieldOcrProgress('');
    try {
      let runningSnapshot: FieldOcrSnapshot = {
        taxId,
        customerName,
        customerAddress,
        representativeName,
        representativeTitle,
        representativeIdCard,
        representativeIdDate,
        representativeIdPlace,
        businessLicenseNo,
        customerBankAccount,
        customerBankName,
        customerPhone,
        customerEmail,
        feePreTax,
        packageName,
        paymentCode,
        selectedServicesCount: selectedServices.length,
      };

      const extractedList: ExtractedCustomerInfo[] = [];
      const newAttachments: ContractAttachment[] = [];
      let lastOcrError: unknown = null;

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const sideHint = sideHints?.[i];
        setFieldOcrProgress(files.length > 1 ? `(${i + 1}/${files.length})` : '');
        let detectedCategory: NonNullable<ContractAttachment['category']> = 'Hồ sơ / ĐKKD';

        try {
          const dataUrl = await prepareFileForOcr(file);
          const extracted = await extractCustomerFromDataUrl(dataUrl, file.type, sideHint);
          if (extracted.docType === 'UNC') {
            detectedCategory = 'UNC';
          }

          const hasUsefulFields = Boolean(
            extracted.customerName ||
              extracted.taxId ||
              extracted.invoiceNo ||
              extracted.representativeName ||
              extracted.representativeIdCard ||
              extracted.representativeIdDate ||
              extracted.representativeIdPlace ||
              extracted.address ||
              extracted.businessLicenseNo
          );

          if (hasUsefulFields) {
            extractedList.push(extracted);
            runningSnapshot = applyFieldOcrResult(
              extracted,
              i === 0 && extractedList.length === 1,
              runningSnapshot,
              sideHint
            );
          }
        } catch (err) {
          lastOcrError = err;
        }

        if (file.type.startsWith('image/')) {
          try {
            const att = await fileToAttachment(file, detectedCategory);
            newAttachments.push(att);
          } catch {
            // Optional auto-attach; ignore if image compression fails
          }
        }
      }

      if (newAttachments.length > 0) {
        setAttachments((prev) => {
          const slots = Math.max(0, MAX_ATTACHMENTS_PER_RECORD - prev.length);
          if (slots === 0) return prev;
          return [...prev, ...newAttachments.slice(0, slots)];
        });
      }

      if (extractedList.length === 0) {
        if (lastOcrError) {
          throw lastOcrError;
        }
        showToast(
          'Chưa đọc được chữ rõ nét từ ảnh đã chụp. Hãy chụp thẳng góc, đủ sáng và rõ chữ hơn.',
          'warning'
        );
        return;
      }

      const combinedSummary: ExtractedCustomerInfo = {
        ...extractedList[0],
        customerName: runningSnapshot.customerName || extractedList[0].customerName,
        taxId: runningSnapshot.taxId || extractedList[0].taxId,
        representativeName:
          runningSnapshot.representativeName || extractedList[0].representativeName,
        representativeIdCard:
          runningSnapshot.representativeIdCard || extractedList[0].representativeIdCard,
        representativeIdDate:
          runningSnapshot.representativeIdDate || extractedList[0].representativeIdDate,
        representativeIdPlace:
          runningSnapshot.representativeIdPlace || extractedList[0].representativeIdPlace,
        address: runningSnapshot.customerAddress || extractedList[0].address,
      };
      setAppliedFieldOcrInfo(combinedSummary);

      const kindLabel = OCR_DOC_TYPE_LABELS[combinedSummary.docType || 'OTHER'];
      const summaryParts = [
        combinedSummary.customerName,
        combinedSummary.taxId ? `MST/CCCD ${combinedSummary.taxId}` : '',
        combinedSummary.representativeIdCard ? `CCCD ĐD ${combinedSummary.representativeIdCard}` : '',
        combinedSummary.representativeIdDate ? 'Ngày cấp CCCD' : '',
        combinedSummary.address ? 'Địa chỉ' : '',
      ].filter(Boolean);
      showToast(
        `Đã quét ${files.length > 1 ? `${files.length} ảnh ` : ''}${kindLabel}: ${
          summaryParts.join(' · ') || 'Thành công'
        }`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể đọc ảnh ĐKKD / CCCD / Hóa đơn.',
        'error'
      );
    } finally {
      setFieldOcrScanning(false);
      setFieldOcrProgress('');
    }
  };

  const applyInvoiceUploadResult = (data: ParsedEInvoiceData) => {
    const isCreateMode = !editingRecord;

    if (data.invoiceDate) {
      setInvoiceDateISO(data.invoiceDate);
      setInvoiceDateText(formatDateVN(data.invoiceDate));
      if (isCreateMode && contractDate === getTodayISODate()) {
        setContractDate(data.invoiceDate);
      }
    }
    if (data.invoiceNo) {
      setInvoiceNo(data.invoiceNo);
    }
    if (data.taxId && (isCreateMode || !taxId.trim())) {
      setTaxId(data.taxId);
      handleTaxIdLookup(data.taxId, false);
    } else if (data.taxId) {
      handleTaxIdLookup(data.taxId, false);
    }
    if (data.customerName && (isCreateMode || !customerName.trim())) {
      setCustomerName(data.customerName);
    }
    if (data.customerAddress && !customerAddress.trim()) {
      setCustomerAddress(data.customerAddress);
      setShowLegalDetails(true);
    }
    if (data.customerPhone && !customerPhone.trim()) {
      setCustomerPhone(data.customerPhone);
      setShowLegalDetails(true);
    }
    if (data.customerEmail && !customerEmail.trim()) {
      setCustomerEmail(data.customerEmail);
      setShowLegalDetails(true);
    }
    if (data.feePreTax > 0 && (isCreateMode || !(Number(feePreTax) > 0))) {
      setFeePreTax(String(data.feePreTax));
    }
    if (data.serviceDescription && (isCreateMode || !packageName.trim())) {
      setPackageName(data.serviceDescription);
    }
    if (data.customerCode && !paymentCode.trim()) {
      setPaymentCode(data.customerCode);
    }
    if (selectedServices.length === 0 && data.serviceDescription) {
      const matched = matchVnptServicesFromDescription(data.serviceDescription, services);
      if (matched.length > 0) {
        setSelectedServices(matched);
      }
    }
    if (isCreateMode && data.serviceDescription) {
      const inferred = inferCycleMonthsFromDescription(data.serviceDescription);
      if (inferred !== null) {
        setCycleMonths(String(inferred));
      }
    }

    setAppliedInvoiceInfo(data);
    const summaryParts = [
      data.invoiceNo ? `Số HĐ ${data.invoiceNo}` : '',
      data.invoiceDate ? `Ngày ${formatDateVN(data.invoiceDate)}` : '',
      data.feePreTax > 0 ? formatVND(data.feePreTax) : '',
    ].filter(Boolean);
    showToast(
      `Đã đọc hóa đơn ${data.sourceType === 'xml' ? 'XML' : 'PDF'}${
        summaryParts.length > 0 ? `: ${summaryParts.join(' · ')}` : '!'
      }`,
      'success'
    );
  };

  const handleInvoiceFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setInvoiceParsing(true);
    try {
      const parsed = await parseEInvoiceFile(file);
      applyInvoiceUploadResult(parsed);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đọc tệp hóa đơn điện tử.';
      showToast(msg, 'error');
    } finally {
      setInvoiceParsing(false);
    }
  };

  const normalizedServicesList = (() => {
    const rawKw = svcSearch.trim();
    const kw = rawKw.toLowerCase();
    const list = services.map((s) => ({
      name: s,
      lower: s.toLowerCase(),
      selected: selectedServices.includes(s),
    }));
    const filtered = kw
      ? list
          .filter((item) => item.lower.includes(kw))
          .sort((a, b) => {
            const aStarts = a.lower.startsWith(kw) ? 0 : 1;
            const bStarts = b.lower.startsWith(kw) ? 0 : 1;
            if (aStarts !== bStarts) return aStarts - bStarts;
            return a.name.localeCompare(b.name, 'vi');
          })
      : list;
    const exactMatchExists = list.some((item) => item.lower === kw);
    return { rawKw, kw, filtered, exactMatchExists };
  })();

  const toggleServiceSelection = (svcName: string) => {
    setSelectedServices((prev) =>
      prev.includes(svcName) ? prev.filter((s) => s !== svcName) : [...prev, svcName]
    );
  };

  const handleQuickAddServiceClick = async () => {
    const raw = svcSearch.trim();
    if (!raw) return;
    const added = await onQuickAddService(raw);
    if (!selectedServices.includes(added)) {
      setSelectedServices((prev) => [...prev, added]);
    }
    setSvcSearch('');
    showToast(`Đã thêm và chọn dịch vụ "${added}"`, 'success');
  };

  const validateInvoiceDate = (showAlertOnInvalid: boolean): string | null => {
    const raw = invoiceDateText.trim();
    if (!raw) {
      setInvoiceDateISO('');
      setInvoiceNo('');
      return '';
    }
    const iso = parseVNDateInputToISO(raw);
    if (!iso) {
      if (showAlertOnInvalid) {
        showToast('Ngày xuất hóa đơn không hợp lệ. Vui lòng nhập theo dạng dd/mm/yyyy hoặc ddmmyyyy.', 'error');
      }
      return null;
    }
    setInvoiceDateISO(iso);
    setInvoiceDateText(formatDateVN(iso));
    return iso;
  };

  const sortedQuotes = sortQuotesForServices(quotes, selectedServices);

  const selectedQuoteObj = selectedQuoteId
    ? quotes.find((q) => q.id === selectedQuoteId) || null
    : null;

  const selectedQuotePackages = selectedQuoteObj ? getQuotePackages(selectedQuoteObj) : [];

  const suggestedPackages: SuggestedQuotePackage[] = collectSuggestedPackages(
    quotes,
    selectedServices,
    pkgQuickFilter
  );

  const quickPackageCards: Array<{
    key: string;
    quote: QuoteTemplateMeta;
    pkg: QuotePackageItem;
    serviceLabel: string;
    usageScore: number;
  }> = (() => {
    const kw = pkgQuickFilter.trim().toLowerCase();
    let baseList: Array<{
      key: string;
      quote: QuoteTemplateMeta;
      pkg: QuotePackageItem;
      serviceLabel: string;
      baseOrder: number;
      usageScore: number;
    }> = [];

    if (selectedQuoteObj && selectedQuotePackages.length > 0) {
      baseList = selectedQuotePackages
        .filter((pkg) => {
          if (!kw) return true;
          const hay = [pkg.packageName, pkg.serviceName, pkg.note]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return hay.includes(kw);
        })
        .map((pkg, idx) => ({
          key: `${selectedQuoteObj.id}-${pkg.id || idx}`,
          quote: selectedQuoteObj,
          pkg,
          serviceLabel:
            pkg.serviceName && pkg.serviceName !== 'ALL'
              ? pkg.serviceName
              : selectedQuoteObj.serviceName && selectedQuoteObj.serviceName !== 'ALL'
              ? selectedQuoteObj.serviceName
              : '',
          baseOrder: idx,
          usageScore:
            packageFrequencyMap.get((pkg.packageName || '').trim().toLowerCase()) || 0,
        }));
    } else {
      for (let i = 0; i < suggestedPackages.length; i += 1) {
        const sug = suggestedPackages[i];
        const q = quotes.find((item) => item.id === sug.quoteId);
        if (!q) continue;
        baseList.push({
          key: `${sug.quoteId}-${sug.pkg.id || i}`,
          quote: q,
          pkg: sug.pkg,
          serviceLabel: sug.resolvedServiceName || '',
          baseOrder: i,
          usageScore:
            packageFrequencyMap.get((sug.pkg.packageName || '').trim().toLowerCase()) || 0,
        });
      }
    }

    return baseList
      .sort((a, b) => {
        if (b.usageScore !== a.usageScore) return b.usageScore - a.usageScore;
        return a.baseOrder - b.baseOrder;
      })
      .map(({ baseOrder: _bo, ...rest }) => rest);
  })();

  const totalQuickPackageCount = selectedQuoteObj
    ? selectedQuotePackages.length
    : collectSuggestedPackages(quotes, selectedServices, '').length;
  const visibleQuickPackageCards = showAllQuickPackages
    ? quickPackageCards
    : quickPackageCards.slice(0, 2);

  const applyQuotePackageSelection = (
    quote: QuoteTemplateMeta,
    pkg?: QuotePackageItem
  ) => {
    const resolvedService =
      pkg?.serviceName && pkg.serviceName !== 'ALL'
        ? pkg.serviceName
        : quote.serviceName && quote.serviceName !== 'ALL'
          ? quote.serviceName
          : '';
    if (resolvedService) {
      if (selectedServices.length === 0) {
        setSelectedServices([resolvedService]);
      } else if (!selectedServices.includes(resolvedService)) {
        setSelectedServices((prev) => [...prev, resolvedService]);
      }
    }
    const nextPkgName = pkg?.packageName || quote.packageName || '';
    const nextCycle = pkg?.cycleMonths ?? quote.cycleMonths;
    const nextFee = pkg?.feePreTax ?? quote.feePreTax;
    const nextEquipFee = pkg?.equipmentFee ?? quote.equipmentFee;
    const nextEquipQty = pkg?.equipmentQty ?? quote.equipmentQty;
    const nextNote = pkg?.note || quote.note || '';

    if (nextPkgName) {
      setPackageName(nextPkgName);
      const normKey = nextPkgName.trim().toLowerCase();
      setPkgPickCounts((prev) => {
        const next = { ...prev, [normKey]: (prev[normKey] || 0) + 1 };
        try {
          safeStorage.setItem(
            `vnpt_pkg_pick_freq_v1_${(targetUsername || 'default').trim().toLowerCase()}`,
            JSON.stringify(next)
          );
        } catch {
          // ignore
        }
        return next;
      });
    }
    if (nextCycle !== undefined && nextCycle >= 0) {
      setCycleMonths(String(nextCycle));
    }
    if (nextFee !== undefined && nextFee > 0) {
      setFeePreTax(String(nextFee));
    }
    if (nextEquipFee !== undefined && nextEquipFee >= 0) {
      setEquipmentFee(String(nextEquipFee));
    }
    if (nextEquipQty !== undefined && nextEquipQty >= 0) {
      setEquipmentQty(String(Math.round(nextEquipQty)));
    }
    if (nextNote && !note.trim()) {
      setNote(nextNote);
    }
    setSelectedQuoteId(quote.id);
    setAppliedQuoteBanner({
      id: quote.id,
      name: quote.name,
      fileName: quote.fileName,
    });

    const appliedParts = [
      resolvedService || '',
      nextPkgName,
      nextFee && nextFee > 0 ? formatVND(nextFee) : '',
    ].filter(Boolean);
    showToast(
      `Đã áp dụng gói "${nextPkgName || quote.name}"${appliedParts.length ? ` (${appliedParts.join(' · ')})` : ''}.`,
      'success'
    );
  };

  const handleApplyQuote = async (quoteId: string, specificPkg?: QuotePackageItem) => {
    setSelectedQuoteId(quoteId);
    if (!quoteId) {
      setAppliedQuoteBanner(null);
      return;
    }
    const target = quotes.find((q) => q.id === quoteId);
    if (!target) return;

    const firstPkg = specificPkg || getQuotePackages(target)[0];
    applyQuotePackageSelection(target, firstPkg);
  };

  const handleDownloadSelectedQuote = async (quoteId: string) => {
    if (!quoteId || quoteActionBusy) return;
    setQuoteActionBusy(true);
    try {
      const stored = await getQuoteBinary(quoteId, targetUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file báo giá để tải về.', 'warning');
        return;
      }
      const blob = new Blob([stored.binary], {
        type: stored.meta.mimeType || 'application/octet-stream',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = stored.meta.fileName || stored.meta.name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Đã tải file báo giá: ${stored.meta.fileName}`, 'success');
    } catch {
      showToast('Không thể tải file báo giá.', 'error');
    } finally {
      setQuoteActionBusy(false);
    }
  };

  const validatePaymentDate = (showAlertOnInvalid: boolean): string | null => {
    const raw = paymentDateText.trim();
    if (!raw) {
      setPaymentDateISO('');
      return '';
    }
    const iso = parseVNDateInputToISO(raw);
    if (!iso) {
      if (showAlertOnInvalid) {
        showToast('Ngày thanh toán không hợp lệ. Vui lòng nhập theo dạng dd/mm/yyyy hoặc ddmmyyyy.', 'error');
      }
      return null;
    }
    setPaymentDateISO(iso);
    setPaymentDateText(formatDateVN(iso));
    return iso;
  };

  const submitRecord = async (openWordExport = false) => {
    const targetContractMonth = getYearMonth(contractDate);

    if (isPeriodLocked(targetContractMonth, lockedPeriods)) {
      showToast(
        `Kỳ lương tháng ${formatPeriodLabel(targetContractMonth)} đã Chốt sổ, không thể thêm/sửa hợp đồng thuộc kỳ này.`,
        'error'
      );
      return;
    }

    if (!customerName.trim()) {
      setActiveModalTab('core');
      showToast('Vui lòng nhập Tên khách hàng / Đơn vị trước khi lưu!', 'error');
      return;
    }

    if (!paymentCode.trim() || !subscriberCode.trim()) {
      setActiveModalTab('core');
      showToast('Vui lòng nhập đầy đủ Mã thanh toán và Mã thuê bao!', 'error');
      return;
    }

    if (selectedServices.length === 0) {
      setActiveModalTab('core');
      showToast('Vui lòng chọn ít nhất 1 Loại dịch vụ trước khi lưu!', 'error');
      setSvcDropdownOpen(true);
      return;
    }

    const feeVal = Number(feePreTax);
    if (!Number.isFinite(feeVal) || feeVal <= 0) {
      setActiveModalTab('core');
      showToast('Phí DV trước thuế bắt buộc phải lớn hơn 0!', 'error');
      setTimeout(() => feePreTaxRef.current?.focus(), 20);
      return;
    }

    const parsedInvISO = validateInvoiceDate(true);
    if (parsedInvISO === null) {
      setActiveModalTab('core');
      setTimeout(() => invoiceDateRef.current?.focus(), 20);
      return;
    }

    const targetInvoiceMonth = getYearMonth(parsedInvISO);
    if (isPeriodLocked(targetInvoiceMonth, lockedPeriods)) {
      showToast(
        `Ngày xuất hóa đơn thuộc kỳ lương tháng ${formatPeriodLabel(targetInvoiceMonth)} đã Chốt sổ.`,
        'error'
      );
      return;
    }

    const parsedPayISO = validatePaymentDate(true);
    if (parsedPayISO === null) {
      paymentDateRef.current?.focus();
      return;
    }

    const targetPaymentMonth = getYearMonth(parsedPayISO);
    if (isPeriodLocked(targetPaymentMonth, lockedPeriods)) {
      showToast(
        `Ngày thanh toán thuộc kỳ lương tháng ${formatPeriodLabel(targetPaymentMonth)} đã Chốt sổ.`,
        'error'
      );
      return;
    }

    const payload: ContractRecord = {
      id: editingRecord
        ? editingRecord.id
        : `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      contractDate,
      docStatus,
      paymentCode: paymentCode.trim(),
      subscriberCode: subscriberCode.trim(),
      ...(onebssTransactionCode.trim()
        ? { onebssTransactionCode: onebssTransactionCode.trim() }
        : {}),
      ...(onebssCustomerCode.trim()
        ? { onebssCustomerCode: onebssCustomerCode.trim() }
        : {}),
      services: [...selectedServices],
      service: selectedServices.join(', '),
      taxId: taxId.trim(),
      customerName: customerName.trim(),
      ...(customerAddress.trim() ? { customerAddress: customerAddress.trim() } : {}),
      ...(representativeName.trim() ? { representativeName: representativeName.trim() } : {}),
      ...(representativeTitle.trim() ? { representativeTitle: representativeTitle.trim() } : {}),
      ...(representativeIdCard.trim() ? { representativeIdCard: representativeIdCard.trim() } : {}),
      ...(representativeIdDate.trim() ? { representativeIdDate: representativeIdDate.trim() } : {}),
      ...(representativeIdPlace.trim() ? { representativeIdPlace: representativeIdPlace.trim() } : {}),
      ...(customerPhone.trim() ? { customerPhone: customerPhone.trim() } : {}),
      ...(customerEmail.trim() ? { customerEmail: customerEmail.trim() } : {}),
      ...(customerWebsite.trim() ? { customerWebsite: customerWebsite.trim() } : {}),
      ...(customerBankAccount.trim() ? { customerBankAccount: customerBankAccount.trim() } : {}),
      ...(customerBankName.trim() ? { customerBankName: customerBankName.trim() } : {}),
      ...(businessLicenseNo.trim() ? { businessLicenseNo: businessLicenseNo.trim() } : {}),
      ...(authorizationDoc.trim() ? { authorizationDoc: authorizationDoc.trim() } : {}),
      ...(contractNumber.trim() ? { contractNumber: contractNumber.trim() } : {}),
      customerCategory,
      registrationType,
      ...(handoverContactName.trim() ? { handoverContactName: handoverContactName.trim() } : {}),
      ...(handoverContactTitle.trim() ? { handoverContactTitle: handoverContactTitle.trim() } : {}),
      ...(handoverContactPhone.trim() ? { handoverContactPhone: handoverContactPhone.trim() } : {}),
      ...(handoverContactEmail.trim() ? { handoverContactEmail: handoverContactEmail.trim() } : {}),
      ...(handoverContactIdCard.trim() ? { handoverContactIdCard: handoverContactIdCard.trim() } : {}),
      ...(handoverContactIdDate.trim() ? { handoverContactIdDate: handoverContactIdDate.trim() } : {}),
      ...(hasValidCoordinates(customerLat, customerLng)
        ? { customerLat, customerLng }
        : {}),
      ...(customerLocationNote.trim()
        ? { customerLocationNote: customerLocationNote.trim() }
        : {}),
      ...(serviceSerial.trim() ? { serviceSerial: serviceSerial.trim() } : {}),
      ...(serviceAccount.trim() ? { serviceAccount: serviceAccount.trim() } : {}),
      ...(servicePassword.trim() ? { servicePassword: servicePassword.trim() } : {}),
      ...(servicePortalUrl.trim() ? { servicePortalUrl: servicePortalUrl.trim() } : {}),
      cycleMonths: Math.max(0, Math.round(Number(cycleMonths) || 0)),
      serviceQty: parseVnIntegerInput(serviceQty, 1, 1),
      packageName: packageName.trim(),
      feePreTax: feeVal,
      taxRatePct: resolveTaxRatePct(taxRatePct, getDefaultTaxRatePct(contractDate)),
      ...(serviceTaxOverride.trim() !== ''
        ? { serviceTaxOverride: parseVnIntegerInput(serviceTaxOverride, 0, 0) }
        : {}),
      equipmentFee: Math.max(0, Number(equipmentFee) || 0),
      equipmentQty: Math.max(0, Math.round(Number(equipmentQty) || 0)),
      invoiceDate: parsedInvISO,
      invoiceNo: parsedInvISO ? invoiceNo.trim() : '',
      paymentDate: parsedPayISO,
      unitSalaryPct: Math.max(0, Number(unitSalaryPct) || 0),
      commissionPct: Math.max(0, Number(commissionPct) || 0),
      note: note.trim(),
      ...(preferredTemplateId ? { preferredTemplateId } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
    };

    await onSave(payload, Boolean(editingRecord), { openWordExport });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitRecord(false);
  };

  const hasValidInvoice = Boolean(invoiceDateISO);
  const hasValidPayment = Boolean(paymentDateISO);

  const numericFeePreTax = Math.max(0, Number(feePreTax) || 0);
  const numericServiceQty = parseVnIntegerInput(serviceQty, 1, 1);
  const liveSubtotalPreTax = Math.round(numericFeePreTax * numericServiceQty);
  const numericEquipFee = Math.max(0, Number(equipmentFee) || 0);
  const numericEquipQty = Math.max(0, Math.round(Number(equipmentQty) || 0));
  const isVnptCaSelected = isVnptCaServicesList(selectedServices);
  const tokenInStockTotal = useMemo(() => getTokenInStockCount(tokenInventory), [tokenInventory]);
  const prevAutoDeductedForThisRecord = useMemo(
    () => (editingRecord ? getAutoDeductedQtyForContract(tokenInventory, editingRecord.id) : 0),
    [tokenInventory, editingRecord]
  );
  const hasEquipmentValues = numericEquipFee > 0 || numericEquipQty > 0;
  const equipmentExpanded = showEquipmentFields || hasEquipmentValues || isVnptCaSelected;

  const liveTaxRatePct = resolveTaxRatePct(taxRatePct, getDefaultTaxRatePct(contractDate));
  const liveTaxMultiplier = 1 + liveTaxRatePct / 100;
  const liveAutoServiceTax = Math.round(liveSubtotalPreTax * liveTaxMultiplier) - liveSubtotalPreTax;
  const hasManualTaxInput = serviceTaxOverride.trim() !== '';
  const liveServiceTaxAmount = hasManualTaxInput
    ? parseVnIntegerInput(serviceTaxOverride, 0, 0)
    : liveAutoServiceTax;
  const liveServiceAfterTax = liveSubtotalPreTax + liveServiceTaxAmount;
  const liveEquipAfterTax = Math.round(numericEquipFee * liveTaxMultiplier);
  const liveTotalAfterTax = liveServiceAfterTax + liveEquipAfterTax;
  const numericUnitPct = Math.max(0, Number(unitSalaryPct) || 0);
  const numericCommPct = Math.max(0, Number(commissionPct) || 0);
  const liveUnitSalary = hasValidInvoice
    ? Math.round((liveSubtotalPreTax * numericUnitPct) / 100)
    : 0;
  const liveCommission = hasValidPayment
    ? Math.round((liveSubtotalPreTax * numericCommPct) / 100)
    : 0;
  const liveNetIncome = liveUnitSalary + liveCommission;

  const liveExpiryLabel = (() => {
    const months = Math.max(0, Math.round(Number(cycleMonths) || 0));
    if (!contractDate || months <= 0) return 'Không thời hạn';
    const parts = contractDate.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return '';
    const exp = new Date(parts[0], parts[1] - 1 + months, parts[2]);
    return `${String(exp.getDate()).padStart(2, '0')}/${String(exp.getMonth() + 1).padStart(2, '0')}/${exp.getFullYear()}`;
  })();

  const legalFilledCount = [
    contractNumber,
    customerAddress,
    representativeName,
    representativeIdCard,
    customerPhone,
    customerBankAccount,
  ].filter((v) => String(v || '').trim() !== '').length;

  const fillTodayInvoiceDate = () => {
    const todayIso = getTodayISODate();
    if (isPeriodLocked(getYearMonth(todayIso), lockedPeriods)) {
      showToast(
        `Ngày xuất hóa đơn thuộc kỳ lương tháng ${formatPeriodLabel(getYearMonth(todayIso))} đã Chốt sổ.`,
        'error'
      );
      return;
    }
    setInvoiceDateISO(todayIso);
    setInvoiceDateText(formatDateVN(todayIso));
    showToast(`Đã điền ngày xuất hóa đơn hôm nay (${formatDateVN(todayIso)}).`, 'success');
  };

  const fillTodayPaymentDate = () => {
    const todayIso = getTodayISODate();
    if (isPeriodLocked(getYearMonth(todayIso), lockedPeriods)) {
      showToast(
        `Ngày thanh toán thuộc kỳ lương tháng ${formatPeriodLabel(getYearMonth(todayIso))} đã Chốt sổ.`,
        'error'
      );
      return;
    }
    setPaymentDateISO(todayIso);
    setPaymentDateText(formatDateVN(todayIso));
    showToast(`Đã điền ngày thanh toán hôm nay (${formatDateVN(todayIso)}).`, 'success');
  };

  return (
    <div className="animate-modal-backdrop fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-0 sm:p-3">
      <div className="mobile-touch-form animate-modal-dialog bg-white rounded-none sm:rounded-2xl shadow-2xl max-w-4xl w-full h-[100dvh] sm:h-auto sm:max-h-[95vh] border-0 sm:border sm:border-slate-200 flex flex-col overflow-hidden">
        {/* Compact Modal Header + Clean 3-Tab Bar */}
        <div className="border-b border-slate-200 bg-white shrink-0">
          <div className="flex items-center justify-between px-3 sm:px-5 py-2 sm:py-2.5 gap-2">
            <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-sky-50 border border-sky-200/70 text-[#005aab] flex items-center justify-center shrink-0">
                <FilePlus2 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm sm:text-[15px] font-bold text-slate-900 truncate leading-tight">
                  {editingRecord ? 'Chỉnh Sửa Hợp Đồng / Công Việc' : 'Thêm Công Việc / Hợp Đồng Mới'}
                </h3>
                <p className="hidden sm:block text-[11px] text-slate-500 truncate">
                  Nhập nhanh thông tin chính · Tự tính VAT, ngày hết hạn và tạm tính lương
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng biểu mẫu"
              className="w-9 h-9 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Nhóm nhập liệu hợp đồng"
            className="px-3.5 sm:px-5 flex items-center gap-1 border-t border-slate-100 bg-slate-50/70 overflow-x-auto no-scrollbar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeModalTab === 'core'}
              onClick={() => setActiveModalTab('core')}
              className={`h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeModalTab === 'core'
                  ? 'border-[#005aab] text-[#005aab] bg-white/80'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Thông tin chính</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeModalTab === 'legal'}
              onClick={() => {
                setActiveModalTab('legal');
                setShowLegalDetails(true);
              }}
              className={`h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeModalTab === 'legal'
                  ? 'border-[#005aab] text-[#005aab] bg-white/80'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Pháp lý xuất Word</span>
              <span
                className={`text-[10.5px] font-bold tabular-nums ${
                  legalFilledCount >= 4 ? 'text-emerald-700' : 'text-slate-400'
                }`}
              >
                ({legalFilledCount}/6)
              </span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={activeModalTab === 'attachments'}
              onClick={() => setActiveModalTab('attachments')}
              className={`h-9 px-3 text-xs font-semibold inline-flex items-center gap-1.5 border-b-2 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeModalTab === 'attachments'
                  ? 'border-[#005aab] text-[#005aab] bg-white/80'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span>Ảnh &amp; Chứng từ</span>
              {attachments.length > 0 && (
                <span className="text-[10.5px] font-bold text-[#005aab] tabular-nums">
                  ({attachments.length})
                </span>
              )}
            </button>
          </div>
        </div>

        <form
          onSubmit={handleSubmit}
          onInvalid={() => setActiveModalTab('core')}
          className="flex-1 flex flex-col min-h-0"
        >
          <div className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-3 space-y-3">
            {/* ==================== TAB 1: CORE WORK & CONTRACT ENTRY ==================== */}
            <div className={activeModalTab === 'core' ? 'space-y-3' : 'hidden'}>
              {prefillDraft && !editingRecord && (
                <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
                  <FileSignature className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    {prefillDraft.sourceBadge ? (
                      <>
                        Đã tự nạp từ <strong>{prefillDraft.sourceBadge}</strong>:{' '}
                        <strong>{prefillDraft.displayName || prefillDraft.customerName}</strong> — kiểm tra phí &amp; dịch vụ rồi bấm{' '}
                        <strong>Lưu Công Việc</strong> (hoặc <strong>Lưu &amp; Xuất Word</strong>).
                      </>
                    ) : (
                      <>
                        Đang chốt từ HĐ đi ký trước <strong>{prefillDraft.displayName || prefillDraft.customerName}</strong> — kiểm tra phí &amp; dịch vụ rồi bấm{' '}
                        <strong>Lưu Công Việc</strong>.
                      </>
                    )}
                  </span>
                </div>
              )}

              {appliedQuoteBanner && !editingRecord && (
                <div className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-xs text-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ReceiptText className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">
                      Báo giá đang chọn: <strong>{appliedQuoteBanner.name}</strong>{' '}
                      <span className="text-slate-500">({appliedQuoteBanner.fileName})</span>
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={quoteActionBusy}
                      onClick={() => void handleDownloadSelectedQuote(appliedQuoteBanner.id)}
                      className="h-6 px-2 rounded-md bg-white hover:bg-slate-50 border border-blue-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" />
                      <span>Tải</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAppliedQuoteBanner(null)}
                      title="Ẩn thông báo"
                      className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}

              {/* COMPACT AUTO-FILL STRIP: CUSTOMER DIRECTORY + CAMERA OCR + XML/PDF */}
              <div
                ref={custDirWrapperRef}
                className="p-2 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5 relative"
              >
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={custDirSearch}
                      onFocus={() => setCustDirOpen(true)}
                      onChange={(e) => {
                        setCustDirSearch(e.target.value);
                        setCustDirOpen(true);
                      }}
                      placeholder="Điền nhanh khách quen (MST / CCCD / Tên)..."
                      autoComplete="off"
                      className="w-full h-10 sm:h-8 pl-8 pr-8 sm:pr-7 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#005aab]"
                    />
                    {custDirSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustDirSearch('');
                          setCustDirOpen(false);
                          setHistoryBadgeCount(null);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}

                    {custDirOpen && (
                      <div className="absolute left-0 right-0 mt-1 bg-white rounded-xl shadow-2xl border border-slate-200 max-h-52 overflow-y-auto z-50 divide-y divide-slate-100">
                        {filteredDirectory.length === 0 ? (
                          <div className="px-3 py-2 text-xs text-slate-400 italic">
                            Chưa tìm thấy khách hàng cũ khớp "{custDirSearch.trim()}".
                          </div>
                        ) : (
                          filteredDirectory.map((c, idx) => (
                            <button
                              key={`${c.taxId}-${idx}`}
                              type="button"
                              onClick={() => handleSelectDirectoryItem(c)}
                              className="w-full px-3 py-2 sm:py-1.5 text-left hover:bg-blue-50 transition flex items-center justify-between gap-2 cursor-pointer"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 truncate">
                                  {c.customerName || '(Chưa đặt tên)'}
                                </div>
                                <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                  <span className="font-semibold tabular-nums text-[#005aab]">
                                    {c.taxId || 'Không có MST'}
                                  </span>
                                  {c.lastServices.length > 0 && (
                                    <span className="truncate">· {c.lastServices.join(', ')}</span>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 text-[10px] font-semibold text-slate-600">
                                {c.savedAttachments && c.savedAttachments.length > 0 && (
                                  <span className="text-emerald-700">{c.savedAttachments.length} ảnh</span>
                                )}
                                <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700">
                                  {c.contractCount > 0 ? `${c.contractCount} HĐ` : 'Danh mục'}
                                </span>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-2 sm:flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setQrScanMode('auto');
                        setQrScanOpen(true);
                      }}
                      title="Quét QR trực tiếp CCCD gắn chip, Hóa đơn điện tử, GPKD/MST hoặc Serial USB Token (không tốn AI)"
                      className="h-9 sm:h-8 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold transition border whitespace-nowrap bg-sky-600 hover:bg-sky-700 text-white border-sky-700 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5 shrink-0" />
                      <span className="sm:hidden">Quét QR</span>
                      <span className="hidden sm:inline">Quét QR</span>
                    </button>

                    <button
                      type="button"
                      disabled={fieldOcrScanning || invoiceParsing}
                      onClick={() => setFieldCameraModalOpen(true)}
                      title="Chụp ĐKKD / CCCD 2 mặt bằng camera để tự động điền thông tin"
                      className={`h-9 sm:h-8 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold transition border whitespace-nowrap ${
                        fieldOcrScanning
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 cursor-wait'
                          : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 cursor-pointer'
                      }`}
                    >
                      {fieldOcrScanning ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span className="truncate">{fieldOcrProgress || 'Đang quét'}</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5 shrink-0" />
                          <span className="sm:hidden">Chụp OCR</span>
                          <span className="hidden sm:inline">Quét ĐKKD / CCCD</span>
                        </>
                      )}
                    </button>

                    <input
                      ref={invoiceFileInputRef}
                      type="file"
                      accept=".xml,text/xml,application/xml,.pdf,application/pdf,image/*"
                      onChange={handleInvoiceFileSelected}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={invoiceParsing || fieldOcrScanning}
                      onClick={() => invoiceFileInputRef.current?.click()}
                      title="Đọc nhanh từ file hóa đơn điện tử .XML hoặc .PDF"
                      className={`h-9 sm:h-8 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-semibold transition border whitespace-nowrap ${
                        invoiceParsing
                          ? 'bg-slate-200 text-slate-500 border-slate-300 cursor-wait'
                          : 'bg-white hover:bg-blue-50 text-[#005aab] border-blue-200 cursor-pointer'
                      }`}
                    >
                      {invoiceParsing ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>Đang đọc...</span>
                        </>
                      ) : (
                        <>
                          <Upload className="w-3.5 h-3.5 shrink-0" />
                          <span>XML / PDF</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMobileShowCompanySearch((prev) => {
                          const next = !prev;
                          if (next) {
                            setTimeout(() => aiEnterpriseInputRef.current?.focus(), 60);
                          }
                          return next;
                        });
                      }}
                      className={`sm:hidden h-9 inline-flex items-center justify-center gap-1 px-2 rounded-lg text-[11px] font-semibold transition border whitespace-nowrap cursor-pointer ${
                        mobileShowCompanySearch
                          ? 'bg-[#005aab] text-white border-[#005aab]'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" />
                      <span>Tìm Cty</span>
                    </button>
                  </div>
                </div>

                {historyBadgeCount !== null && (
                  <div className="text-[11px] text-emerald-800 font-medium flex items-center gap-1.5 px-0.5">
                    <Contact className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>
                      Đã áp dụng khách quen (<strong>{historyBadgeCount} HĐ</strong> trước đó).
                    </span>
                  </div>
                )}

                {appliedFieldOcrInfo && (
                  <div className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-emerald-950 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium min-w-0">
                        <span className="font-bold text-emerald-700">
                          {OCR_DOC_TYPE_LABELS[appliedFieldOcrInfo.docType || 'OTHER']}:
                        </span>
                        {appliedFieldOcrInfo.customerName && (
                          <strong>{appliedFieldOcrInfo.customerName}</strong>
                        )}
                        {appliedFieldOcrInfo.taxId && (
                          <span className="tabular-nums">· MST/CCCD <strong>{appliedFieldOcrInfo.taxId}</strong></span>
                        )}
                        {appliedFieldOcrInfo.representativeName && (
                          <span>· ĐD: <strong>{appliedFieldOcrInfo.representativeName}</strong></span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => setAppliedFieldOcrInfo(null)}
                        title="Ẩn tóm tắt quét ảnh"
                        className="text-emerald-700 hover:text-emerald-900 p-0.5 cursor-pointer shrink-0"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {appliedFieldOcrInfo.candidates && appliedFieldOcrInfo.candidates.length > 1 && (
                      <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-emerald-200/70">
                        <span className="text-[10.5px] font-semibold text-emerald-800">Chọn đơn vị:</span>
                        {appliedFieldOcrInfo.candidates.map((cand, idx) => (
                          <button
                            key={`${cand.label}-${cand.taxId}-${idx}`}
                            type="button"
                            onClick={() => applyFieldOcrCandidate(cand)}
                            className="px-2 py-0.5 rounded bg-white hover:bg-emerald-100 text-slate-800 border border-emerald-300 text-[10.5px] font-medium cursor-pointer"
                          >
                            {cand.label}: <strong>{cand.customerName || cand.taxId}</strong>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {appliedInvoiceInfo && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px]">
                    <div className="text-emerald-900 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                      <span className="font-bold text-emerald-700">
                        {appliedInvoiceInfo.sourceType === 'xml' ? 'XML chuẩn' : 'PDF trích xuất'}:
                      </span>
                      {appliedInvoiceInfo.invoiceNo && (
                        <span className="tabular-nums">Số HĐ <strong>{appliedInvoiceInfo.invoiceNo}</strong></span>
                      )}
                      {appliedInvoiceInfo.invoiceDate && (
                        <span className="tabular-nums">· Ngày <strong>{formatDateVN(appliedInvoiceInfo.invoiceDate)}</strong></span>
                      )}
                      {appliedInvoiceInfo.taxId && (
                        <span className="tabular-nums">· MST <strong>{appliedInvoiceInfo.taxId}</strong></span>
                      )}
                      {appliedInvoiceInfo.feePreTax > 0 && (
                        <span className="tabular-nums">· Trước thuế <strong>{formatVND(appliedInvoiceInfo.feePreTax)}</strong></span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setAppliedInvoiceInfo(null)}
                      title="Ẩn thông báo hóa đơn"
                      className="text-emerald-700 hover:text-emerald-900 p-0.5 cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* ZONE 1: KHÁCH HÀNG & DỊCH VỤ */}
              <div className="space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                  <h4 className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-[#005aab] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      1
                    </span>
                    <span>Khách hàng &amp; Dịch vụ</span>
                  </h4>
                  <div className="flex items-center gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModalTab('legal');
                        setShowLegalDetails(true);
                      }}
                      className="text-[#005aab] hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Building2 className="w-3 h-3" />
                      <span>Hồ sơ Bên A ({legalFilledCount}/6)</span>
                    </button>
                    <span className="text-slate-300 hidden sm:inline">·</span>
                    <span className="text-slate-400 hidden sm:inline">* Bắt buộc</span>
                  </div>
                </div>

                {/* Google Search Grounding Enterprise Lookup Bar (1-tap toggle on mobile; always open on desktop) */}
                <div
                  className={`rounded-lg border border-blue-200/90 bg-blue-50/45 p-2 space-y-2 ${
                    mobileShowCompanySearch || aiEnterpriseResult || aiEnterpriseError || aiEnterpriseLoading
                      ? 'block'
                      : 'hidden sm:block'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                    <div className="relative flex-1 min-w-0">
                      <Sparkles className="w-3.5 h-3.5 text-[#005aab] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        ref={aiEnterpriseInputRef}
                        type="text"
                        value={aiEnterpriseQuery}
                        onChange={(e) => {
                          setAiEnterpriseQuery(e.target.value);
                          if (aiEnterpriseError) setAiEnterpriseError('');
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleGoogleEnterpriseLookup();
                          }
                        }}
                        placeholder="Gõ Tên công ty hoặc MST để tra cứu tự động..."
                        className="w-full h-10 sm:h-8 pl-8 pr-7 rounded-lg border border-blue-200 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#005aab]"
                      />
                      {aiEnterpriseQuery && (
                        <button
                          type="button"
                          onClick={() => {
                            setAiEnterpriseQuery('');
                            setAiEnterpriseError('');
                          }}
                          title="Xóa từ khóa tra cứu"
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={aiEnterpriseLoading}
                      onClick={() => void handleGoogleEnterpriseLookup()}
                      title="Dùng Google Search AI tra cứu MST, tên công ty, địa chỉ trụ sở và đại diện pháp luật"
                      className="h-10 sm:h-8 px-3 rounded-lg bg-[#005aab] hover:bg-[#004687] disabled:opacity-60 text-white text-xs sm:text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition cursor-pointer whitespace-nowrap"
                    >
                      {aiEnterpriseLoading ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                          <span>Đang tra Google...</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-3.5 h-3.5 shrink-0" />
                          <span>Tra Google AI</span>
                        </>
                      )}
                    </button>
                  </div>

                  {aiEnterpriseError && (
                    <div className="px-2.5 py-1.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                        <span>{aiEnterpriseError}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setAiEnterpriseError('')}
                        className="text-amber-700 hover:text-amber-900 p-0.5 shrink-0 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}

                  {aiEnterpriseResult && aiEnterpriseResult.found && aiEnterpriseResult.candidates.length > 0 && (
                    <div className="rounded-lg bg-white border border-blue-200/80 p-2 space-y-2">
                      <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-100">
                        <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5 min-w-0">
                          <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">
                            {aiEnterpriseResult.candidates.length === 1
                              ? 'Đã tìm thấy & điền tự động từ Google Search'
                              : `Tìm thấy ${aiEnterpriseResult.candidates.length} doanh nghiệp — chọn đơn vị để điền vào hợp đồng`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveModalTab('legal');
                              setShowLegalDetails(true);
                            }}
                            className="text-[10.5px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                          >
                            Mở Hồ sơ Bên A
                          </button>
                          <button
                            type="button"
                            onClick={() => setAiEnterpriseResult(null)}
                            title="Ẩn kết quả tra cứu"
                            className="text-slate-400 hover:text-slate-700 p-0.5 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1.5 max-h-56 overflow-y-auto">
                        {aiEnterpriseResult.candidates.map((cand, idx) => {
                          const candKey = cand.taxId || cand.customerName || String(idx);
                          const isApplied = selectedGroundedKey === candKey;
                          const statusLower = (cand.status || '').toLowerCase();
                          const isInactive =
                            statusLower.includes('ngừng') ||
                            statusLower.includes('tạm') ||
                            statusLower.includes('khóa') ||
                            statusLower.includes('giải thể');
                          return (
                            <div
                              key={`${candKey}-${idx}`}
                              className={`rounded-md border p-2 text-[11px] transition ${
                                isApplied
                                  ? 'border-emerald-300 bg-emerald-50/55'
                                  : 'border-slate-200 bg-slate-50/50 hover:border-blue-300 hover:bg-blue-50/30'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                    <span className="font-bold text-slate-900">
                                      {cand.customerName || '(Chưa rõ tên công ty)'}
                                    </span>
                                    {cand.taxId && (
                                      <span className="font-semibold tabular-nums text-[#005aab]">
                                        MST: {cand.taxId}
                                      </span>
                                    )}
                                    {cand.status && (
                                      <span
                                        className={`text-[10.5px] font-semibold ${
                                          isInactive ? 'text-rose-700' : 'text-emerald-700'
                                        }`}
                                      >
                                        · {cand.status}
                                      </span>
                                    )}
                                  </div>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-0.5 text-slate-600">
                                    <div className="flex items-start gap-1 min-w-0">
                                      <UserCheck className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                                      <span className="min-w-0">
                                        ĐDPL:{' '}
                                        <strong className="text-slate-800">
                                          {cand.representativeName || 'Chưa có thông tin công khai'}
                                        </strong>
                                        {cand.representativeTitle ? ` (${cand.representativeTitle})` : ''}
                                      </span>
                                    </div>
                                    <div className="flex items-start gap-1 min-w-0">
                                      <MapPin className="w-3 h-3 text-slate-400 shrink-0 mt-0.5" />
                                      <span className="min-w-0 break-words">
                                        {cand.address || 'Chưa có địa chỉ công khai'}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => applyGroundedEnterpriseCandidate(cand, true)}
                                  className={`h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition cursor-pointer ${
                                    isApplied
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-300'
                                  }`}
                                >
                                  <Check className="w-3 h-3" />
                                  <span>{isApplied ? 'Đã điền' : 'Áp dụng'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {aiEnterpriseResult.citations.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[10.5px] text-slate-500">
                          <span className="font-semibold text-slate-600">Nguồn xác thực:</span>
                          {aiEnterpriseResult.citations.slice(0, 5).map((cite, idx) => (
                            <a
                              key={`${cite.url}-${idx}`}
                              href={cite.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-0.5 text-[#005aab] hover:underline max-w-[200px] truncate"
                              title={cite.title || cite.url}
                            >
                              <span className="truncate">{cite.title || cite.url}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Row 1: MST-first on mobile for instant auto-fill; Customer Name first on desktop */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="order-2 sm:order-1 sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Tên khách hàng / Đơn vị <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Nhập đầy đủ tên công ty hoặc cá nhân"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium focus:outline-none focus:border-[#005aab]"
                    />
                  </div>
                  <div className="order-1 sm:order-2 sm:col-span-4">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      MST / Số CCCD
                    </label>
                    <div className="flex items-center gap-1.5 sm:gap-1">
                      <input
                        type="text"
                        value={taxId}
                        onChange={(e) => {
                          setTaxId(e.target.value);
                          handleTaxIdLookup(e.target.value, false);
                        }}
                        onBlur={(e) => handleTaxIdLookup(e.target.value, true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && isEnterpriseTaxIdFormat(taxId)) {
                            e.preventDefault();
                            void handleOnlineTaxLookup();
                          }
                        }}
                        placeholder="VD: 1801234567"
                        className="flex-1 min-w-0 h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium tabular-nums focus:outline-none focus:border-[#005aab]"
                      />
                      <button
                        type="button"
                        disabled={taxOnlineLookingUp}
                        onClick={() => void handleOnlineTaxLookup()}
                        title="Tra cứu tên & địa chỉ doanh nghiệp từ cổng thuế theo MST"
                        className={`h-10 sm:h-8 px-3 sm:px-2 rounded-lg border text-xs sm:text-[11px] font-bold inline-flex items-center gap-1 shrink-0 transition cursor-pointer disabled:opacity-60 ${
                          isEnterpriseTaxIdFormat(taxId)
                            ? 'bg-[#005aab] hover:bg-[#004687] text-white border-[#005aab]'
                            : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
                        }`}
                      >
                        {taxOnlineLookingUp ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Globe className="w-3.5 h-3.5" />
                        )}
                        <span>Tra MST</span>
                      </button>
                    </div>
                  </div>
                  <div className="order-3 sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Ngày tạo HĐ <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={contractDate}
                      onChange={(e) => setContractDate(e.target.value)}
                      className="w-full h-10 sm:h-8 px-2 rounded-lg border border-slate-300 text-xs font-medium tabular-nums"
                    />
                  </div>
                </div>

                {(taxMatchCheck.loading ||
                  (taxMatchCheck.result &&
                    taxMatchCheck.result.verdict !== 'MATCH' &&
                    taxMatchCheck.result.verdict !== 'SKIPPED')) && (
                  <div>
                    {taxMatchCheck.loading ? (
                      <div className="px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#005aab] shrink-0" />
                        <span>Đang đối soát MST với Trang Tổng cục Thuế...</span>
                      </div>
                    ) : (
                      taxMatchCheck.result && (
                        <div
                          className={`px-2.5 py-1.5 rounded-lg border text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                            taxMatchCheck.result.verdict === 'MISMATCH' ||
                            taxMatchCheck.result.verdict === 'NOT_FOUND'
                              ? 'bg-rose-50 border-rose-200 text-rose-900'
                              : 'bg-amber-50 border-amber-200 text-amber-900'
                          }`}
                        >
                          <div className="flex items-start gap-1.5 min-w-0 flex-1">
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                              <span className="font-bold">Đối soát Thuế:</span> {taxMatchCheck.result.reason}
                              {taxMatchCheck.result.officialName && (
                                <span className="ml-1.5">
                                  · Tên chuẩn: <strong>{taxMatchCheck.result.officialName}</strong>
                                </span>
                              )}
                            </div>
                          </div>
                          {taxMatchCheck.result.officialName &&
                            taxMatchCheck.result.officialName !== customerName && (
                              <button
                                type="button"
                                onClick={() => {
                                  const res = taxMatchCheck.result!;
                                  setCustomerName(res.officialName);
                                  if (res.officialAddress && !customerAddress.trim()) {
                                    setCustomerAddress(res.officialAddress);
                                    setShowLegalDetails(true);
                                  }
                                  showToast(
                                    `Đã áp dụng tên đúng từ Trang Thuế: ${res.officialName}`,
                                    'success'
                                  );
                                }}
                                className="h-6 px-2 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-[10.5px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                <Check className="w-3 h-3 text-emerald-600" />
                                <span>Dùng tên Thuế</span>
                              </button>
                            )}
                        </div>
                      )
                    )}
                  </div>
                )}

                {/* Row 2: Service + Payment Code + Subscriber Code + Doc Status */}
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                  <div className="col-span-2 sm:col-span-4">
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="block text-[11px] font-semibold text-slate-700">
                        Loại dịch vụ <span className="text-red-500">*</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => onOpenCustomOption('service')}
                        className="text-[10.5px] font-bold text-[#005aab] hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Thêm DV</span>
                      </button>
                    </div>
                    <div className="relative" ref={multiSvcWrapperRef}>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !svcDropdownOpen;
                          setSvcDropdownOpen(next);
                          if (next) {
                            setSvcSearch('');
                            setTimeout(() => svcSearchInputRef.current?.focus(), 10);
                          }
                        }}
                        className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs bg-white text-left flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <span
                          className={`truncate ${
                            selectedServices.length === 0
                              ? 'text-slate-400'
                              : 'font-semibold text-slate-800'
                          }`}
                        >
                          {selectedServices.length === 0
                            ? 'Chọn 1 hoặc nhiều dịch vụ...'
                            : selectedServices.join(', ')}
                        </span>
                        <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      </button>

                      {svcDropdownOpen && (
                        <div className="absolute left-0 right-0 mt-1 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 space-y-1.5">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              ref={svcSearchInputRef}
                              type="text"
                              value={svcSearch}
                              onChange={(e) => setSvcSearch(e.target.value)}
                              onClick={(e) => e.stopPropagation()}
                              placeholder="Gõ tên dịch vụ để tìm..."
                              autoComplete="off"
                              className="w-full pl-8 pr-7 py-1 rounded-lg border border-slate-300 text-xs bg-slate-50"
                            />
                            {svcSearch && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSvcSearch('');
                                  svcSearchInputRef.current?.focus();
                                }}
                                title="Xóa từ khóa tìm kiếm"
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                          <div className="max-h-44 overflow-y-auto space-y-0.5 pr-0.5">
                            {normalizedServicesList.filtered.length === 0 ? (
                              <div className="px-2.5 py-2 text-[11px] text-slate-400 italic">
                                Không có dịch vụ khớp "{normalizedServicesList.rawKw}".
                              </div>
                            ) : (
                              normalizedServicesList.filtered.map((item) => {
                                const svc = item.name;
                                const kw = normalizedServicesList.kw;
                                const rawKw = normalizedServicesList.rawKw;
                                let labelNode: React.ReactNode = svc;
                                if (kw) {
                                  const matchIdx = item.lower.indexOf(kw);
                                  if (matchIdx !== -1) {
                                    labelNode = (
                                      <>
                                        {svc.slice(0, matchIdx)}
                                        <mark className="bg-amber-200 text-slate-900 rounded px-0.5 font-bold">
                                          {svc.slice(matchIdx, matchIdx + rawKw.length)}
                                        </mark>
                                        {svc.slice(matchIdx + rawKw.length)}
                                      </>
                                    );
                                  }
                                }
                                return (
                                  <label
                                    key={svc}
                                    className={`flex items-center gap-2 px-2 py-1 rounded-lg hover:bg-blue-50/70 cursor-pointer text-xs transition ${
                                      item.selected ? 'bg-blue-50/60 font-semibold text-blue-900' : 'text-slate-700'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={item.selected}
                                      onChange={() => toggleServiceSelection(svc)}
                                      className="w-3.5 h-3.5 rounded text-blue-600 shrink-0"
                                    />
                                    <span className="truncate">{labelNode}</span>
                                  </label>
                                );
                              })
                            )}

                            {normalizedServicesList.rawKw && !normalizedServicesList.exactMatchExists && (
                              <button
                                type="button"
                                onClick={handleQuickAddServiceClick}
                                className="w-full mt-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold text-left cursor-pointer transition"
                              >
                                <PlusCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span className="truncate">+ Thêm &amp; chọn "{normalizedServicesList.rawKw}"</span>
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Mobile 1-Tap Quick Service Chips (top 6 services) */}
                    {services.length > 0 && (
                      <div className="flex sm:hidden items-center gap-1.5 overflow-x-auto no-scrollbar pt-1.5">
                        {services.slice(0, 6).map((svc) => {
                          const active = selectedServices.includes(svc);
                          return (
                            <button
                              key={svc}
                              type="button"
                              onClick={() => toggleServiceSelection(svc)}
                              className={`h-8 px-2.5 rounded-lg border text-[11.5px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition ${
                                active
                                  ? 'bg-[#005aab] text-white border-[#005aab]'
                                  : 'bg-slate-50 text-slate-700 border-slate-200'
                              }`}
                            >
                              {svc}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Mã thanh toán <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={paymentCode}
                      onChange={(e) => setPaymentCode(e.target.value)}
                      placeholder="VD: STG-LD/00287976"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium tabular-nums"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Mã thuê bao <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={subscriberCode}
                      onChange={(e) => setSubscriberCode(e.target.value)}
                      placeholder="VD: edu001orl"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium tabular-nums"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Mã giao dịch OneBSS <span className="text-[10px] text-slate-400 font-normal">(MA_GD)</span>
                    </label>
                    <input
                      type="text"
                      value={onebssTransactionCode}
                      onChange={(e) => setOnebssTransactionCode(e.target.value)}
                      placeholder="VD: HCM-LD/00981234"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Mã KH OneBSS <span className="text-[10px] text-slate-400 font-normal">(MA_KH)</span>
                    </label>
                    <input
                      type="text"
                      value={onebssCustomerCode}
                      onChange={(e) => setOnebssCustomerCode(e.target.value)}
                      placeholder="VD: STG-00012456"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-2">
                    <div className="flex items-center justify-between mb-0.5">
                      <label className="block text-[11px] font-semibold text-slate-700">Trạng thái HS</label>
                      <button
                        type="button"
                        onClick={() => onOpenCustomOption('docStatus')}
                        className="text-[10.5px] font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>TT</span>
                      </button>
                    </div>
                    <select
                      value={docStatus}
                      onChange={(e) => setDocStatus(e.target.value)}
                      className="w-full h-10 sm:h-8 px-2 rounded-lg border border-slate-300 text-xs font-medium bg-white"
                    >
                      {docStatuses.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* ZONE 2: GÓI CƯỚC, CHU KỲ & DOANH THU */}
              <div className="space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                  <h4 className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-[#005aab] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      2
                    </span>
                    <span>Gói cước, Chu kỳ &amp; Doanh thu</span>
                  </h4>
                  {liveExpiryLabel && (
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      Hết hạn dự kiến: <strong className="text-slate-900">{liveExpiryLabel}</strong>
                    </span>
                  )}
                </div>

                {/* Compact Quote + Word Template Strip */}
                <div className="p-2 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <ReceiptText className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                      <select
                        aria-label="Báo giá tham chiếu"
                        value={selectedQuoteId}
                        onChange={(e) => {
                          setPkgQuickFilter('');
                          setShowAllQuickPackages(false);
                          void handleApplyQuote(e.target.value);
                        }}
                        className="flex-1 min-w-0 h-9 sm:h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-medium text-slate-800"
                      >
                        <option value="">
                          {sortedQuotes.length > 0
                            ? `Báo giá tham chiếu (${sortedQuotes.length})`
                            : 'Chưa có báo giá trong kho'}
                        </option>
                        {sortedQuotes.map((q) => {
                          const pkgs = getQuotePackages(q);
                          const pkgCountHint = pkgs.length > 1 ? ` · ${pkgs.length} gói` : '';
                          const priceHint = !pkgCountHint && q.feePreTax ? ` · ${formatVND(q.feePreTax)}` : '';
                          return (
                            <option key={q.id} value={q.id}>
                              {q.isDefault ? '★ ' : ''}
                              {q.name} ({q.serviceName === 'ALL' ? 'Mọi DV' : q.serviceName}
                              {pkgCountHint || priceHint})
                            </option>
                          );
                        })}
                      </select>
                      {selectedQuoteId && (
                        <button
                          type="button"
                          disabled={quoteActionBusy}
                          onClick={() => void handleDownloadSelectedQuote(selectedQuoteId)}
                          title="Tải file báo giá"
                          className="h-7 px-2 rounded-md bg-white border border-slate-200 hover:border-blue-300 text-[#005aab] text-[10.5px] font-semibold inline-flex items-center gap-0.5 cursor-pointer shrink-0"
                        >
                          <Download className="w-3 h-3" />
                        </button>
                      )}
                      {onOpenQuotesMenu && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenQuotesMenu();
                          }}
                          className="text-[10.5px] font-semibold text-indigo-600 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Kho BG
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 min-w-0">
                      <FileSignature className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                      <select
                        aria-label="Mẫu hợp đồng Word"
                        value={preferredTemplateId}
                        onChange={(e) => {
                          setPreferredTemplateId(e.target.value);
                          manualTemplateOverrideRef.current = e.target.value !== '';
                        }}
                        className="flex-1 min-w-0 h-9 sm:h-7 px-2 rounded-md border border-slate-300 bg-white text-[11px] font-medium text-slate-800"
                      >
                        <option value="">
                          {(() => {
                            const auto = findMatchingCustomTemplate(
                              wordTemplates,
                              selectedServices,
                              'CONTRACT'
                            );
                            return auto
                              ? `Mẫu Word: Tự chọn (${auto.name})`
                              : 'Mẫu Word: Mặc định VNPT';
                          })()}
                        </option>
                        {wordTemplates
                          .filter((t) => t.docKind === 'CONTRACT')
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.isDefault ? '★ ' : ''}
                              {t.name} ({t.serviceName === 'ALL' ? 'Mọi DV' : t.serviceName})
                            </option>
                          ))}
                      </select>
                      {onOpenTemplatesMenu && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenTemplatesMenu();
                          }}
                          className="text-[10.5px] font-semibold text-[#005aab] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Kho mẫu
                        </button>
                      )}
                    </div>
                  </div>

                  {totalQuickPackageCount > 0 && (
                    <div className="pt-1.5 border-t border-slate-200/70 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Sparkles className="w-3 h-3 text-[#005aab] shrink-0" />
                          <span className="text-[11px] font-semibold text-slate-700">
                            {selectedQuoteObj ? 'Gói trong báo giá' : 'Gợi ý gói hay dùng'}
                          </span>
                          {selectedQuoteObj && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedQuoteId('');
                                setPkgQuickFilter('');
                                setShowAllQuickPackages(false);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-1.5 py-0.5 cursor-pointer"
                            >
                              <span className="truncate max-w-[120px]">{selectedQuoteObj.name}</span>
                              <X className="w-2.5 h-2.5" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {showAllQuickPackages && totalQuickPackageCount > 4 && (
                            <div className="relative">
                              <Search className="w-3 h-3 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={pkgQuickFilter}
                                onChange={(e) => setPkgQuickFilter(e.target.value)}
                                placeholder="Tìm gói..."
                                className="w-32 h-6 pl-6 pr-5 rounded border border-slate-300 bg-white text-[11px]"
                              />
                              {pkgQuickFilter && (
                                <button
                                  type="button"
                                  onClick={() => setPkgQuickFilter('')}
                                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                          {quickPackageCards.length > 2 && (
                            <button
                              type="button"
                              onClick={() => setShowAllQuickPackages((v) => !v)}
                              className="h-6 px-2 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[10.5px] font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                            >
                              {showAllQuickPackages
                                ? 'Thu gọn'
                                : `+${quickPackageCards.length - 2} gói`}
                            </button>
                          )}
                        </div>
                      </div>

                      {visibleQuickPackageCards.length === 0 ? (
                        <div className="px-2 py-1.5 rounded bg-white border border-dashed border-slate-300 text-[11px] text-slate-500 text-center">
                          Không có gói cước khớp "{pkgQuickFilter.trim()}".
                        </div>
                      ) : (
                        <div
                          className={`grid gap-1.5 ${
                            showAllQuickPackages
                              ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
                              : 'grid-cols-1 sm:grid-cols-2'
                          }`}
                        >
                          {visibleQuickPackageCards.map((item) => {
                            const { pkg, quote, serviceLabel } = item;
                            const sameName =
                              packageName.trim() !== '' &&
                              packageName.trim().toLowerCase() === pkg.packageName.trim().toLowerCase();
                            const sameFee =
                              !pkg.feePreTax ||
                              !feePreTax ||
                              Number(feePreTax) === Number(pkg.feePreTax);
                            const isActive = sameName && sameFee;
                            return (
                              <button
                                key={item.key}
                                type="button"
                                onClick={() => applyQuotePackageSelection(quote, pkg)}
                                title={`${pkg.packageName} — Báo giá: ${quote.name}`}
                                className={`px-2 py-1.5 rounded-lg border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                                  isActive
                                    ? 'bg-blue-50/90 border-[#005aab] ring-1 ring-[#005aab]'
                                    : 'bg-white border-slate-200 hover:border-blue-300'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div
                                    className={`text-[11px] font-bold truncate ${
                                      isActive ? 'text-[#005aab]' : 'text-slate-900'
                                    }`}
                                  >
                                    {pkg.packageName}
                                  </div>
                                  <div className="text-[10px] text-slate-500 truncate tabular-nums">
                                    {[
                                      pkg.cycleMonths ? `${pkg.cycleMonths}T` : null,
                                      serviceLabel || null,
                                      pkg.equipmentFee && pkg.equipmentFee > 0 ? '+TB' : null,
                                    ]
                                      .filter(Boolean)
                                      .join(' · ')}
                                  </div>
                                </div>
                                <span
                                  className={`text-[11px] font-bold tabular-nums shrink-0 ${
                                    isActive ? 'text-[#005aab]' : 'text-slate-800'
                                  }`}
                                >
                                  {pkg.feePreTax ? formatVND(pkg.feePreTax) : 'Tùy chọn'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Row 1: Package + Qty + Cycle */}
                <div className="grid grid-cols-3 sm:grid-cols-12 gap-2">
                  <div className="col-span-3 sm:col-span-6">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Gói cước / Nội dung
                    </label>
                    <input
                      type="text"
                      value={packageName}
                      onChange={(e) => setPackageName(e.target.value)}
                      placeholder="VD: CA-3 năm, HDDT 500 số..."
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium"
                    />
                  </div>
                  <div className="col-span-1 sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      SL dịch vụ
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={serviceQty}
                      onChange={(e) => {
                        setServiceQty(e.target.value);
                        if (hasManualTaxInput) setServiceTaxOverride('');
                      }}
                      onBlur={() =>
                        setServiceQty(formatQtyVN(parseVnIntegerInput(serviceQty, 1, 1)))
                      }
                      placeholder="1"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums text-slate-800"
                    />
                  </div>
                  <div className="col-span-2 sm:col-span-4">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <label className="block text-[11px] font-semibold text-slate-700 truncate">
                        Chu kỳ (Tháng)
                      </label>
                      <div className="flex items-center gap-1 shrink-0">
                        {[6, 12, 24, 36].map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setCycleMonths(String(m))}
                            className={`h-6 sm:h-auto px-1.5 py-0.25 rounded border text-[10.5px] sm:text-[10px] font-semibold cursor-pointer transition ${
                              Number(cycleMonths) === m
                                ? 'bg-[#005aab] text-white border-[#005aab]'
                                : 'bg-slate-50 hover:bg-blue-50 text-slate-600 border-slate-200'
                            }`}
                          >
                            {m}T
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={120}
                      step={1}
                      value={cycleMonths}
                      onChange={(e) => setCycleMonths(e.target.value)}
                      placeholder="12"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums text-indigo-700"
                    />
                  </div>
                </div>

                {/* Row 2: Fee Pre-Tax + Tax % + Tax Amount + Equipment (all aligned horizontally!) */}
                <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 items-end">
                  <div className={equipmentExpanded ? 'col-span-2 sm:col-span-3' : 'col-span-2 sm:col-span-4'}>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                      Phí DV trước thuế (đ) <span className="text-red-500">*</span>
                    </label>
                    <input
                      ref={feePreTaxRef}
                      type="number"
                      inputMode="decimal"
                      required
                      min={0.0001}
                      step="any"
                      value={feePreTax}
                      onChange={(e) => {
                        setFeePreTax(e.target.value);
                        if (hasManualTaxInput) setServiceTaxOverride('');
                      }}
                      placeholder="VD: 1650000"
                      className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-bold tabular-nums text-[#005aab] focus:outline-none focus:border-[#005aab]"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-3">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <label className="block text-[11px] font-semibold text-slate-700">Thuế %</label>
                      <div className="flex items-center gap-0.5">
                        {[0, 5, 8, 10].map((rate) => (
                          <button
                            key={rate}
                            type="button"
                            onClick={() => {
                              manualTaxRateRef.current = true;
                              setTaxRatePct(String(rate));
                              setServiceTaxOverride('');
                            }}
                            className={`h-6 sm:h-auto px-1.5 sm:px-1 py-0.25 rounded text-[10px] sm:text-[9.5px] font-semibold border cursor-pointer transition ${
                              !hasManualTaxInput && liveTaxRatePct === rate
                                ? 'bg-[#005aab] text-white border-[#005aab]'
                                : 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {rate}%
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      max={100}
                      step="0.5"
                      value={taxRatePct}
                      onChange={(e) => {
                        manualTaxRateRef.current = true;
                        setTaxRatePct(e.target.value);
                        setServiceTaxOverride('');
                      }}
                      onBlur={() =>
                        setTaxRatePct(
                          String(resolveTaxRatePct(taxRatePct, getDefaultTaxRatePct(contractDate)))
                        )
                      }
                      placeholder={String(getDefaultTaxRatePct(contractDate))}
                      className="w-full h-10 sm:h-8 px-2 rounded-lg border border-slate-300 text-xs font-bold tabular-nums text-amber-700 focus:outline-none focus:border-[#005aab]"
                    />
                  </div>

                  <div className="col-span-1 sm:col-span-2">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <label className="block text-[11px] font-semibold text-slate-700 truncate">
                        Tiền thuế (đ)
                      </label>
                      {hasManualTaxInput && (
                        <button
                          type="button"
                          onClick={() => setServiceTaxOverride('')}
                          className="text-[10px] text-[#005aab] hover:underline cursor-pointer shrink-0"
                        >
                          Theo %
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={
                        hasManualTaxInput ? serviceTaxOverride : formatQtyVN(liveAutoServiceTax)
                      }
                      onFocus={(e) => {
                        if (!hasManualTaxInput) {
                          setServiceTaxOverride(formatQtyVN(liveAutoServiceTax));
                        }
                        e.currentTarget.select();
                      }}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setServiceTaxOverride(raw);
                        if (raw.trim() !== '' && liveSubtotalPreTax > 0) {
                          const amt = parseVnIntegerInput(raw, -1, 0);
                          if (amt >= 0) {
                            setTaxRatePct(
                              String(
                                computeTaxRatePctFromAmount(amt, liveSubtotalPreTax, liveTaxRatePct)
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
                        setServiceTaxOverride(parsed < 0 ? '' : formatQtyVN(parsed));
                      }}
                      placeholder="0"
                      className="w-full h-10 sm:h-8 px-2 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums text-slate-800 focus:outline-none focus:border-[#005aab]"
                    />
                  </div>

                  {!equipmentExpanded ? (
                    <div className="col-span-2 sm:col-span-3">
                      <button
                        type="button"
                        onClick={() => setShowEquipmentFields(true)}
                        className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-dashed border-slate-300 hover:border-[#005aab] bg-slate-50 hover:bg-blue-50/50 text-xs sm:text-[11.5px] font-semibold text-slate-700 hover:text-[#005aab] inline-flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Phí thiết bị / Token</span>
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="col-span-1 sm:col-span-3">
                        <div className="flex items-center justify-between mb-0.5">
                          <label className="block text-[11px] font-semibold text-slate-700">
                            Phí thiết bị (đ)
                          </label>
                          {!hasEquipmentValues && (
                            <button
                              type="button"
                              onClick={() => setShowEquipmentFields(false)}
                              className="text-[10px] text-slate-400 hover:text-slate-700 cursor-pointer"
                            >
                              Ẩn
                            </button>
                          )}
                        </div>
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          step="any"
                          value={equipmentFee}
                          onChange={(e) => setEquipmentFee(e.target.value)}
                          className="w-full h-10 sm:h-8 px-2 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums text-purple-700"
                        />
                      </div>
                      <div className="col-span-1 sm:col-span-1">
                        <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                          SL TB
                        </label>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          step={1}
                          value={equipmentQty}
                          onChange={(e) => setEquipmentQty(e.target.value)}
                          className="w-full h-10 sm:h-8 px-2 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums text-slate-800"
                        />
                      </div>
                    </>
                  )}
                </div>

                {/* Live Token Stock Auto-Deduct Notice for VNPT-CA */}
                {isVnptCaSelected && (() => {
                  const deltaNeed = numericEquipQty - prevAutoDeductedForThisRecord;
                  const afterStock = Math.max(0, tokenInStockTotal - Math.max(0, deltaNeed));
                  const shortage = deltaNeed > tokenInStockTotal ? deltaNeed - tokenInStockTotal : 0;
                  return (
                    <div
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium flex flex-wrap items-center justify-between gap-2 ${
                        shortage > 0
                          ? 'bg-amber-50 border-amber-200 text-amber-900'
                          : numericEquipQty > 0
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-blue-50/70 border-blue-200 text-blue-900'
                      }`}
                    >
                      <span>
                        <strong className="font-bold">Kho Token VNPT-CA:</strong> còn tồn{' '}
                        <strong className="tabular-nums">{tokenInStockTotal}</strong> thiết bị
                      </span>
                      <span className="font-semibold">
                        {deltaNeed > 0
                          ? shortage > 0
                            ? `Tự trừ ${tokenInStockTotal} TB khi lưu (thiếu ${shortage} TB)`
                            : `Tự trừ ${deltaNeed} TB khi lưu (còn ${afterStock})`
                          : deltaNeed < 0
                            ? `Tự hoàn ${Math.abs(deltaNeed)} TB về kho khi lưu`
                            : numericEquipQty > 0
                              ? `Đã trừ ${prevAutoDeductedForThisRecord} TB cho công việc này`
                              : 'Nhập SL TB > 0 để tự động trừ kho'}
                      </span>
                    </div>
                  );
                })()}

                {/* Single-Line Live Revenue Summary */}
                <div className="text-[11px] tabular-nums flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-slate-600">
                  {numericFeePreTax > 0 ? (
                    <>
                      <span>
                        Trước thuế{numericServiceQty > 1 ? ` (×${formatQtyVN(numericServiceQty)})` : ''}:{' '}
                        <strong className="text-slate-900">{formatVND(liveSubtotalPreTax)}</strong>
                      </span>
                      <span className="text-slate-300">·</span>
                      <span>
                        Sau thuế DV ({liveTaxRatePct}%):{' '}
                        <strong className="text-[#005aab]">{formatVND(liveServiceAfterTax)}</strong>
                      </span>
                      {numericEquipFee > 0 && (
                        <>
                          <span className="text-slate-300">·</span>
                          <span className="text-purple-700">
                            Thiết bị sau VAT: <strong>{formatVND(liveEquipAfterTax)}</strong>
                          </span>
                        </>
                      )}
                    </>
                  ) : (
                    <span className="text-slate-400">Nhập Phí DV trước thuế để tự tính VAT và tổng thanh toán</span>
                  )}
                </div>
              </div>

              {/* ZONE 3: HÓA ĐƠN, THANH TOÁN & LƯƠNG */}
              <div className="space-y-2">
                <div className="flex items-center justify-between border-b border-slate-200 pb-1">
                  <h4 className="text-[11.5px] font-bold text-slate-800 flex items-center gap-1.5">
                    <span className="w-4 h-4 rounded bg-[#005aab] text-white text-[10px] font-bold inline-flex items-center justify-center">
                      3
                    </span>
                    <span>Hóa đơn, Thanh toán &amp; Lương</span>
                  </h4>
                  <span className="text-[11px] text-slate-400 hidden sm:inline">
                    Để trống nếu chưa xuất HĐ / chưa thanh toán
                  </span>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-50/80 border border-slate-200 space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    <div className="col-span-1">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <label className="block text-[11px] font-semibold text-slate-700 truncate">
                          Ngày xuất HĐ
                        </label>
                        <div className="flex items-center gap-1.5 text-[11px] sm:text-[10.5px] shrink-0">
                          <button
                            type="button"
                            onClick={fillTodayInvoiceDate}
                            className="font-semibold text-[#005aab] hover:underline cursor-pointer"
                          >
                            Hôm nay
                          </button>
                          {invoiceDateText && (
                            <button
                              type="button"
                              onClick={() => {
                                setInvoiceDateISO('');
                                setInvoiceDateText('');
                                setInvoiceNo('');
                              }}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="relative flex items-center">
                        <input
                          ref={invoiceDateRef}
                          type="text"
                          inputMode="numeric"
                          maxLength={10}
                          value={invoiceDateText}
                          onChange={(e) => setInvoiceDateText(e.target.value)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            fillTodayInvoiceDate();
                          }}
                          title="Nháy đúp chuột để điền ngày xuất hóa đơn hôm nay, hoặc nhập dd/mm/yyyy"
                          onBlur={() => validateInvoiceDate(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              validateInvoiceDate(true);
                            }
                          }}
                          placeholder="dd/mm/yyyy"
                          className="w-full h-10 sm:h-8 pl-2.5 pr-7 rounded-lg border border-slate-300 text-xs font-medium tabular-nums bg-white"
                        />
                        <label
                          className="absolute right-2 text-slate-400 hover:text-blue-600 cursor-pointer"
                          title="Chọn trên lịch"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <input
                            type="date"
                            tabIndex={-1}
                            value={invoiceDateISO}
                            onChange={(e) => {
                              const iso = e.target.value;
                              setInvoiceDateISO(iso);
                              setInvoiceDateText(iso ? formatDateVN(iso) : '');
                              if (!iso) setInvoiceNo('');
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="col-span-1">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Số hóa đơn
                      </label>
                      <input
                        type="text"
                        value={invoiceNo}
                        disabled={!hasValidInvoice}
                        onChange={(e) => setInvoiceNo(e.target.value)}
                        placeholder={hasValidInvoice ? 'VD: 0001245' : 'Cần ngày XHĐ'}
                        className={`w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-medium tabular-nums ${
                          hasValidInvoice ? 'bg-white' : 'bg-slate-100 text-slate-400'
                        }`}
                      />
                    </div>

                    <div className="col-span-2 sm:col-span-1">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          Ngày thanh toán
                        </label>
                        <div className="flex items-center gap-1.5 text-[11px] sm:text-[10.5px]">
                          <button
                            type="button"
                            onClick={fillTodayPaymentDate}
                            className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Hôm nay
                          </button>
                          {paymentDateText && (
                            <button
                              type="button"
                              onClick={() => {
                                setPaymentDateISO('');
                                setPaymentDateText('');
                              }}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              Xóa
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="relative flex items-center">
                        <input
                          ref={paymentDateRef}
                          type="text"
                          inputMode="numeric"
                          maxLength={10}
                          value={paymentDateText}
                          onChange={(e) => setPaymentDateText(e.target.value)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            fillTodayPaymentDate();
                          }}
                          title="Nháy đúp chuột để điền ngày thanh toán hôm nay, hoặc nhập dd/mm/yyyy"
                          onBlur={() => validatePaymentDate(true)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              validatePaymentDate(true);
                            }
                          }}
                          placeholder="dd/mm/yyyy"
                          className="w-full h-10 sm:h-8 pl-2.5 pr-7 rounded-lg border border-slate-300 text-xs font-medium tabular-nums bg-white"
                        />
                        <label
                          className="absolute right-2 text-slate-400 hover:text-blue-600 cursor-pointer"
                          title="Chọn trên lịch"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <input
                            type="date"
                            tabIndex={-1}
                            value={paymentDateISO}
                            onChange={(e) => {
                              const iso = e.target.value;
                              setPaymentDateISO(iso);
                              setPaymentDateText(iso ? formatDateVN(iso) : '');
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-12 gap-2">
                    <div className="col-span-1 sm:col-span-3">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <label className="block text-[11px] font-semibold text-slate-700 truncate">
                          % Lương ĐG
                        </label>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {[10, 15, 20].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setUnitSalaryPct(String(pct))}
                              className={`h-6 sm:h-auto px-1.5 sm:px-1 py-0.25 rounded border text-[10px] sm:text-[9.5px] font-semibold cursor-pointer ${
                                Number(unitSalaryPct) === pct
                                  ? 'bg-[#005aab] text-white border-[#005aab]'
                                  : 'bg-white hover:bg-blue-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step={0.5}
                          value={unitSalaryPct}
                          onChange={(e) => setUnitSalaryPct(e.target.value)}
                          className="w-18 sm:w-20 h-10 sm:h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                        />
                        <span
                          className={`text-[11px] tabular-nums truncate ${
                            hasValidInvoice ? 'text-indigo-700 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {hasValidInvoice ? formatVND(liveUnitSalary) : '0 ₫'}
                        </span>
                      </div>
                    </div>

                    <div className="col-span-1 sm:col-span-3">
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <label className="block text-[11px] font-semibold text-slate-700 truncate">
                          % Hoa hồng
                        </label>
                        <div className="flex items-center gap-0.5 shrink-0">
                          {[0, 5, 10].map((pct) => (
                            <button
                              key={pct}
                              type="button"
                              onClick={() => setCommissionPct(String(pct))}
                              className={`h-6 sm:h-auto px-1.5 sm:px-1 py-0.25 rounded border text-[10px] sm:text-[9.5px] font-semibold cursor-pointer ${
                                Number(commissionPct) === pct
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-white hover:bg-emerald-50 text-slate-600 border-slate-200'
                              }`}
                            >
                              {pct}%
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={100}
                          step={0.5}
                          value={commissionPct}
                          onChange={(e) => setCommissionPct(e.target.value)}
                          className="w-18 sm:w-20 h-10 sm:h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                        />
                        <span
                          className={`text-[11px] tabular-nums truncate ${
                            hasValidPayment ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                          }`}
                        >
                          {hasValidPayment ? formatVND(liveCommission) : '0 ₫'}
                        </span>
                      </div>
                    </div>

                    <div className="col-span-2 sm:col-span-6">
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Ghi chú hợp đồng
                      </label>
                      <input
                        type="text"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Ghi chú thêm về đầu mối, tiến độ hồ sơ..."
                        className="w-full h-10 sm:h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                      />
                    </div>
                  </div>
                </div>
              </div>

              {/* QUICK HANDOVER BAR: USB TOKEN / ACCOUNT VAULT (#46) + 1-TAP GPS PIN (#29) */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 overflow-hidden">
                <div className="px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setShowHandoverVault((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 hover:text-[#005aab] transition cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span>Serial USB Token &amp; Tài khoản bàn giao</span>
                    {(serviceSerial || serviceAccount || servicePassword || servicePortalUrl) && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        Đã nhập
                      </span>
                    )}
                    {showHandoverVault ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </button>

                  <div className="flex items-center gap-1.5">
                    {hasValidCoordinates(customerLat, customerLng) ? (
                      <>
                        <a
                          href={buildGoogleMapsNavUrl(customerLat, customerLng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-7 px-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-700 text-[11px] font-semibold inline-flex items-center gap-1 transition"
                          title={`Tọa độ đã lưu: ${formatCoordinates(customerLat, customerLng)}`}
                        >
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>Đã ghim GPS</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => setActiveModalTab('legal')}
                          className="h-7 px-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-semibold transition cursor-pointer"
                        >
                          Sửa vị trí
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={gpsLoading}
                        onClick={() => void handleCaptureCurrentGps()}
                        title="Lưu nhanh tọa độ GPS nơi đứng tại nhà/công ty khách hàng"
                        className="h-7 px-2.5 rounded-lg bg-white hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-slate-700 hover:text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                      >
                        {gpsLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin shrink-0" />
                        ) : (
                          <Crosshair className="w-3 h-3 shrink-0 text-[#005aab]" />
                        )}
                        <span>{gpsLoading ? 'Đang lấy GPS...' : 'Ghim GPS khách hàng'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {showHandoverVault && (
                  <div className="px-3 pb-3 pt-2 border-t border-slate-200/80 bg-white grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-0.5">
                        <label className="text-[11px] font-semibold text-slate-700">
                          Serial USB Token / Thiết bị
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setQrScanMode('serial');
                            setQrScanOpen(true);
                          }}
                          className="text-[10.5px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          title="Quét mã vạch / QR trên thân USB Token"
                        >
                          <QrCode className="w-3 h-3" />
                          <span>Quét mã</span>
                        </button>
                      </div>
                      <input
                        type="text"
                        value={serviceSerial}
                        onChange={(e) => {
                          setServiceSerial(e.target.value);
                          setSelectedInventoryTokenId('');
                        }}
                        placeholder="VD: VNPT-CA-54018293..."
                        className="w-full h-9 sm:h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                      />
                      {tokenInventory.some((t) => t.status === 'IN_STOCK' && Boolean((t.serial || '').trim())) && (
                        <select
                          value={selectedInventoryTokenId}
                          onChange={(e) => {
                            const tokId = e.target.value;
                            setSelectedInventoryTokenId(tokId);
                            const foundTok = tokenInventory.find((t) => t.id === tokId);
                            if (foundTok && foundTok.serial) {
                              setServiceSerial(foundTok.serial);
                              if (onIssueTokenFromInventory) {
                                void onIssueTokenFromInventory(foundTok.id, {
                                  customerName: customerName.trim(),
                                  taxId: taxId.trim(),
                                  contractId: editingRecord?.id,
                                });
                              }
                              showToast(
                                `Đã chọn ${
                                  foundTok.deviceType === 'USB_TOKEN'
                                    ? 'USB Token'
                                    : foundTok.deviceType === 'SIM_CA'
                                    ? 'SIM CA'
                                    : foundTok.deviceType === 'SMART_CA_CARD'
                                    ? 'Thẻ SmartCA'
                                    : 'Thiết bị'
                                } (${foundTok.serial}) từ kho ứng thị trường.`,
                                'success'
                              );
                            }
                          }}
                          className="mt-1 w-full h-7 px-2 rounded-md border border-emerald-200 bg-emerald-50/70 text-[11px] font-semibold text-emerald-900"
                        >
                          <option value="">
                            -- Chọn Serial từ kho ({tokenInventory.filter((t) => t.status === 'IN_STOCK' && Boolean((t.serial || '').trim())).length}) --
                          </option>
                          {tokenInventory
                            .filter((t) => t.status === 'IN_STOCK' && Boolean((t.serial || '').trim()))
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.deviceType === 'USB_TOKEN'
                                  ? 'USB Token'
                                  : t.deviceType === 'SIM_CA'
                                  ? 'SIM CA'
                                  : t.deviceType === 'SMART_CA_CARD'
                                  ? 'Thẻ SmartCA'
                                  : 'Thiết bị'}{' '}
                                · {t.serial}
                              </option>
                            ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Tài khoản / User dịch vụ
                      </label>
                      <input
                        type="text"
                        value={serviceAccount}
                        onChange={(e) => setServiceAccount(e.target.value)}
                        placeholder="VD: admin_1800123456"
                        className="w-full h-9 sm:h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Mật khẩu / Mã PIN ban đầu
                      </label>
                      <div className="relative">
                        <input
                          type={showServicePassword ? 'text' : 'password'}
                          value={servicePassword}
                          onChange={(e) => setServicePassword(e.target.value)}
                          placeholder="PIN Token / mật khẩu..."
                          autoComplete="off"
                          className="w-full h-9 sm:h-8 pl-2.5 pr-8 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowServicePassword((v) => !v)}
                          aria-label={showServicePassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {showServicePassword ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                        Link cổng dịch vụ (nếu có)
                      </label>
                      <input
                        type="text"
                        value={servicePortalUrl}
                        onChange={(e) => setServicePortalUrl(e.target.value)}
                        placeholder="VD: https://1800123456.vnpt-invoice.com.vn"
                        className="w-full h-9 sm:h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* ==================== TAB 2: LEGAL DETAILS FOR WORD EXPORT ==================== */}
            <div className={activeModalTab === 'legal' ? 'space-y-3' : 'hidden'}>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
                <div>
                  <h4 className="text-xs font-bold text-slate-900">
                    Hồ sơ Pháp lý Bên A &amp; Xuất Hợp Đồng Word chuẩn VNPT
                  </h4>
                  <p className="text-[11px] text-slate-500">
                    Tự động trộn vào file Word hợp đồng, biên bản bàn giao và lưu vào danh bạ khách hàng.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={aiEnterpriseLoading}
                    onClick={() => void handleGoogleEnterpriseLookup()}
                    title="Dùng Google Search AI tra cứu MST, địa chỉ trụ sở và đại diện pháp luật từ Tên công ty / MST đã nhập"
                    className="h-7 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#004687] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  >
                    {aiEnterpriseLoading ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Đang tra Google...</span>
                      </>
                    ) : (
                      <>
                        <Globe className="w-3.5 h-3.5 shrink-0" />
                        <span>Tra Google AI điền Bên A</span>
                      </>
                    )}
                  </button>
                  <span className="text-[11px] font-semibold text-[#005aab] tabular-nums">
                    Đã điền {legalFilledCount}/6 mục chính
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="sm:col-span-2">
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <label className="block text-[11px] font-semibold text-slate-700">
                      Số hợp đồng (tự gợi ý +1 theo dịch vụ)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        manualContractNumberRef.current = false;
                        const suggested = suggestNextContractNumber(
                          selectedServices,
                          contractDate,
                          allRecords,
                          generatedContracts
                        );
                        if (suggested) {
                          setContractNumber(suggested);
                          showToast(`Đã gợi ý số HĐ tiếp theo: ${suggested}`, 'info');
                        } else {
                          showToast(
                            'Hãy chọn dịch vụ đã có hợp đồng mẫu trước đó để hệ thống tự tăng +1.',
                            'info'
                          );
                        }
                      }}
                      className="text-[10.5px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Gợi ý số</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    value={contractNumber}
                    onChange={(e) => {
                      manualContractNumberRef.current = true;
                      setContractNumber(e.target.value);
                    }}
                    placeholder="VD: 270101-01K/VNPT-CTO-NNM/HD VNPT CA"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Có thể sửa trực tiếp — hệ thống tự lưu mẫu bạn sửa cho dịch vụ này ở các HĐ sau.
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Đối tượng KH (BM 01)
                  </label>
                  <select
                    value={customerCategory}
                    onChange={(e) =>
                      setCustomerCategory(
                        e.target.value as 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL'
                      )
                    }
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="INDIVIDUAL_IN_ORG">Cá nhân thuộc tổ chức - DN</option>
                    <option value="ORG">Tổ chức / Doanh nghiệp</option>
                    <option value="INDIVIDUAL">Cá nhân riêng lẻ</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Hình thức cung cấp
                  </label>
                  <select
                    value={registrationType}
                    onChange={(e) => setRegistrationType(e.target.value as 'NEW' | 'RENEW')}
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="NEW">Cấp mới</option>
                    <option value="RENEW">Gia hạn</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Địa chỉ trụ sở / Thường trú
                  </label>
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="Tự điền từ ảnh ĐKKD / CCCD hoặc nhập địa chỉ..."
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Số GCN ĐKDN / ĐKHKD / QĐ
                  </label>
                  <input
                    type="text"
                    value={businessLicenseNo}
                    onChange={(e) => setBusinessLicenseNo(e.target.value)}
                    placeholder="VD: 2200822628"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Theo giấy ủy quyền số
                  </label>
                  <input
                    type="text"
                    value={authorizationDoc}
                    onChange={(e) => setAuthorizationDoc(e.target.value)}
                    placeholder="Để trống nếu đại diện PL ký"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Người đại diện
                  </label>
                  <input
                    type="text"
                    value={representativeName}
                    onChange={(e) => setRepresentativeName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Chức vụ
                  </label>
                  <input
                    type="text"
                    value={representativeTitle}
                    onChange={(e) => setRepresentativeTitle(e.target.value)}
                    placeholder="VD: Giám đốc"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Số CCCD / Hộ chiếu ĐD
                  </label>
                  <input
                    type="text"
                    value={representativeIdCard}
                    onChange={(e) => setRepresentativeIdCard(e.target.value)}
                    placeholder="094090013236"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Ngày cấp CCCD
                  </label>
                  <DateTextWithPicker
                    value={representativeIdDate}
                    onChange={setRepresentativeIdDate}
                    ariaLabel="Ngày cấp CCCD"
                    inputClassName="h-8 py-1 text-xs rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Nơi cấp CCCD
                  </label>
                  <input
                    type="text"
                    list="record-id-issue-places"
                    value={representativeIdPlace}
                    onChange={(e) => setRepresentativeIdPlace(e.target.value)}
                    placeholder="VD: Cục CSQLHC về TTXH"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <datalist id="record-id-issue-places">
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
                          className={`px-2 py-0.5 rounded-md border text-[10px] font-medium transition cursor-pointer ${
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
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Số điện thoại KH
                  </label>
                  <input
                    type="text"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="091..."
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Email giao dịch / HĐĐT
                  </label>
                  <input
                    type="email"
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="ketoan@congty.vn"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Website (nếu có)
                  </label>
                  <input
                    type="text"
                    value={customerWebsite}
                    onChange={(e) => setCustomerWebsite(e.target.value)}
                    placeholder="congty.vn"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Số TK ngân hàng Bên A
                  </label>
                  <input
                    type="text"
                    value={customerBankAccount}
                    onChange={(e) => setCustomerBankAccount(e.target.value)}
                    placeholder="Số tài khoản..."
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-700 mb-0.5">
                    Tại Ngân hàng (Bên A)
                  </label>
                  <input
                    type="text"
                    value={customerBankName}
                    onChange={(e) => setCustomerBankName(e.target.value)}
                    placeholder="VD: Vietcombank - CN Cần Thơ"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>

              {/* CUSTOMER GPS COORDINATES BLOCK (#29) */}
              <div className="p-2.5 rounded-xl bg-sky-50/70 border border-sky-200/80 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#005aab]">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>Tọa độ GPS khách hàng (chỉ đường Google Maps)</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={gpsLoading}
                      onClick={() => void handleCaptureCurrentGps()}
                      className="h-7 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#004687] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                    >
                      {gpsLoading ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Crosshair className="w-3 h-3" />
                      )}
                      <span>{gpsLoading ? 'Đang định vị...' : 'Lấy GPS hiện tại'}</span>
                    </button>
                    {hasValidCoordinates(customerLat, customerLng) && (
                      <>
                        <a
                          href={buildGoogleMapsNavUrl(customerLat, customerLng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition"
                        >
                          <Navigation className="w-3 h-3" />
                          <span>Chỉ đường</span>
                        </a>
                        <button
                          type="button"
                          onClick={() => void handleCopyGpsForZalo()}
                          className="h-7 px-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Copy Zalo</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleClearGps}
                          title="Xóa tọa độ GPS"
                          className="h-7 w-7 rounded-lg bg-white hover:bg-rose-50 border border-slate-200 text-slate-500 hover:text-rose-600 inline-flex items-center justify-center transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                      Tọa độ (vĩ độ, kinh độ) hoặc dán link Google Maps
                    </label>
                    <input
                      type="text"
                      value={gpsCoordInput}
                      onChange={(e) => {
                        const val = e.target.value;
                        setGpsCoordInput(val);
                        const parsed = parseCoordinatesFromInput(val);
                        if (parsed) {
                          setCustomerLat(parsed.lat);
                          setCustomerLng(parsed.lng);
                        } else if (!val.trim()) {
                          setCustomerLat(undefined);
                          setCustomerLng(undefined);
                        }
                      }}
                      onBlur={() => {
                        if (gpsCoordInput.trim()) {
                          handleApplyGpsCoordInput(gpsCoordInput, false);
                        }
                      }}
                      placeholder="VD: 10.045162, 105.746854 hoặc link maps.google.com/..."
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-600 mb-0.5">
                      Ghi chú mốc đường / nhận diện địa điểm
                    </label>
                    <input
                      type="text"
                      value={customerLocationNote}
                      onChange={(e) => setCustomerLocationNote(e.target.value)}
                      placeholder="VD: Cổng màu xanh đối diện chợ, hẻm 12 đi vào 50m..."
                      className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>

                {hasValidCoordinates(customerLat, customerLng) && (
                  <div className="text-[11px] text-emerald-800 font-medium flex items-center gap-1.5">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="font-mono tabular-nums">
                      {formatCoordinates(customerLat, customerLng)}
                    </span>
                    <span className="text-slate-500">
                      · Tọa độ sẽ tự lưu cùng hợp đồng và đồng bộ vào danh bạ khách hàng.
                    </span>
                  </div>
                )}
              </div>

              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-[11px] font-bold text-[#005aab] mb-2">
                  Mục V. Đầu mối tiếp nhận bàn giao (để trống tự lấy theo Người đại diện)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={handoverContactName}
                    onChange={(e) => setHandoverContactName(e.target.value)}
                    placeholder="Họ tên người nhận bàn giao"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={handoverContactTitle}
                    onChange={(e) => setHandoverContactTitle(e.target.value)}
                    placeholder="Chức vụ đầu mối"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={handoverContactPhone}
                    onChange={(e) => setHandoverContactPhone(e.target.value)}
                    placeholder="SĐT đầu mối bàn giao"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs tabular-nums"
                  />
                  <input
                    type="email"
                    value={handoverContactEmail}
                    onChange={(e) => setHandoverContactEmail(e.target.value)}
                    placeholder="Email nhận bàn giao tài khoản"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  <input
                    type="text"
                    value={handoverContactIdCard}
                    onChange={(e) => setHandoverContactIdCard(e.target.value)}
                    placeholder="Số CCCD đầu mối bàn giao"
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono tabular-nums"
                  />
                  <DateTextWithPicker
                    value={handoverContactIdDate}
                    onChange={setHandoverContactIdDate}
                    ariaLabel="Ngày cấp CCCD đầu mối bàn giao"
                    placeholder="Ngày cấp CCCD đầu mối"
                    inputClassName="h-8 py-1 text-xs rounded-lg bg-white"
                  />
                </div>
              </div>
            </div>

            {/* ==================== TAB 3: ATTACHMENTS & OCR ==================== */}
            <div className={activeModalTab === 'attachments' ? '' : 'hidden'}>
              <AttachmentsEditor
                attachments={attachments}
                allRecords={allRecords}
                currentRecordId={editingRecord?.id}
                defaultCustomerName={customerName}
                defaultTaxId={taxId}
                onExtractedCustomer={(info) => {
                  applyFieldOcrResult(info, !customerName.trim() && !taxId.trim());
                  setAppliedFieldOcrInfo(info);
                }}
                onLinkCustomer={
                  onLinkCustomer
                    ? async (payload) => {
                        if (!customerName.trim() && payload.customerName) {
                          setCustomerName(payload.customerName);
                        }
                        if (!taxId.trim() && payload.taxId) {
                          setTaxId(payload.taxId);
                        }
                        await onLinkCustomer({
                          ...payload,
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
                          customerCategory,
                          handoverContactName: handoverContactName.trim() || undefined,
                          handoverContactTitle: handoverContactTitle.trim() || undefined,
                          handoverContactPhone: handoverContactPhone.trim() || undefined,
                          handoverContactEmail: handoverContactEmail.trim() || undefined,
                          handoverContactIdCard: handoverContactIdCard.trim() || undefined,
                          handoverContactIdDate: handoverContactIdDate.trim() || undefined,
                          ...(hasValidCoordinates(customerLat, customerLng)
                            ? { customerLat, customerLng }
                            : {}),
                          customerLocationNote: customerLocationNote.trim() || undefined,
                          attachments: payload.attachments,
                        });
                      }
                    : undefined
                }
                onChange={setAttachments}
                showToast={showToast}
              />
            </div>
          </div>

          {/* STICKY SUMMARY & ACTION BAR */}
          <div className="px-3.5 sm:px-5 py-2.5 pb-safe border-t border-slate-200 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 shrink-0">
            <div className="flex items-center justify-between sm:justify-start sm:flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums">
              <span className="text-slate-600">
                <span className="sm:hidden">Sau VAT: </span>
                <span className="hidden sm:inline">Tổng sau VAT: </span>
                <strong className="text-slate-900">{formatVND(liveTotalAfterTax)}</strong>
              </span>
              <span className="text-slate-300 hidden sm:inline">·</span>
              <span className="text-slate-600">
                <span className="sm:hidden">Nhận: </span>
                <span className="hidden sm:inline">Tạm tính nhận: </span>
                <strong className="text-emerald-700">{formatVND(liveNetIncome)}</strong>
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 sm:gap-1.5">
              <button
                type="button"
                onClick={onClose}
                className="hidden sm:inline-flex items-center justify-center h-9 px-3.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void submitRecord(true)}
                className="flex-1 sm:flex-initial h-11 sm:h-9 px-3 sm:px-3.5 rounded-xl sm:rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <FileSignature className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span className="sm:hidden">Lưu &amp; Word</span>
                <span className="hidden sm:inline">Lưu &amp; Xuất Word</span>
              </button>
              <button
                type="submit"
                className="flex-[1.35] sm:flex-initial h-11 sm:h-9 px-4 rounded-xl sm:rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-xs font-bold shadow-xs transition inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Save className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
                <span>Lưu Công Việc</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      <CameraCaptureModal
        open={fieldCameraModalOpen}
        title="Chụp ĐKKD / CCCD / Hóa đơn"
        hint="Chọn CCCD 2 mặt hoặc GPKD để hướng dẫn chụp từng mặt / từng tờ."
        maxShots={6}
        onClose={() => setFieldCameraModalOpen(false)}
        onCaptureMultiple={(files, sideHints) => {
          void processFieldOcrFiles(files, sideHints);
        }}
      />

      <QrMultiScanModal
        open={qrScanOpen}
        title={
          qrScanMode === 'serial'
            ? 'Quét mã Serial USB Token / Thiết bị'
            : 'Quét QR đa năng (CCCD · Hóa đơn · GPKD)'
        }
        subtitle={
          qrScanMode === 'serial'
            ? 'Đưa mã QR hoặc mã vạch trên thân USB Token / hộp thiết bị vào khung.'
            : 'Đưa mã QR trên CCCD gắn chip, Hóa đơn điện tử, GPKD hoặc USB Token vào khung (không tốn AI).'
        }
        onClose={() => setQrScanOpen(false)}
        onDecoded={handleQrDecoded}
      />
    </div>
  );
};
