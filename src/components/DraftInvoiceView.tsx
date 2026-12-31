import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileCode,
  FileSpreadsheet,
  FileText,
  FileUp,
  FolderOpen,
  History,
  Loader2,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Wand2,
} from 'lucide-react';
import {
  ContractRecord,
  SavedCustomerEntry,
  ToastType,
  UserProfile,
} from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  formatVND,
  normalizeUnitHeader,
  getDefaultTaxRatePct,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from '../utils/formatters';
import {
  isEnterpriseTaxIdFormat,
  lookupEnterpriseByTaxId,
  normalizeEnterpriseTaxInput,
} from '../utils/taxLookup';
import {
  ALL_KNOWN_MERGE_TAGS,
  CustomWordTemplateMeta,
  MAX_WORD_TEMPLATE_BYTES,
  STANDARD_FORM_COVERED_TAGS,
  WORD_MERGE_TAG_GROUPS,
  deleteWordTemplate,
  getWordTemplateBinary,
  getWordTemplateOriginalBinary,
  saveWordTemplate,
  setWordTemplateAsDefault,
} from '../utils/wordTemplateStore';
import {
  convertFilesToTemplateSource,
  isDocxTemplateFile,
  isZipDocxBinary,
} from '../utils/aiWorkspaceTools';
import {
  AiTemplateAutoTagModal,
  AutoTagTemplateSource,
} from './AiTemplateAutoTagModal';
import { DateTextWithPicker } from './DateTextWithPicker';
import { WordExportFormValues, WordLineItemOverride } from '../utils/docxExport';
import {
  buildGeneratedDocxFileName,
  saveGeneratedContract,
} from '../utils/generatedContractStore';
import { buildWordMergeData } from '../utils/wordMergeData';
import {
  PdfOverlayExtractedDoc,
  exportDocxFromPdfOverlay,
  exportPdfWithOverlayFields,
  extractPdfOverlayDocument,
  isPdfBinary,
} from '../utils/pdfOverlayTemplate';
import { PdfOverlayCanvas } from './PdfOverlayCanvas';
import { SHB_BANK_QR_CONFIG } from '../utils/vietqr';
import { IllustratedEmblem } from './VisualEmblems';

interface DraftInvoiceViewProps {
  targetUsername: string;
  targetProfile: UserProfile;
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  services: string[];
  templates: CustomWordTemplateMeta[];
  loading: boolean;
  onRefreshTemplates: () => Promise<void> | void;
  onRefreshGeneratedContracts?: () => Promise<void> | void;
  onBackToRecords: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type DraftInvoiceTab = 'issue' | 'templates';
type SourceMode = 'record' | 'customer' | 'manual';
type PreviewMode = 'word' | 'sheet';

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

function formatNumberVN(n: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(n || 0));
}

function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function splitDateParts(iso: string): { day: string; month: string; year: string } {
  const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    const now = new Date();
    return {
      day: String(now.getDate()).padStart(2, '0'),
      month: String(now.getMonth() + 1).padStart(2, '0'),
      year: String(now.getFullYear()),
    };
  }
  return { day: m[3], month: m[2], year: m[1] };
}

function recordToLineItems(rec: ContractRecord): WordLineItemOverride[] {
  const m = computeRecordMetrics(rec, 'ALL');
  const servicesList = parseRecordServices(rec);
  const label =
    servicesList.length > 0 ? servicesList.join(', ') : 'Dịch vụ Viễn thông - CNTT VNPT';
  const items: WordLineItemOverride[] = [
    {
      name: rec.packageName ? `${label} - Gói ${rec.packageName}` : label,
      unit: Number(rec.cycleMonths) > 0 ? `Gói (${rec.cycleMonths} tháng)` : 'Gói',
      qty: m.serviceQty || 1,
      unitPricePreTax: Math.round(m.unitFeePreTax || 0),
      taxRatePct: m.taxRatePct,
    },
  ];
  if (m.equipFeePreTax > 0) {
    items.push({
      name: 'Thiết bị đầu cuối / USB Token',
      unit: 'Bộ',
      qty: m.equipQty || 1,
      unitPricePreTax: Math.round(m.equipFeePreTax / Math.max(1, m.equipQty || 1)),
      taxRatePct: 10,
    });
  }
  return items;
}

export const DraftInvoiceView: React.FC<DraftInvoiceViewProps> = ({
  targetUsername,
  targetProfile,
  records,
  savedCustomers,
  services,
  templates,
  loading,
  onRefreshTemplates,
  onRefreshGeneratedContracts,
  onBackToRecords,
  showToast,
}) => {
  const draftTemplates = useMemo(
    () => templates.filter((t) => t.docKind === 'DRAFT_INVOICE'),
    [templates]
  );

  const [activeTab, setActiveTab] = useState<DraftInvoiceTab>('issue');
  const [sourceMode, setSourceMode] = useState<SourceMode>(() =>
    records.length > 0 ? 'record' : savedCustomers.length > 0 ? 'customer' : 'manual'
  );
  const [sourceQuery, setSourceQuery] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState<string>(() => records[0]?.id || '');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string>(
    () => savedCustomers[0]?.id || ''
  );

  // Selected template ('__STARTER__' uses built-in non-destructive starter VAT draft invoice)
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(() => {
    const def =
      draftTemplates.find((t) => t.isDefault) || draftTemplates[0];
    return def ? def.id : '__STARTER__';
  });

  // Sync template selection if list changes
  useEffect(() => {
    if (
      selectedTemplateId !== '__STARTER__' &&
      !draftTemplates.some((t) => t.id === selectedTemplateId)
    ) {
      const def = draftTemplates.find((t) => t.isDefault) || draftTemplates[0];
      setSelectedTemplateId(def ? def.id : '__STARTER__');
    } else if (selectedTemplateId === '__STARTER__' && draftTemplates.length > 0) {
      const def = draftTemplates.find((t) => t.isDefault) || draftTemplates[0];
      if (def) setSelectedTemplateId(def.id);
    }
  }, [draftTemplates, selectedTemplateId]);

  const selectedTemplate = useMemo(
    () => draftTemplates.find((t) => t.id === selectedTemplateId) || null,
    [draftTemplates, selectedTemplateId]
  );

  // Draft invoice metadata
  const initRecord = records[0] || null;
  const initDate = todayISO();
  const [invoiceFormCode, setInvoiceFormCode] = useState('1');
  const [invoiceSerial, setInvoiceSerial] = useState(
    () => `1C${initDate.slice(2, 4) || '26'}TVN`
  );
  const [invoiceNumber, setInvoiceNumber] = useState('0000000 (BẢN NHÁP)');
  const [invoiceDateISO, setInvoiceDateISO] = useState(initDate);
  const [paymentMethod, setPaymentMethod] = useState('TM/CK');
  const [currencyCode, setCurrencyCode] = useState('VND');
  const [exchangeRate, setExchangeRate] = useState('1');
  const [vatRatePct, setVatRatePct] = useState<number>(() => getDefaultTaxRatePct(initDate));
  const [lookupCode, setLookupCode] = useState(
    () => initRecord?.paymentCode || initRecord?.subscriberCode || 'BAN_NHAP'
  );
  const [draftWatermarkLabel, setDraftWatermarkLabel] = useState(
    'BẢN NHÁP ĐỐI CHIẾU - CHƯA CÓ GIÁ TRỊ PHÁP LÝ'
  );

  // Seller info (VNPT)
  const [sellerOpen, setSellerOpen] = useState(false);
  const [sellerName, setSellerName] = useState(() =>
    normalizeUnitHeader(targetProfile.unitHeader)
  );
  const [sellerTaxId, setSellerTaxId] = useState('0106869738-001');
  const [sellerAddress, setSellerAddress] = useState(
    () => targetProfile.workplace || 'Số 02 Nguyễn Trãi, TP. Cần Thơ'
  );
  const [sellerPhone, setSellerPhone] = useState(() => targetProfile.phoneNumber || '');
  const [sellerBank, setSellerBank] = useState(
    () => `${SHB_BANK_QR_CONFIG.accountNo} - ${SHB_BANK_QR_CONFIG.bankName}`
  );

  // Buyer info
  const [buyerUnitName, setBuyerUnitName] = useState(() => initRecord?.customerName || '');
  const [buyerPersonName, setBuyerPersonName] = useState(
    () => initRecord?.representativeName || initRecord?.handoverContactName || ''
  );
  const [buyerTaxId, setBuyerTaxId] = useState(() => initRecord?.taxId || '');
  const [buyerAddress, setBuyerAddress] = useState(() => initRecord?.customerAddress || '');
  const [buyerEmail, setBuyerEmail] = useState(() => initRecord?.customerEmail || '');
  const [buyerPhone, setBuyerPhone] = useState(() => initRecord?.customerPhone || '');
  const [buyerBankAccount, setBuyerBankAccount] = useState(
    () => initRecord?.customerBankAccount || ''
  );
  const [buyerBankName, setBuyerBankName] = useState(
    () => initRecord?.customerBankName || ''
  );
  const [lookingUpTax, setLookingUpTax] = useState(false);

  // Line items
  const [lineItems, setLineItems] = useState<WordLineItemOverride[]>(() =>
    initRecord
      ? recordToLineItems(initRecord)
      : [
          {
            name: 'Dịch vụ Hóa đơn điện tử VNPT Invoice',
            unit: 'Gói',
            qty: 1,
            unitPricePreTax: 1_500_000,
            taxRatePct: getDefaultTaxRatePct(initDate),
          },
        ]
  );

  // Custom extra merge tags discovered in uploaded template
  const [customVars, setCustomVars] = useState<Record<string, string>>({});

  // Preview & Export state
  const [previewMode, setPreviewMode] = useState<PreviewMode>('word');
  const [wordPreviewLoading, setWordPreviewLoading] = useState(false);
  const [wordPreviewError, setWordPreviewError] = useState('');
  const [wordPreviewPageCount, setWordPreviewPageCount] = useState(1);
  const [wordPreviewAutoZoom, setWordPreviewAutoZoom] = useState(0.86);
  const [exportingWord, setExportingWord] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [activePdfDoc, setActivePdfDoc] = useState<{
    templateId: string;
    rawBinary: ArrayBuffer;
    extracted: PdfOverlayExtractedDoc;
  } | null>(null);
  const wordPreviewHostRef = useRef<HTMLDivElement | null>(null);
  const wordPreviewScrollRef = useRef<HTMLDivElement | null>(null);
  const sheetPrintRef = useRef<HTMLDivElement | null>(null);

  // Template Library & AI Builder state
  const [uploadServiceName, setUploadServiceName] = useState<string>('ALL');
  const [uploadTemplateName, setUploadTemplateName] = useState('');
  const [setAsDefaultOnUpload, setSetAsDefaultOnUpload] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [downloadingStarter, setDownloadingStarter] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);
  const [tagFilter, setTagFilter] = useState('');
  const [copiedTag, setCopiedTag] = useState<string | null>(null);
  const [autoTagSource, setAutoTagSource] = useState<AutoTagTemplateSource | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadModeRef = useRef<'DIRECT' | 'AI_EDIT'>('AI_EDIT');

  const serviceOptions = useMemo(() => {
    const merged = new Set<string>();
    services.forEach((s) => {
      const clean = s.trim();
      if (clean) merged.add(clean);
    });
    draftTemplates.forEach((t) => {
      if (t.serviceName && t.serviceName !== 'ALL') {
        merged.add(t.serviceName.trim());
      }
    });
    return Array.from(merged);
  }, [services, draftTemplates]);

  const populateFromRecord = useCallback((rec: ContractRecord) => {
    const items = recordToLineItems(rec);
    const m = computeRecordMetrics(rec, 'ALL');
    setBuyerUnitName(rec.customerName || '');
    setBuyerPersonName(rec.representativeName || rec.handoverContactName || '');
    setBuyerTaxId(rec.taxId || '');
    setBuyerAddress(rec.customerAddress || '');
    setBuyerEmail(rec.customerEmail || '');
    setBuyerPhone(rec.customerPhone || '');
    setBuyerBankAccount(rec.customerBankAccount || '');
    setBuyerBankName(rec.customerBankName || '');
    setLookupCode(rec.paymentCode || rec.subscriberCode || 'BAN_NHAP');
    setVatRatePct(m.taxRatePct);
    setLineItems(items);
  }, []);

  const populateFromCustomer = useCallback((cust: SavedCustomerEntry) => {
    setBuyerUnitName(cust.customerName || '');
    setBuyerPersonName(cust.representativeName || cust.handoverContactName || '');
    setBuyerTaxId(cust.taxId || '');
    setBuyerAddress(cust.customerAddress || '');
    setBuyerEmail(cust.customerEmail || '');
    setBuyerPhone(cust.customerPhone || '');
    setBuyerBankAccount(cust.customerBankAccount || '');
    setBuyerBankName(cust.customerBankName || '');
  }, []);

  const filteredRecords = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    if (!q) return records;
    return records.filter((r) =>
      [r.customerName, r.taxId, r.subscriberCode, r.paymentCode, r.packageName, r.service]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [records, sourceQuery]);

  const filteredCustomers = useMemo(() => {
    const q = sourceQuery.trim().toLowerCase();
    if (!q) return savedCustomers;
    return savedCustomers.filter((c) =>
      [c.customerName, c.taxId, c.customerAddress, c.representativeName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [savedCustomers, sourceQuery]);

  // Totals calculated cleanly from lineItems
  const invoiceTotals = useMemo(() => {
    let preTaxTotal = 0;
    let vatTotal = 0;
    const computedRows = lineItems.map((item) => {
      const qty = Math.max(0, Number(item.qty ?? 1));
      const unitPrice = Math.max(0, Math.round(Number(item.unitPricePreTax || 0)));
      const rowPreTax = Math.round(unitPrice * qty);
      const rowTaxPct =
        typeof item.taxRatePct === 'number' && Number.isFinite(item.taxRatePct)
          ? item.taxRatePct
          : vatRatePct;
      const rowVat = Math.round((rowPreTax * rowTaxPct) / 100);
      const rowAfterTax = rowPreTax + rowVat;
      preTaxTotal += rowPreTax;
      vatTotal += rowVat;
      return {
        ...item,
        qty,
        unitPrice,
        rowPreTax,
        rowTaxPct,
        rowVat,
        rowAfterTax,
      };
    });
    const afterTaxTotal = preTaxTotal + vatTotal;
    return {
      rows: computedRows,
      preTaxTotal,
      vatTotal,
      afterTaxTotal,
      amountInWords: numberToVietnameseCurrencyWords(afterTaxTotal),
    };
  }, [lineItems, vatRatePct]);

  // Extra template variables outside standard invoice/contract set
  const extraDetectedTags = useMemo(() => {
    if (!selectedTemplate?.detectedTags?.length) return [];
    const invoiceCovered = new Set([
      ...STANDARD_FORM_COVERED_TAGS,
      'ten_don_vi_ban',
      'mst_don_vi_ban',
      'dia_chi_don_vi_ban',
      'sdt_don_vi_ban',
      'stk_don_vi_ban',
      'ds_hang_hoa',
    ]);
    return selectedTemplate.detectedTags.filter((tag) => {
      const clean = tag.trim().replace(/^[#/]/, '');
      return clean && !invoiceCovered.has(clean);
    });
  }, [selectedTemplate]);

  // Build effective synthetic record & WordExportFormValues for merging
  const effectiveRecordAndForm = useMemo(() => {
    const matchedRec =
      sourceMode === 'record'
        ? records.find((r) => r.id === selectedRecordId) || records[0] || null
        : null;

    const syntheticRecord: ContractRecord = {
      ...(matchedRec || {
        id: `draft_inv_${Date.now()}`,
        contractDate: invoiceDateISO,
        docStatus: 'Bản nháp',
        paymentCode: lookupCode,
        subscriberCode: lookupCode,
        services: lineItems.map((i) => i.name).filter(Boolean),
        service: lineItems[0]?.name || 'Dịch vụ VNPT',
        taxId: buyerTaxId.trim(),
        customerName: buyerUnitName.trim() || 'Khách hàng',
        cycleMonths: 12,
        serviceQty: 1,
        packageName: lineItems[0]?.name || '',
        feePreTax: invoiceTotals.preTaxTotal,
        taxRatePct: vatRatePct,
        equipmentFee: 0,
        equipmentQty: 0,
        invoiceDate: invoiceDateISO,
        invoiceNo: invoiceNumber,
        paymentDate: '',
        unitSalaryPct: 0,
        commissionPct: 0,
        note: '',
      }),
      customerName: buyerUnitName.trim() || matchedRec?.customerName || 'Khách hàng',
      taxId: buyerTaxId.trim(),
      customerAddress: buyerAddress.trim(),
      representativeName: buyerPersonName.trim(),
      customerPhone: buyerPhone.trim(),
      customerEmail: buyerEmail.trim(),
      customerBankAccount: buyerBankAccount.trim(),
      customerBankName: buyerBankName.trim(),
      paymentCode: lookupCode.trim(),
      taxRatePct: vatRatePct,
      feePreTax: invoiceTotals.preTaxTotal,
      equipmentFee: 0,
      equipmentQty: 0,
      serviceTaxOverride: invoiceTotals.vatTotal,
      invoiceDate: invoiceDateISO,
      invoiceNo: invoiceNumber.trim(),
    };

    const customMergeVars: Record<string, string> = {
      ...customVars,
      mau_so_hoa_don: invoiceFormCode.trim() || '1',
      ky_hieu_hoa_don: invoiceSerial.trim() || '1C26TVN',
      so_hoa_don_nhap: invoiceNumber.trim() || '0000000 (BẢN NHÁP)',
      so_hoa_don: invoiceNumber.trim() || '0000000 (BẢN NHÁP)',
      ngay_hoa_don: formatDateVN(invoiceDateISO),
      hinh_thuc_thanh_toan: paymentMethod.trim() || 'TM/CK',
      don_vi_tien_te: currencyCode.trim() || 'VND',
      ty_gia: exchangeRate.trim() || '1',
      ten_don_vi_ban: sellerName.trim(),
      mst_don_vi_ban: sellerTaxId.trim(),
      dia_chi_don_vi_ban: sellerAddress.trim(),
      sdt_don_vi_ban: sellerPhone.trim(),
      stk_don_vi_ban: sellerBank.trim(),
      ten_nguoi_mua_hang: buyerPersonName.trim() || buyerUnitName.trim(),
      ten_don_vi_mua: buyerUnitName.trim(),
      mst_nguoi_mua: buyerTaxId.trim(),
      dia_chi_nguoi_mua: buyerAddress.trim(),
      stk_nguoi_mua: [buyerBankAccount.trim(), buyerBankName.trim()].filter(Boolean).join(' - '),
      email_nhan_hd: buyerEmail.trim(),
      thue_suat: `${vatRatePct}%`,
      thue_suat_gtgt: `${vatRatePct}%`,
      ma_tra_cuu: lookupCode.trim() || 'BAN_NHAP',
      trang_thai_hd_nhap: draftWatermarkLabel.trim(),
    };

    const formValues: WordExportFormValues = {
      templateKind: 'DRAFT_INVOICE',
      documentNumber: invoiceNumber.trim() || '0000000 (BẢN NHÁP)',
      documentDateISO: invoiceDateISO,
      locationName: '',
      customerName: buyerUnitName.trim() || 'Khách hàng',
      taxId: buyerTaxId.trim(),
      customerAddress: buyerAddress.trim(),
      representativeName: buyerPersonName.trim(),
      representativeTitle: '',
      customerPhone: buyerPhone.trim(),
      customerEmail: buyerEmail.trim(),
      customerBankAccount: buyerBankAccount.trim(),
      customerBankName: buyerBankName.trim(),
      handoverNote: '',
      customMergeVars,
      customLineItems: lineItems,
    };

    return { syntheticRecord, formValues, customMergeVars };
  }, [
    sourceMode,
    records,
    selectedRecordId,
    invoiceDateISO,
    lookupCode,
    lineItems,
    buyerTaxId,
    buyerUnitName,
    buyerAddress,
    buyerPersonName,
    buyerPhone,
    buyerEmail,
    buyerBankAccount,
    buyerBankName,
    vatRatePct,
    invoiceTotals.preTaxTotal,
    invoiceTotals.vatTotal,
    invoiceNumber,
    customVars,
    invoiceFormCode,
    invoiceSerial,
    paymentMethod,
    currencyCode,
    exchangeRate,
    sellerName,
    sellerTaxId,
    sellerAddress,
    sellerPhone,
    sellerBank,
    draftWatermarkLabel,
  ]);

  const isSelectedPdfOverlay = Boolean(
    selectedTemplate &&
      (selectedTemplate.templateFormat === 'PDF_OVERLAY' ||
        /\.pdf$/i.test(selectedTemplate.fileName || ''))
  );

  const reactiveMergeData = useMemo(() => {
    const { syntheticRecord, formValues, customMergeVars } = effectiveRecordAndForm;
    return buildWordMergeData(
      syntheticRecord,
      targetProfile,
      targetUsername,
      formValues,
      customMergeVars
    );
  }, [effectiveRecordAndForm, targetProfile, targetUsername]);

  const buildMergedDraftBlob = useCallback(async (): Promise<{
    blob: Blob;
    fileName: string;
    templateName: string;
  }> => {
    const { syntheticRecord, formValues, customMergeVars } = effectiveRecordAndForm;
    const { mergeCustomDocxTemplate, generateStarterPlaceholderDocx } = await import(
      '../utils/customDocxMerge'
    );

    if (selectedTemplate) {
      const stored = await getWordTemplateBinary(selectedTemplate.id, targetUsername);
      if (stored) {
        if (
          selectedTemplate.templateFormat === 'PDF_OVERLAY' ||
          isPdfBinary(stored.binary)
        ) {
          const extracted = await extractPdfOverlayDocument(stored.binary.slice(0));
          const mergeData = buildWordMergeData(
            syntheticRecord,
            targetProfile,
            targetUsername,
            formValues,
            customMergeVars
          );
          const { blob } = await exportDocxFromPdfOverlay(
            extracted.pages,
            selectedTemplate.pdfOverlayFields || [],
            mergeData
          );
          return {
            blob,
            fileName: buildGeneratedDocxFileName(
              formValues.documentDateISO || syntheticRecord.contractDate,
              formValues.customerName || syntheticRecord.customerName,
              'DRAFT_INVOICE'
            ),
            templateName: selectedTemplate.name,
          };
        }

        const res = await mergeCustomDocxTemplate(
          stored.binary.slice(0), // Always slice so stored buffer is never touched
          syntheticRecord,
          targetProfile,
          targetUsername,
          formValues,
          selectedTemplate.name,
          customMergeVars
        );
        return { ...res, templateName: selectedTemplate.name };
      }
    }

    const starter = await generateStarterPlaceholderDocx('VNPT', 'DRAFT_INVOICE');
    const starterBuf = await starter.blob.arrayBuffer();
    const res = await mergeCustomDocxTemplate(
      starterBuf,
      syntheticRecord,
      targetProfile,
      targetUsername,
      formValues,
      'Phôi Hóa đơn GTGT chuẩn VNPT',
      customMergeVars
    );
    return { ...res, templateName: 'Phôi Hóa đơn GTGT chuẩn VNPT' };
  }, [effectiveRecordAndForm, selectedTemplate, targetUsername, targetProfile]);

  // Debounced live Word preview
  const previewSignature = useMemo(
    () =>
      JSON.stringify({
        activeTab,
        previewMode,
        selectedTemplateId,
        invoiceFormCode,
        invoiceSerial,
        invoiceNumber,
        invoiceDateISO,
        paymentMethod,
        currencyCode,
        exchangeRate,
        vatRatePct,
        lookupCode,
        draftWatermarkLabel,
        sellerName,
        sellerTaxId,
        sellerAddress,
        sellerPhone,
        sellerBank,
        buyerUnitName,
        buyerPersonName,
        buyerTaxId,
        buyerAddress,
        buyerEmail,
        buyerBankAccount,
        buyerBankName,
        lineItems,
        customVars,
      }),
    [
      activeTab,
      previewMode,
      selectedTemplateId,
      invoiceFormCode,
      invoiceSerial,
      invoiceNumber,
      invoiceDateISO,
      paymentMethod,
      currencyCode,
      exchangeRate,
      vatRatePct,
      lookupCode,
      draftWatermarkLabel,
      sellerName,
      sellerTaxId,
      sellerAddress,
      sellerPhone,
      sellerBank,
      buyerUnitName,
      buyerPersonName,
      buyerTaxId,
      buyerAddress,
      buyerEmail,
      buyerBankAccount,
      buyerBankName,
      lineItems,
      customVars,
    ]
  );

  useEffect(() => {
    if (activeTab !== 'issue' || previewMode !== 'word') return;
    let cancelled = false;

    if (isSelectedPdfOverlay && selectedTemplate) {
      if (activePdfDoc?.templateId === selectedTemplate.id) {
        setWordPreviewError('');
        setWordPreviewLoading(false);
        setWordPreviewPageCount(activePdfDoc.extracted.pageCount || 1);
        return;
      }

      const loadPdfPreview = async () => {
        setWordPreviewLoading(true);
        setWordPreviewError('');
        try {
          const stored = await getWordTemplateBinary(selectedTemplate.id, targetUsername);
          if (!stored) throw new Error('Không tìm thấy dữ liệu file PDF mẫu.');
          if (cancelled) return;
          const rawCopy = stored.binary.slice(0);
          const extracted = await extractPdfOverlayDocument(rawCopy);
          if (cancelled) return;
          setActivePdfDoc({
            templateId: selectedTemplate.id,
            rawBinary: rawCopy,
            extracted,
          });
          setWordPreviewPageCount(extracted.pageCount || 1);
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
      setWordPreviewLoading(true);
      setWordPreviewError('');
      try {
        const { blob } = await buildMergedDraftBlob();
        if (cancelled) return;
        const buf = await blob.arrayBuffer();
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
          setWordPreviewPageCount(
            wordPreviewHostRef.current.querySelectorAll('section.docx').length || 1
          );
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setWordPreviewError(
            err instanceof Error ? err.message : 'Không thể dựng bản xem trước Word hóa đơn nháp.'
          );
        }
      } finally {
        if (!cancelled) setWordPreviewLoading(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    previewSignature,
    activeTab,
    previewMode,
    buildMergedDraftBlob,
    isSelectedPdfOverlay,
    selectedTemplate,
    activePdfDoc,
    targetUsername,
  ]);

  useEffect(() => {
    const scrollEl = wordPreviewScrollRef.current;
    if (!scrollEl || previewMode !== 'word' || activeTab !== 'issue') return;

    const recalc = () => {
      let pageWidth = 794;
      if (isSelectedPdfOverlay && activePdfDoc?.extracted.pages[0]) {
        pageWidth = Math.round((activePdfDoc.extracted.pages[0].widthPt || 595) * 1.3333);
      } else if (wordPreviewHostRef.current) {
        const firstPage = wordPreviewHostRef.current.querySelector('section.docx') as HTMLElement | null;
        pageWidth = firstPage?.offsetWidth || 794;
      }
      const availWidth = scrollEl.clientWidth - 24;
      if (availWidth > 120 && pageWidth > 0) {
        const nextScale = Math.min(1, Math.max(0.35, Number((availWidth / pageWidth).toFixed(3))));
        setWordPreviewAutoZoom(nextScale);
      }
    };

    recalc();
    const ro = new ResizeObserver(() => recalc());
    ro.observe(scrollEl);
    return () => ro.disconnect();
  }, [previewMode, activeTab, wordPreviewPageCount, wordPreviewLoading, isSelectedPdfOverlay, activePdfDoc]);

  const handleTaxLookup = async () => {
    const normalized = normalizeEnterpriseTaxInput(buyerTaxId);
    if (!isEnterpriseTaxIdFormat(normalized)) {
      showToast('Vui lòng nhập MST doanh nghiệp hợp lệ (10 hoặc 10-3 chữ số).', 'warning');
      return;
    }
    setLookingUpTax(true);
    try {
      const res = await lookupEnterpriseByTaxId(normalized);
      setBuyerTaxId(res.taxId || normalized);
      setBuyerUnitName(res.customerName);
      if (res.address) setBuyerAddress(res.address);
      if (res.representativeName && !buyerPersonName) {
        setBuyerPersonName(res.representativeName);
      }
      showToast(`Đã điền thông tin từ Thuế: ${res.customerName}`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không tra cứu được thông tin MST.',
        'error'
      );
    } finally {
      setLookingUpTax(false);
    }
  };

  const handleExportDraftWord = async () => {
    if (exportingWord) return;
    setExportingWord(true);
    try {
      const { blob, fileName, templateName } = await buildMergedDraftBlob();
      triggerBlobDownload(blob, fileName);

      // Archive output copy non-destructively in Generated Contracts library
      try {
        const buf = await blob.arrayBuffer();
        const { syntheticRecord } = effectiveRecordAndForm;
        await saveGeneratedContract({
          ownerUsername: targetUsername,
          recordId:
            sourceMode === 'record' && selectedRecordId
              ? selectedRecordId
              : `draft_invoice_${Date.now()}`,
          displayName: `${invoiceDateISO.replace(/-/g, '').slice(2)}- ${buyerUnitName.trim() || 'Hoa don nhap'}`,
          fileName,
          docKind: 'DRAFT_INVOICE',
          contractDateISO: invoiceDateISO,
          contractNumber: invoiceNumber.trim() || '0000000 (NHÁP)',
          customerName: buyerUnitName.trim() || 'Khách hàng',
          taxId: buyerTaxId.trim(),
          serviceName: lineItems.map((i) => i.name).filter(Boolean).join(', ') || 'Hóa đơn nháp',
          packageName: syntheticRecord.packageName || 'Hóa đơn GTGT nháp',
          feeAfterTax: invoiceTotals.afterTaxTotal,
          templateName,
          sizeBytes: buf.byteLength,
          isPreSignDraft: sourceMode !== 'record',
          binary: buf,
        });
        await onRefreshGeneratedContracts?.();
      } catch {
        // Non-blocking archival
      }

      showToast(
        `Đã xuất hóa đơn nháp "${fileName}" (bản mẫu gốc được giữ nguyên 100%).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất file Word hóa đơn nháp.',
        'error'
      );
    } finally {
      setExportingWord(false);
    }
  };

  const handleExportDraftPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    let stagingHost: HTMLDivElement | null = null;
    try {
      const safeCust = (buyerUnitName.trim() || 'Khach_hang')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .slice(0, 40);
      const pdfName = `${invoiceDateISO.replace(/-/g, '').slice(2)}-${safeCust || 'Hoa_don_nhap'}-Hoa_don_nhap.pdf`;

      if (previewMode === 'word' && selectedTemplate && isSelectedPdfOverlay) {
        let rawBin =
          activePdfDoc?.templateId === selectedTemplate.id ? activePdfDoc.rawBinary : null;
        if (!rawBin) {
          const stored = await getWordTemplateBinary(selectedTemplate.id, targetUsername);
          rawBin = stored?.binary || null;
        }
        if (!rawBin) {
          throw new Error('Không tìm thấy dữ liệu file PDF mẫu để xuất.');
        }
        const { blob } = await exportPdfWithOverlayFields(
          rawBin.slice(0),
          selectedTemplate.pdfOverlayFields || [],
          reactiveMergeData
        );
        triggerBlobDownload(blob, pdfName);
        showToast(
          `Đã xuất PDF vector giữ nguyên 100% khung viền & font gốc: ${pdfName}`,
          'success'
        );
        return;
      }

      // Always capture clean A4 rendered target (Word preview pages when active, else structured A4 sheet)
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
        import('html2canvas-pro'),
        import('jspdf'),
      ]);
      const wordPages =
        previewMode === 'word' && wordPreviewHostRef.current
          ? Array.from(wordPreviewHostRef.current.querySelectorAll('section.docx'))
          : [];

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageW = pdf.internal.pageSize.getWidth();
      const pageH = pdf.internal.pageSize.getHeight();

      if (wordPages.length > 0 && selectedTemplate) {
        // Export each rendered Word invoice page cleanly onto A4
        for (let i = 0; i < wordPages.length; i++) {
          const pageEl = wordPages[i] as HTMLElement;
          const canvas = await html2canvas(pageEl, {
            scale: 2,
            backgroundColor: '#ffffff',
            useCORS: true,
            logging: false,
            onclone: (clonedDoc) => {
              clonedDoc.documentElement.classList.remove('dark-theme');
              clonedDoc.body.classList.remove('dark-theme');
            },
          });
          const imgData = canvas.toDataURL('image/png');
          const ratio = Math.min(pageW / canvas.width, pageH / canvas.height);
          const drawW = canvas.width * ratio;
          const drawH = canvas.height * ratio;
          const offsetX = Math.max(0, (pageW - drawW) / 2);
          if (i > 0) pdf.addPage('a4', 'portrait');
          pdf.addImage(imgData, 'PNG', offsetX, 0, drawW, drawH);
        }
      } else {
        const sheetEl = sheetPrintRef.current;
        if (!sheetEl) throw new Error('Không tìm thấy khung hóa đơn nháp để xuất PDF.');

        const STAGE_W = 860;
        stagingHost = document.createElement('div');
        stagingHost.setAttribute('aria-hidden', 'true');
        stagingHost.style.position = 'fixed';
        stagingHost.style.left = '-100000px';
        stagingHost.style.top = '0';
        stagingHost.style.width = `${STAGE_W}px`;
        stagingHost.style.background = '#ffffff';
        stagingHost.style.overflow = 'visible';

        const cloned = sheetEl.cloneNode(true) as HTMLElement;
        cloned.style.width = `${STAGE_W}px`;
        cloned.style.maxWidth = 'none';
        cloned.style.border = 'none';
        cloned.style.boxShadow = 'none';
        cloned.style.padding = '24px 30px';
        cloned.style.background = '#ffffff';
        cloned.style.color = '#0f172a';
        stagingHost.appendChild(cloned);
        document.body.appendChild(stagingHost);

        const totalHeight = Math.max(Math.ceil(cloned.scrollHeight), 400);
        const canvas = await html2canvas(cloned, {
          scale: 2,
          width: STAGE_W,
          height: totalHeight,
          windowWidth: 1200,
          windowHeight: totalHeight + 100,
          scrollX: 0,
          scrollY: 0,
          backgroundColor: '#ffffff',
          useCORS: true,
          logging: false,
          onclone: (clonedDoc) => {
            clonedDoc.documentElement.classList.remove('dark-theme');
            clonedDoc.body.classList.remove('dark-theme');
          },
        });

        const marginX = 8;
        const marginY = 8;
        const contentW = pageW - marginX * 2;
        const contentH = pageH - marginY * 2;
        const pxPerMm = canvas.width / contentW;
        const maxSlicePx = Math.floor(contentH * pxPerMm);

        let offsetY = 0;
        let pageIndex = 0;
        while (offsetY < canvas.height) {
          const sliceH = Math.min(maxSlicePx, canvas.height - offsetY);
          const sliceCanvas = document.createElement('canvas');
          sliceCanvas.width = canvas.width;
          sliceCanvas.height = sliceH;
          const ctx = sliceCanvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
            ctx.drawImage(canvas, 0, offsetY, canvas.width, sliceH, 0, 0, canvas.width, sliceH);
          }
          const imgData = sliceCanvas.toDataURL('image/png');
          const sliceMm = sliceH / pxPerMm;
          if (pageIndex > 0) pdf.addPage('a4', 'portrait');
          pdf.addImage(imgData, 'PNG', marginX, marginY, contentW, sliceMm);
          offsetY += sliceH;
          pageIndex += 1;
        }
      }

      pdf.save(pdfName);
      showToast(`Đã xuất PDF hóa đơn nháp: ${pdfName}`, 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất PDF hóa đơn nháp.',
        'error'
      );
    } finally {
      if (stagingHost && stagingHost.parentNode) {
        stagingHost.parentNode.removeChild(stagingHost);
      }
      setExportingPdf(false);
    }
  };

  // Upload invoice sample handlers (mirrors ContractTemplatesView + preserves original 100%)
  const handleUploadInvoiceSample = async (e: React.ChangeEvent<HTMLInputElement>) => {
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
            `Hóa đơn nháp${
              uploadServiceName !== 'ALL' ? ` - ${uploadServiceName}` : ' GTGT'
            } (${primary.name.replace(/\.docx$/i, '')})`;

          if (uploadMode === 'DIRECT') {
            const saved = await saveWordTemplate({
              ownerUsername: targetUsername,
              name: cleanName,
              serviceName: uploadServiceName,
              docKind: 'DRAFT_INVOICE',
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
            await onRefreshTemplates();
            setSelectedTemplateId(saved.id);
            showToast(
              `Đã lưu nguyên bản mẫu hóa đơn "${saved.name}" (${detectedTags.length} biến sẵn). Bản gốc được bảo toàn 100%!`,
              'success'
            );
            return;
          }

          setUploadTemplateName('');
          showToast(
            `Đang mở hóa đơn mẫu "${primary.name}" để gắn biến — bản gốc được giữ nguyên 100%.`,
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
            docKind: 'DRAFT_INVOICE',
            isDefault: setAsDefaultOnUpload,
            binary: arrayBuffer,
          });
          return;
        }
      }

      // Non-DOCX sample (.pdf, .xlsx, .doc, image scan, html...)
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
        docKindHint: 'DRAFT_INVOICE',
        serviceHint: uploadServiceName === 'ALL' ? 'AUTO' : uploadServiceName,
        availableServices: serviceOptions,
        tagCatalog,
        uploadMode,
      });

      const resolvedName = uploadTemplateName.trim() || converted.name;
      const resolvedService =
        uploadServiceName !== 'ALL' ? uploadServiceName : converted.serviceName;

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
          docKind: 'DRAFT_INVOICE',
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
        await onRefreshTemplates();
        setSelectedTemplateId(saved.id);
        showToast(
          `Đã nhập mẫu hóa đơn "${saved.name}" (${detectedTags.length} biến${
            isPdfConverted
              ? ' · Giữ nguyên 100% PDF gốc'
              : converted.defaultFontFamily
              ? ` · Font ${converted.defaultFontFamily}`
              : ''
          }).`,
          'success'
        );
        return;
      }

      setUploadTemplateName('');
      showToast(
        isPdfConverted
          ? `Đã mở nguyên bản PDF "${converted.originalFileName}" (giữ 100% khung viền, logo & font gốc). Kiểm tra vị trí biến trước khi lưu.`
          : `Đã dựng bản Word từ hóa đơn "${converted.originalFileName}"${
              converted.defaultFontFamily ? ` (Font gốc: ${converted.defaultFontFamily})` : ''
            }. Kiểm tra và gắn biến trong Khung sửa trước khi lưu.`,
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
        docKind: 'DRAFT_INVOICE',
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
        err instanceof Error ? err.message : 'Không thể đọc hoặc chuyển đổi hóa đơn mẫu.';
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
        showToast('Không tìm thấy dữ liệu file mẫu hóa đơn này.', 'error');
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
        docKind: 'DRAFT_INVOICE',
        isDefault: Boolean(tpl.isDefault),
        binary: stored.binary,
        autoDetectMetadata: false,
        precomputedMappings: [],
        templateFormat: isPdfTpl ? 'PDF_OVERLAY' : 'DOCX',
        pdfOverlayFields: tpl.pdfOverlayFields,
      });
    } catch {
      showToast('Không thể mở mẫu hóa đơn để chỉnh sửa biến.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleConvertStarterAndTag = async () => {
    setBusyTemplateId('__STARTER__');
    try {
      const { generateStarterPlaceholderDocx } = await import('../utils/customDocxMerge');
      const starter = await generateStarterPlaceholderDocx('VNPT', 'DRAFT_INVOICE');
      const buf = await starter.blob.arrayBuffer();
      setAutoTagSource({
        name: 'Mẫu Hóa đơn GTGT VNPT (Tùy chỉnh)',
        fileName: starter.fileName,
        originalFileName: starter.fileName,
        serviceName: 'ALL',
        docKind: 'DRAFT_INVOICE',
        isDefault: true,
        binary: buf,
        autoDetectMetadata: false,
        precomputedMappings: [],
      });
    } catch {
      showToast('Không thể mở phôi Hóa đơn GTGT chuẩn.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleDownloadUntouchedOriginal = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      const res = await getWordTemplateOriginalBinary(tpl.id, targetUsername);
      if (!res) {
        showToast('Không tìm thấy file gốc đã lưu.', 'error');
        return;
      }
      const blob = new Blob([res.binary], {
        type:
          res.mimeType ||
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      triggerBlobDownload(blob, res.fileName || tpl.fileName || `${tpl.name}_ban_goc.docx`);
      showToast(`Đã tải đúng file mẫu gốc chưa chỉnh sửa: ${res.fileName}`, 'success');
    } catch {
      showToast('Không thể tải lại file mẫu gốc.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleDownloadStarterInvoiceDocx = async () => {
    if (downloadingStarter) return;
    setDownloadingStarter(true);
    try {
      const { generateStarterPlaceholderDocx } = await import('../utils/customDocxMerge');
      const { blob, fileName } = await generateStarterPlaceholderDocx('VNPT', 'DRAFT_INVOICE');
      triggerBlobDownload(blob, fileName);
      showToast(
        'Đã tải phôi Hóa đơn GTGT chuẩn VNPT có sẵn các biến {ten_don_vi_mua}, {mst_nguoi_mua}, {#ds_hang_hoa}...',
        'success'
      );
    } catch {
      showToast('Không thể tạo file phôi hóa đơn mẫu.', 'error');
    } finally {
      setDownloadingStarter(false);
    }
  };

  const handleSetDefault = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      await setWordTemplateAsDefault(tpl.id, targetUsername);
      await onRefreshTemplates();
      setSelectedTemplateId(tpl.id);
      showToast(`Đã đặt "${tpl.name}" làm mẫu hóa đơn nháp mặc định.`, 'success');
    } catch {
      showToast('Không thể cập nhật mẫu mặc định.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleConfirmDelete = async (tpl: CustomWordTemplateMeta) => {
    setBusyTemplateId(tpl.id);
    try {
      await deleteWordTemplate(tpl.id, targetUsername);
      setConfirmDeleteId(null);
      await onRefreshTemplates();
      showToast(`Đã xóa mẫu hóa đơn "${tpl.name}".`, 'info');
    } catch {
      showToast('Không thể xóa mẫu hóa đơn.', 'error');
    } finally {
      setBusyTemplateId(null);
    }
  };

  const orderedTagGroups = useMemo(() => {
    const groups = [...WORD_MERGE_TAG_GROUPS].sort((a, b) => {
      const aInv = a.groupTitle.includes('Hóa đơn') ? -1 : 0;
      const bInv = b.groupTitle.includes('Hóa đơn') ? -1 : 0;
      return aInv - bInv;
    });
    const q = tagFilter.trim().toLowerCase();
    if (!q) return groups;
    return groups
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
  }, [tagFilter]);

  const handleCopyTag = async (tag: string) => {
    try {
      await navigator.clipboard.writeText(tag);
    } catch {
      // Fallback copy
      const ta = document.createElement('textarea');
      ta.value = tag;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedTag(tag);
    showToast(`Đã sao chép biến ${tag}`, 'success');
    window.setTimeout(() => setCopiedTag((prev) => (prev === tag ? null : prev)), 1500);
  };

  const dateParts = splitDateParts(invoiceDateISO);

  return (
    <section className="space-y-2.5 animate-dashboard-enter">
      {/* Hidden upload input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".docx,.doc,.pdf,.xlsx,.xls,.csv,.txt,.html,.htm,.rtf,image/*"
        className="hidden"
        onChange={handleUploadInvoiceSample}
      />

      {/* Top Header Strip */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs px-3.5 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToRecords}
            className="h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Bảng công việc</span>
          </button>

          <IllustratedEmblem kind="contract" size={32} rounded="lg" />

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight truncate">
                Xuất hóa đơn nháp
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-700 whitespace-nowrap">
                <ShieldCheck className="w-3.5 h-3.5" />
                Giữ nguyên 100% file gốc
              </span>
            </div>
            <p className="text-xs text-slate-500 truncate">
              Đưa hóa đơn mẫu lên để gắn biến trộn giống Hợp đồng mẫu — chỉ xuất bản sao nháp, không sửa bản gốc.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('issue')}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                activeTab === 'issue'
                  ? 'bg-white text-[#005aab] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Xuất hóa đơn nháp</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('templates')}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                activeTab === 'templates'
                  ? 'bg-white text-[#005aab] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>Mẫu hóa đơn &amp; Biến ({draftTemplates.length})</span>
            </button>
          </div>

          <button
            type="button"
            disabled={uploading}
            onClick={() => {
              pendingUploadModeRef.current = 'AI_EDIT';
              fileInputRef.current?.click();
            }}
            className="h-9 px-3.5 rounded-lg bg-[#005aab] hover:bg-[#004a8f] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-60"
          >
            {uploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Wand2 className="w-3.5 h-3.5" />
            )}
            <span>Đưa hóa đơn mẫu lên &amp; Gắn biến</span>
          </button>
        </div>
      </div>

      {activeTab === 'issue' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* LEFT PANEL: Form, Template & Line Items */}
          <div className="lg:col-span-5 space-y-3">
            {/* A. Chọn mẫu hóa đơn */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>1. Chọn mẫu hóa đơn áp dụng</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setActiveTab('templates')}
                  className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer whitespace-nowrap"
                >
                  Quản lý mẫu →
                </button>
              </div>

              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                aria-label="Chọn mẫu hóa đơn nháp"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
              >
                {draftTemplates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.isDefault ? '★ ' : ''}
                    {tpl.name} ({tpl.detectedTags.length} biến)
                  </option>
                ))}
                <option value="__STARTER__">
                  Phôi Hóa đơn GTGT chuẩn VNPT (Có sẵn)
                </option>
              </select>

              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  disabled={busyTemplateId !== null}
                  onClick={() => {
                    if (selectedTemplate) {
                      void handleOpenAutoTagForSaved(selectedTemplate);
                    } else {
                      void handleConvertStarterAndTag();
                    }
                  }}
                  className="h-8 px-2.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{selectedTemplate ? 'Sửa & Gắn biến (từ mẫu này)' : 'Tùy chỉnh & Gắn biến phôi'}</span>
                </button>

                {selectedTemplate && (
                  <button
                    type="button"
                    disabled={busyTemplateId !== null}
                    onClick={() => void handleDownloadUntouchedOriginal(selectedTemplate)}
                    className="h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <History className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Tải file gốc chưa sửa</span>
                  </button>
                )}
              </div>

              {selectedTemplate && (
                <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2 pt-0.5">
                  <span className="truncate">
                    File gốc: <strong className="text-slate-700">{selectedTemplate.originalFileName || selectedTemplate.fileName}</strong>
                  </span>
                  <span className="shrink-0 tabular-nums font-medium text-emerald-700">
                    {selectedTemplate.detectedTags.length} biến
                  </span>
                </div>
              )}
            </div>

            {/* B. Nguồn dữ liệu Khách hàng */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Building2 className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>2. Thông tin Khách hàng &amp; Nguồn dữ liệu</span>
                </h3>
              </div>

              <div className="grid grid-cols-3 p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
                <button
                  type="button"
                  onClick={() => setSourceMode('record')}
                  className={`py-1.5 px-2 rounded-md text-[11px] font-semibold cursor-pointer transition truncate ${
                    sourceMode === 'record'
                      ? 'bg-white text-[#005aab] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Hồ sơ HĐ ({records.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('customer')}
                  className={`py-1.5 px-2 rounded-md text-[11px] font-semibold cursor-pointer transition truncate ${
                    sourceMode === 'customer'
                      ? 'bg-white text-[#005aab] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Danh bạ KH ({savedCustomers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSourceMode('manual')}
                  className={`py-1.5 px-2 rounded-md text-[11px] font-semibold cursor-pointer transition truncate ${
                    sourceMode === 'manual'
                      ? 'bg-white text-[#005aab] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Nhập tự do
                </button>
              </div>

              {sourceMode !== 'manual' && (
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={sourceQuery}
                      onChange={(e) => setSourceQuery(e.target.value)}
                      placeholder={
                        sourceMode === 'record'
                          ? 'Lọc nhanh theo tên KH, MST, mã TB, gói cước...'
                          : 'Lọc nhanh theo tên công ty, MST trong danh bạ...'
                      }
                      className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-800 focus:bg-white focus:border-[#005aab] focus:outline-none"
                    />
                  </div>

                  {sourceMode === 'record' ? (
                    <select
                      value={selectedRecordId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedRecordId(id);
                        const rec = records.find((r) => r.id === id);
                        if (rec) populateFromRecord(rec);
                      }}
                      aria-label="Chọn hợp đồng lấy thông tin xuất hóa đơn nháp"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      {filteredRecords.length === 0 ? (
                        <option value="">Không có hồ sơ phù hợp</option>
                      ) : (
                        filteredRecords.slice(0, 120).map((r) => {
                          const m = computeRecordMetrics(r, 'ALL');
                          return (
                            <option key={r.id} value={r.id}>
                              {r.customerName} {r.taxId ? `· MST ${r.taxId}` : ''} · {formatVND(m.feeAfterTax)}
                            </option>
                          );
                        })
                      )}
                    </select>
                  ) : (
                    <select
                      value={selectedCustomerId}
                      onChange={(e) => {
                        const id = e.target.value;
                        setSelectedCustomerId(id);
                        const cust = savedCustomers.find((c) => c.id === id);
                        if (cust) populateFromCustomer(cust);
                      }}
                      aria-label="Chọn khách hàng từ danh bạ"
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      {filteredCustomers.length === 0 ? (
                        <option value="">Không có khách hàng phù hợp</option>
                      ) : (
                        filteredCustomers.slice(0, 150).map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.customerName} {c.taxId ? `· MST ${c.taxId}` : ''}
                          </option>
                        ))
                      )}
                    </select>
                  )}
                </div>
              )}

              {/* Buyer editable fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Tên đơn vị mua hàng
                  </label>
                  <input
                    type="text"
                    value={buyerUnitName}
                    onChange={(e) => setBuyerUnitName(e.target.value)}
                    placeholder="CÔNG TY TNHH ABC..."
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Mã số thuế người mua
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={buyerTaxId}
                      onChange={(e) => setBuyerTaxId(e.target.value)}
                      placeholder="1801234567"
                      className="flex-1 min-w-0 h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums text-slate-900"
                    />
                    <button
                      type="button"
                      disabled={lookingUpTax}
                      onClick={handleTaxLookup}
                      title="Tra cứu tự động tên công ty và địa chỉ từ Thuế"
                      className="h-8.5 px-2 rounded-lg bg-slate-100 hover:bg-blue-50 border border-slate-300 text-[11px] font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap disabled:opacity-60"
                    >
                      {lookingUpTax ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Search className="w-3 h-3" />
                      )}
                      <span>Tra MST</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Họ tên người mua hàng
                  </label>
                  <input
                    type="text"
                    value={buyerPersonName}
                    onChange={(e) => setBuyerPersonName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Địa chỉ xuất hóa đơn
                  </label>
                  <input
                    type="text"
                    value={buyerAddress}
                    onChange={(e) => setBuyerAddress(e.target.value)}
                    placeholder="Địa chỉ theo giấy phép kinh doanh..."
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Email nhận hóa đơn điện tử
                  </label>
                  <input
                    type="email"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="ketoan@congty.vn"
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Số tài khoản / Ngân hàng KH
                  </label>
                  <input
                    type="text"
                    value={buyerBankAccount}
                    onChange={(e) => setBuyerBankAccount(e.target.value)}
                    placeholder="Số TK (nếu có)"
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900"
                  />
                </div>
              </div>
            </div>

            {/* C. Ký hiệu & Thông số hóa đơn nháp */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                  <Receipt className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>3. Ký hiệu &amp; Ngày hóa đơn nháp</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setSellerOpen((v) => !v)}
                  className="text-[11px] font-semibold text-slate-600 hover:text-[#005aab] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Đơn vị bán (VNPT)</span>
                  {sellerOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Mẫu số HĐ
                  </label>
                  <input
                    type="text"
                    value={invoiceFormCode}
                    onChange={(e) => setInvoiceFormCode(e.target.value)}
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ký hiệu hóa đơn
                  </label>
                  <input
                    type="text"
                    value={invoiceSerial}
                    onChange={(e) => setInvoiceSerial(e.target.value)}
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold uppercase"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Số HĐ dự kiến
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-amber-700"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ngày lập HĐ
                  </label>
                  <DateTextWithPicker
                    value={invoiceDateISO}
                    onChange={(v) => setInvoiceDateISO(v || todayISO())}
                    allowDoubleClickToday
                    onDoubleClickToday={(iso) => {
                      const [y, m, d] = iso.split('-');
                      showToast(`Đã điền ngày lập hóa đơn hôm nay (${d}/${m}/${y}).`, 'success');
                    }}
                    inputClassName="h-8.5 text-xs rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Hình thức TT
                  </label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="w-full h-8.5 px-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                  >
                    <option value="TM/CK">TM/CK</option>
                    <option value="Chuyển khoản">Chuyển khoản</option>
                    <option value="Tiền mặt">Tiền mặt</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Thuế suất GTGT mặc định
                  </label>
                  <select
                    value={vatRatePct}
                    onChange={(e) => {
                      const nextPct = Number(e.target.value);
                      setVatRatePct(nextPct);
                      setLineItems((prev) => prev.map((it) => ({ ...it, taxRatePct: nextPct })));
                    }}
                    className="w-full h-8.5 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                  >
                    <option value={0}>0%</option>
                    <option value={5}>5%</option>
                    <option value={8}>8%</option>
                    <option value={10}>10%</option>
                  </select>
                </div>

                <div className="col-span-2 sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Ghi chú / Nhãn bản nháp trên hóa đơn
                  </label>
                  <input
                    type="text"
                    value={draftWatermarkLabel}
                    onChange={(e) => setDraftWatermarkLabel(e.target.value)}
                    className="w-full h-8.5 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-700"
                  />
                </div>
              </div>

              {sellerOpen && (
                <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2 bg-slate-50/70 p-2.5 rounded-lg">
                  <div className="sm:col-span-2">
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                      Đơn vị bán hàng
                    </label>
                    <input
                      type="text"
                      value={sellerName}
                      onChange={(e) => setSellerName(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                      MST đơn vị bán
                    </label>
                    <input
                      type="text"
                      value={sellerTaxId}
                      onChange={(e) => setSellerTaxId(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                      SĐT đơn vị bán
                    </label>
                    <input
                      type="text"
                      value={sellerPhone}
                      onChange={(e) => setSellerPhone(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                      Địa chỉ đơn vị bán
                    </label>
                    <input
                      type="text"
                      value={sellerAddress}
                      onChange={(e) => setSellerAddress(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[10.5px] font-semibold text-slate-500 mb-0.5">
                      STK &amp; Ngân hàng đơn vị bán
                    </label>
                    <input
                      type="text"
                      value={sellerBank}
                      onChange={(e) => setSellerBank(e.target.value)}
                      className="w-full h-8 px-2 rounded border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* D. Chi tiết hàng hóa dịch vụ */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  4. Danh sách hàng hóa, dịch vụ ({lineItems.length} dòng)
                </h3>
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((prev) => [
                      ...prev,
                      {
                        name: '',
                        unit: 'Gói',
                        qty: 1,
                        unitPricePreTax: 0,
                        taxRatePct: vatRatePct,
                      },
                    ])
                  }
                  className="h-7 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm dòng</span>
                </button>
              </div>

              <div className="space-y-2">
                {lineItems.map((item, idx) => (
                  <div
                    key={idx}
                    className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-slate-500">Dòng #{idx + 1}</span>
                      {lineItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setLineItems((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-400 hover:text-rose-600 p-0.5 cursor-pointer"
                          title="Xóa dòng hàng hóa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={item.name}
                      onChange={(e) => {
                        const v = e.target.value;
                        setLineItems((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, name: v } : row))
                        );
                      }}
                      placeholder="Tên hàng hóa, dịch vụ..."
                      className="w-full h-8 px-2.5 rounded border border-slate-300 bg-white text-xs font-medium text-slate-900"
                    />
                    <div className="grid grid-cols-4 gap-1.5">
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">ĐVT</label>
                        <input
                          type="text"
                          value={item.unit || ''}
                          onChange={(e) => {
                            const v = e.target.value;
                            setLineItems((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, unit: v } : row))
                            );
                          }}
                          className="w-full h-7.5 px-2 rounded border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">SL</label>
                        <input
                          type="number"
                          min={0}
                          value={item.qty ?? 1}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setLineItems((prev) =>
                              prev.map((row, i) =>
                                i === idx ? { ...row, qty: Number.isFinite(v) ? v : 1 } : row
                              )
                            );
                          }}
                          className="w-full h-7.5 px-2 rounded border border-slate-300 bg-white text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">
                          Đơn giá (trước VAT)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={item.unitPricePreTax}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setLineItems((prev) =>
                              prev.map((row, i) =>
                                i === idx
                                  ? { ...row, unitPricePreTax: Number.isFinite(v) ? v : 0 }
                                  : row
                              )
                            );
                          }}
                          className="w-full h-7.5 px-2 rounded border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-slate-500 mb-0.5">VAT %</label>
                        <select
                          value={item.taxRatePct ?? vatRatePct}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            setLineItems((prev) =>
                              prev.map((row, i) => (i === idx ? { ...row, taxRatePct: v } : row))
                            );
                          }}
                          className="w-full h-7.5 px-1.5 rounded border border-slate-300 bg-white text-xs tabular-nums"
                        >
                          <option value={0}>0%</option>
                          <option value={5}>5%</option>
                          <option value={8}>8%</option>
                          <option value={10}>10%</option>
                        </select>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Quick Totals Strip */}
              <div className="p-2.5 rounded-lg bg-blue-50/70 border border-blue-200 space-y-1 text-xs tabular-nums">
                <div className="flex justify-between text-slate-600">
                  <span>Cộng tiền hàng chưa thuế:</span>
                  <span className="font-semibold text-slate-900">
                    {formatVND(invoiceTotals.preTaxTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Tiền thuế GTGT:</span>
                  <span className="font-semibold text-slate-900">
                    {formatVND(invoiceTotals.vatTotal)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-[#005aab] pt-1 border-t border-blue-200">
                  <span>Tổng cộng thanh toán:</span>
                  <span>{formatVND(invoiceTotals.afterTaxTotal)}</span>
                </div>
                <div className="text-[11px] italic text-slate-600">
                  Bằng chữ: {invoiceTotals.amountInWords}
                </div>
              </div>
            </div>

            {/* E. Biến mở rộng từ mẫu đã tải lên */}
            {extraDetectedTags.length > 0 && (
              <div className="bg-white rounded-xl border border-indigo-200 shadow-xs p-3.5 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-indigo-700 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Biến bổ sung trong mẫu ({extraDetectedTags.length})</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {extraDetectedTags.map((tag) => (
                    <div key={tag}>
                      <label className="block text-[10.5px] font-mono font-semibold text-slate-600 mb-0.5">
                        {`{${tag}}`}
                      </label>
                      <input
                        type="text"
                        value={customVars[tag] || ''}
                        onChange={(e) =>
                          setCustomVars((prev) => ({ ...prev, [tag]: e.target.value }))
                        }
                        placeholder={`Nhập giá trị cho ${tag}`}
                        className="w-full h-8 px-2.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* RIGHT PANEL: Live Preview & Export Actions */}
          <div className="lg:col-span-7 space-y-2.5 lg:sticky lg:top-16">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex p-0.5 rounded-lg bg-slate-100 border border-slate-200 gap-0.5">
                <button
                  type="button"
                  onClick={() => setPreviewMode('word')}
                  className={`h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                    previewMode === 'word'
                      ? 'bg-white text-[#005aab] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isSelectedPdfOverlay ? 'Xem trước theo mẫu gốc' : 'Xem trước theo mẫu Word'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('sheet')}
                  className={`h-8 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                    previewMode === 'sheet'
                      ? 'bg-white text-[#005aab] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Phiếu đối chiếu GTGT A4</span>
                </button>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={exportingWord}
                  onClick={() => void handleExportDraftWord()}
                  className="h-9 px-3.5 rounded-lg bg-[#005aab] hover:bg-[#004a8f] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-60"
                >
                  {exportingWord ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Xuất Word nháp (.docx)</span>
                </button>

                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={() => void handleExportDraftPdf()}
                  className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs whitespace-nowrap disabled:opacity-60"
                >
                  {exportingPdf ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCheck2 className="w-3.5 h-3.5" />
                  )}
                  <span>Xuất PDF nháp (.pdf)</span>
                </button>
              </div>
            </div>

            {/* Preview Canvas */}
            <div className="bg-slate-200/80 rounded-xl border border-slate-300 overflow-hidden shadow-inner">
              <div className="px-3 py-1.5 bg-slate-100 border-b border-slate-200 flex items-center justify-between text-[11px] text-slate-600">
                <span className="truncate">
                  Đang dựng bản sao từ:{' '}
                  <strong className="text-slate-900">
                    {selectedTemplate ? selectedTemplate.name : 'Phôi Hóa đơn GTGT chuẩn VNPT'}
                  </strong>
                </span>
                <span className="shrink-0 tabular-nums font-medium">
                  {previewMode === 'word'
                    ? wordPreviewLoading
                      ? 'Đang kết xuất...'
                      : `${wordPreviewPageCount} trang · ${Math.round(wordPreviewAutoZoom * 100)}%`
                    : 'Khổ A4 chuẩn VNPT'}
                </span>
              </div>

              {previewMode === 'word' && (
                <div
                  ref={wordPreviewScrollRef}
                  className="relative min-h-[560px] max-h-[78vh] overflow-auto p-3 flex flex-col items-center"
                >
                  {wordPreviewLoading && (
                    <div className="sticky top-2 z-10 px-3 py-1.5 rounded-lg bg-white/95 border border-slate-200 shadow-sm text-xs font-semibold text-[#005aab] inline-flex items-center gap-2 mb-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang điền biến vào bản xem trước Word...</span>
                    </div>
                  )}
                  {wordPreviewError ? (
                    <div className="m-auto max-w-md bg-white border border-rose-200 rounded-xl p-4 text-xs text-rose-700 space-y-2">
                      <div className="font-bold flex items-center gap-1.5">
                        <AlertCircle className="w-4 h-4" />
                        <span>Lỗi kết xuất xem trước mẫu</span>
                      </div>
                      <p>{wordPreviewError}</p>
                    </div>
                  ) : isSelectedPdfOverlay &&
                    selectedTemplate &&
                    activePdfDoc?.templateId === selectedTemplate.id ? (
                    <PdfOverlayCanvas
                      pages={activePdfDoc.extracted.pages}
                      fields={selectedTemplate.pdfOverlayFields || []}
                      dataMap={reactiveMergeData}
                      editable={false}
                      zoom={wordPreviewAutoZoom}
                    />
                  ) : (
                    <div
                      style={{
                        transform: `scale(${wordPreviewAutoZoom})`,
                        transformOrigin: 'top center',
                      }}
                    >
                      <div ref={wordPreviewHostRef} className="docx-preview-host" />
                    </div>
                  )}
                </div>
              )}

              {/* Always keep structured A4 sheet available when previewMode === 'sheet' or for PDF export */}
              <div
                className={
                  previewMode === 'sheet'
                    ? 'p-4 sm:p-6 overflow-auto max-h-[78vh] flex justify-center'
                    : 'hidden'
                }
              >
                <div
                  ref={sheetPrintRef}
                  className={`w-full max-w-[794px] bg-white text-slate-900 shadow-lg border border-slate-300 p-6 sm:p-8 relative ${
                    /times|cambria|georgia|serif|tinos/i.test(
                      selectedTemplate?.defaultFontFamily || ''
                    )
                      ? 'font-serif'
                      : 'font-sans'
                  }`}
                >
                  {/* Diagonal Draft Watermark */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none select-none absolute inset-0 flex items-center justify-center overflow-hidden"
                  >
                    <span className="text-[42px] sm:text-[54px] font-black tracking-widest text-rose-600/10 -rotate-24 uppercase whitespace-nowrap">
                      HÓA ĐƠN NHÁP
                    </span>
                  </div>

                  {/* Invoice Header */}
                  <div className="relative flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-3 border-b-2 border-[#005aab]">
                    <div className="space-y-0.5 text-xs">
                      <div className="text-sm sm:text-base font-extrabold text-[#005aab] uppercase">
                        {sellerName}
                      </div>
                      <div>
                        <span className="text-slate-500">Mã số thuế:</span>{' '}
                        <span className="font-mono font-bold tabular-nums">{sellerTaxId}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Địa chỉ:</span> {sellerAddress}
                      </div>
                      <div>
                        <span className="text-slate-500">Điện thoại:</span> {sellerPhone || '—'} ·{' '}
                        <span className="text-slate-500">STK:</span> {sellerBank}
                      </div>
                    </div>

                    <div className="text-left sm:text-right text-xs space-y-0.5 shrink-0 tabular-nums">
                      <div>
                        Mẫu số: <strong className="font-bold">{invoiceFormCode}</strong>
                      </div>
                      <div>
                        Ký hiệu: <strong className="font-bold uppercase">{invoiceSerial}</strong>
                      </div>
                      <div>
                        Số: <strong className="font-bold text-rose-600">{invoiceNumber}</strong>
                      </div>
                    </div>
                  </div>

                  {/* Invoice Title */}
                  <div className="relative text-center my-4 space-y-1">
                    <h1 className="text-lg sm:text-xl font-extrabold text-[#005aab] uppercase tracking-tight">
                      HÓA ĐƠN GIÁ TRỊ GIA TĂNG (BẢN NHÁP)
                    </h1>
                    <p className="text-xs italic text-slate-600">
                      Ngày {dateParts.day} tháng {dateParts.month} năm {dateParts.year}
                    </p>
                    {draftWatermarkLabel && (
                      <div className="text-[11px] font-bold text-rose-700 uppercase">
                        {draftWatermarkLabel}
                      </div>
                    )}
                  </div>

                  {/* Buyer Block */}
                  <div className="relative border border-slate-300 rounded-lg p-3 mb-4 text-xs space-y-1.5 bg-slate-50/40">
                    <div>
                      <span className="text-slate-500">Họ tên người mua hàng:</span>{' '}
                      <span className="font-semibold">{buyerPersonName || '—'}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Tên đơn vị:</span>{' '}
                      <span className="font-bold uppercase">{buyerUnitName || '—'}</span>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1">
                      <div>
                        <span className="text-slate-500">Mã số thuế:</span>{' '}
                        <span className="font-mono font-bold tabular-nums">{buyerTaxId || '—'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Hình thức thanh toán:</span>{' '}
                        <span className="font-semibold">{paymentMethod}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">Email nhận HĐ:</span>{' '}
                        <span>{buyerEmail || '—'}</span>
                      </div>
                    </div>
                    <div>
                      <span className="text-slate-500">Địa chỉ:</span> {buyerAddress || '—'}
                    </div>
                    {(buyerBankAccount || buyerBankName) && (
                      <div>
                        <span className="text-slate-500">Số tài khoản:</span>{' '}
                        {[buyerBankAccount, buyerBankName].filter(Boolean).join(' - ')}
                      </div>
                    )}
                  </div>

                  {/* Items Table */}
                  <table className="relative w-full border-collapse text-xs tabular-nums mb-4">
                    <thead>
                      <tr className="bg-slate-100 text-slate-800">
                        <th className="border border-slate-400 px-2 py-1.5 text-center w-9">STT</th>
                        <th className="border border-slate-400 px-2 py-1.5 text-left">
                          Tên hàng hóa, dịch vụ
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-center w-16">
                          ĐVT
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-right w-14">SL</th>
                        <th className="border border-slate-400 px-2 py-1.5 text-right w-24">
                          Đơn giá
                        </th>
                        <th className="border border-slate-400 px-2 py-1.5 text-right w-28">
                          Thành tiền
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoiceTotals.rows.map((row, i) => (
                        <tr key={i}>
                          <td className="border border-slate-400 px-2 py-1.5 text-center">
                            {i + 1}
                          </td>
                          <td className="border border-slate-400 px-2 py-1.5 font-medium">
                            {row.name || 'Dịch vụ VNPT'}
                          </td>
                          <td className="border border-slate-400 px-2 py-1.5 text-center">
                            {row.unit || 'Gói'}
                          </td>
                          <td className="border border-slate-400 px-2 py-1.5 text-right">
                            {row.qty}
                          </td>
                          <td className="border border-slate-400 px-2 py-1.5 text-right">
                            {formatNumberVN(row.unitPrice)}
                          </td>
                          <td className="border border-slate-400 px-2 py-1.5 text-right font-semibold">
                            {formatNumberVN(row.rowPreTax)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Totals Summary Box */}
                  <div className="relative border border-slate-400 rounded-md p-3 text-xs space-y-1.5 tabular-nums mb-5">
                    <div className="flex justify-between">
                      <span>Cộng tiền hàng (chưa bao gồm thuế GTGT):</span>
                      <span className="font-bold">{formatNumberVN(invoiceTotals.preTaxTotal)} VNĐ</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Thuế suất GTGT: {vatRatePct}% — Tiền thuế GTGT:</span>
                      <span className="font-bold">{formatNumberVN(invoiceTotals.vatTotal)} VNĐ</span>
                    </div>
                    <div className="flex justify-between text-sm font-extrabold text-[#005aab] pt-1.5 border-t border-slate-300">
                      <span>Tổng cộng tiền thanh toán:</span>
                      <span>{formatNumberVN(invoiceTotals.afterTaxTotal)} VNĐ</span>
                    </div>
                    <div className="pt-1 text-xs">
                      <span className="font-semibold">Số tiền viết bằng chữ: </span>
                      <span className="italic font-semibold">{invoiceTotals.amountInWords}</span>
                    </div>
                  </div>

                  {/* Signature Footer */}
                  <div className="relative grid grid-cols-2 gap-6 text-center text-xs pt-2 pb-10">
                    <div>
                      <div className="font-bold uppercase">NGƯỜI MUA HÀNG</div>
                      <div className="italic text-[11px] text-slate-500">
                        (Kiểm tra đối chiếu thông tin bản nháp)
                      </div>
                    </div>
                    <div>
                      <div className="font-bold uppercase">NGƯỜI BÁN HÀNG</div>
                      <div className="italic text-[11px] text-slate-500">
                        (Bản nháp xem trước — chưa ký số phát hành)
                      </div>
                    </div>
                  </div>

                  <div className="relative pt-2 border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Mã tra cứu dự kiến: {lookupCode}</span>
                    <span>Đơn vị tiền tệ: {currencyCode} (Tỷ giá: {exchangeRate})</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* TAB 2: Template Library & Variable Dictionary (mirrors ContractTemplatesView cleanly) */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-start">
          {/* Upload Panel */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FileUp className="w-4 h-4 text-[#005aab]" />
                <span>Tải hóa đơn mẫu &amp; Gắn biến</span>
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Hỗ trợ file <strong className="text-slate-700">.docx, .doc, .pdf, .xlsx, .html, ảnh chụp hóa đơn</strong>.
                File gốc tải lên luôn được lưu dự phòng nguyên trạng — mọi thao tác gắn biến không bao giờ làm mất bản gốc.
              </p>
            </div>

            <div className="space-y-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tên mẫu hóa đơn gợi nhớ
                </label>
                <input
                  type="text"
                  value={uploadTemplateName}
                  onChange={(e) => setUploadTemplateName(e.target.value)}
                  placeholder="VD: Hóa đơn GTGT VNPT mẫu 1C26TVN..."
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Phạm vi dịch vụ áp dụng
                </label>
                <select
                  value={uploadServiceName}
                  onChange={(e) => setUploadServiceName(e.target.value)}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium cursor-pointer"
                >
                  <option value="ALL">Áp dụng chung (Mọi dịch vụ)</option>
                  {serviceOptions.map((svc) => (
                    <option key={svc} value={svc}>
                      {svc}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={setAsDefaultOnUpload}
                  onChange={(e) => setSetAsDefaultOnUpload(e.target.checked)}
                  className="rounded border-slate-300 text-[#005aab]"
                />
                <span>Đặt làm mẫu mặc định khi mở Xuất hóa đơn nháp</span>
              </label>
            </div>

            {uploadError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  pendingUploadModeRef.current = 'AI_EDIT';
                  fileInputRef.current?.click();
                }}
                className="w-full h-9.5 px-3 rounded-lg bg-[#005aab] hover:bg-[#004a8f] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs disabled:opacity-60"
              >
                {uploading ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>Tải hóa đơn mẫu &amp; Gắn biến (AI / Thủ công)</span>
              </button>

              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  pendingUploadModeRef.current = 'DIRECT';
                  fileInputRef.current?.click();
                }}
                className="w-full h-9 px-3 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                <span>Upload trực tiếp (Giữ nguyên 100% file gốc)</span>
              </button>

              <button
                type="button"
                disabled={downloadingStarter}
                onClick={() => void handleDownloadStarterInvoiceDocx()}
                className="w-full h-9 px-3 rounded-lg bg-white hover:bg-blue-50 border border-blue-200 text-[#005aab] text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {downloadingStarter ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Tải phôi Hóa đơn GTGT mẫu (.docx)</span>
              </button>
            </div>
          </div>

          {/* Saved Templates List */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-[#005aab]" />
                <span>Kho mẫu Hóa đơn nháp ({draftTemplates.length})</span>
              </h3>
              <button
                type="button"
                onClick={() => void onRefreshTemplates()}
                className="h-7 px-2 rounded-md border border-slate-200 text-slate-500 hover:text-[#005aab] hover:bg-slate-50 inline-flex items-center gap-1 text-[11px] font-medium cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            {draftTemplates.length === 0 ? (
              <div className="p-5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-center space-y-2">
                <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
                <div className="text-xs font-semibold text-slate-700">
                  Chưa có mẫu hóa đơn riêng
                </div>
                <p className="text-[11px] text-slate-500">
                  Bạn có thể tải hóa đơn mẫu của công ty lên để gắn biến, hoặc sử dụng ngay Phôi Hóa đơn GTGT chuẩn VNPT ở tab Xuất hóa đơn nháp.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[65vh] overflow-y-auto pr-0.5">
                {draftTemplates.map((tpl) => {
                  const isBusy = busyTemplateId === tpl.id;
                  return (
                    <div
                      key={tpl.id}
                      className={`p-3 rounded-xl border space-y-2 ${
                        tpl.isDefault
                          ? 'bg-blue-50/40 border-blue-200'
                          : 'bg-white border-slate-200'
                      }`}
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
                            {tpl.isDefault && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                                Mặc định
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {tpl.originalFileName || tpl.fileName} · {formatFileSize(tpl.sizeBytes)} ·{' '}
                            <strong className="text-[#005aab]">{tpl.detectedTags.length} biến</strong>
                            {tpl.defaultFontFamily ? ` · Font ${tpl.defaultFontFamily}` : ''}
                          </div>
                          <div className="text-[10.5px] text-emerald-700 font-medium mt-0.5 flex items-center gap-1">
                            <ShieldCheck className="w-3 h-3 shrink-0" />
                            <span>Bản gốc được giữ nguyên 100%</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTemplateId(tpl.id);
                            setActiveTab('issue');
                          }}
                          className="h-7 px-2.5 rounded-md bg-[#005aab] hover:bg-[#004a8f] text-white text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                        >
                          Dùng xuất nháp
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleOpenAutoTagForSaved(tpl)}
                          className="h-7 px-2 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Sửa &amp; Gắn biến</span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDownloadUntouchedOriginal(tpl)}
                          className="h-7 px-2 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="w-3 h-3" />
                          <span>Bản gốc</span>
                        </button>

                        {!tpl.isDefault && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSetDefault(tpl)}
                            className="h-7 px-2 rounded-md bg-white hover:bg-amber-50 border border-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Đặt mặc định
                          </button>
                        )}

                        {confirmDeleteId === tpl.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleConfirmDelete(tpl)}
                              className="h-7 px-2 rounded-md bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Xác nhận xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-7 px-2 rounded-md border border-slate-200 text-slate-600 text-[11px] cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => setConfirmDeleteId(tpl.id)}
                            className="h-7 px-2 rounded-md hover:bg-rose-50 text-slate-400 hover:text-rose-600 text-[11px] cursor-pointer"
                            title="Xóa mẫu"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Variable Reference Dictionary */}
          <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-slate-900">
                Bảng biến trộn Hóa đơn nháp ({ALL_KNOWN_MERGE_TAGS.size} biến)
              </h3>
              <p className="text-[11px] text-slate-500">
                Nhấn vào biến để sao chép và dán vào hóa đơn Word gốc hoặc dùng công cụ gắn biến tự động.
              </p>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tagFilter}
                onChange={(e) => setTagFilter(e.target.value)}
                placeholder="Tìm biến hóa đơn (VD: mst, hoa_don, tong_tien...)"
                className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:border-[#005aab] focus:outline-none"
              />
            </div>

            <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
              {orderedTagGroups.map((group) => (
                <div key={group.groupTitle} className="space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#005aab] sticky top-0 bg-white py-1 border-b border-slate-100">
                    {group.groupTitle}
                  </div>
                  {group.items.map((item) => {
                    const copied = copiedTag === item.tag;
                    return (
                      <button
                        key={item.tag}
                        type="button"
                        onClick={() => void handleCopyTag(item.tag)}
                        className="w-full text-left px-2 py-1.5 rounded-lg hover:bg-blue-50/70 border border-transparent hover:border-blue-200 flex items-start justify-between gap-2 cursor-pointer transition"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-mono font-bold text-indigo-700 truncate">
                            {item.tag}
                          </div>
                          <div className="text-[11px] text-slate-700 leading-snug">
                            {item.label}
                          </div>
                          <div className="text-[10px] text-slate-400 truncate">
                            VD: {item.example}
                          </div>
                        </div>
                        <span className="shrink-0 pt-0.5 text-slate-400">
                          {copied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {autoTagSource && (
        <AiTemplateAutoTagModal
          isOpen={Boolean(autoTagSource)}
          onClose={() => setAutoTagSource(null)}
          templateSource={autoTagSource}
          ownerUsername={targetUsername}
          services={serviceOptions}
          onSavedTemplate={async (savedMeta) => {
            await onRefreshTemplates();
            setSelectedTemplateId(savedMeta.id);
            showToast(
              `Đã lưu mẫu hóa đơn "${savedMeta.name}" (${savedMeta.detectedTags.length} biến). File gốc được giữ nguyên!`,
              'success'
            );
          }}
          showToast={showToast}
        />
      )}
    </section>
  );
};
