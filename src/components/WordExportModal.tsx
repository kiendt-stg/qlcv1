import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCheck2,
  FileSignature,
  FileUp,
  FolderOpen,
  Globe,
  Loader2,
  Save,
  Sparkles,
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
  buildCustomerDirectory,
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatVND,
  getTodayISODate,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from '../utils/formatters';
import type {
  WordExportFormValues,
  WordTemplateKind,
} from '../utils/docxExport';
import {
  ALL_KNOWN_MERGE_TAGS,
  CustomWordTemplateMeta,
  MAX_WORD_TEMPLATE_BYTES,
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
  formatGeneratedContractName,
  saveGeneratedContract,
} from '../utils/generatedContractStore';
import {
  CCCD_ISSUE_PLACE_SUGGESTIONS,
  DateTextWithPicker,
} from './DateTextWithPicker';

const TEMPLATE_LABELS: Record<
  WordTemplateKind,
  { title: string; shortTitle: string; subtitle: string }
> = {
  CONTRACT: {
    title: 'Hợp đồng cung cấp dịch vụ',
    shortTitle: 'Hợp đồng',
    subtitle: 'Đầy đủ điều khoản Bên A/B, bảng giá 8% VAT và khối ký tên chuẩn',
  },
  HANDOVER: {
    title: 'Biên bản bàn giao & nghiệm thu',
    shortTitle: 'Biên bản bàn giao',
    subtitle: 'Xác nhận cài đặt gói dịch vụ, thiết bị USB Token & giá trị nghiệm thu',
  },
  APPENDIX: {
    title: 'Phụ lục gia hạn / bổ sung',
    shortTitle: 'Phụ lục gia hạn',
    subtitle: 'Gia hạn chu kỳ mới & tham chiếu mã thuê bao, hóa đơn cũ',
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

interface WordExportModalProps {
  open: boolean;
  record: ContractRecord | null;
  allRecords: ContractRecord[];
  savedCustomers?: SavedCustomerEntry[];
  availableServices?: string[];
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
      serviceQty?: number;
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
  savedCustomers = [],
  availableServices = [],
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
  const [showExtraContractFields, setShowExtraContractFields] = useState(false);
  const [serviceQty, setServiceQty] = useState('1');
  const [draftService, setDraftService] = useState('VNPT-CA');
  const [draftPackageName, setDraftPackageName] = useState('');
  const [draftCycleMonths, setDraftCycleMonths] = useState('12');
  const [draftFeePreTax, setDraftFeePreTax] = useState('0');
  const [draftEquipmentFee, setDraftEquipmentFee] = useState('0');
  const [draftEquipmentQty, setDraftEquipmentQty] = useState('0');
  const [handoverNote, setHandoverNote] = useState(
    'Hệ thống đã kích hoạt đầy đủ, khách hàng kiểm tra truy cập và ký biên bản nghiệm thu.'
  );
  const [exporting, setExporting] = useState(false);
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
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const fallbackDir = useMemo(
    () => buildCustomerDirectory(allRecords, savedCustomers),
    [allRecords, savedCustomers]
  );

  const isPreSignDraft = Boolean(record?.id?.startsWith('draft_customer_'));

  const services = useMemo(() => {
    if (!record) return [];
    if (isPreSignDraft && draftService.trim()) {
      return [draftService.trim()];
    }
    return parseRecordServices(record);
  }, [record, isPreSignDraft, draftService]);

  const effectiveRecord = useMemo<ContractRecord | null>(() => {
    if (!record) return null;
    if (!isPreSignDraft) return record;
    const cleanSvc = draftService.trim() || record.service || 'VNPT-CA';
    return {
      ...record,
      service: cleanSvc,
      services: [cleanSvc],
      packageName: draftPackageName.trim(),
      cycleMonths: Math.max(0, Math.round(Number(draftCycleMonths) || 0)),
      serviceQty: Math.max(1, Math.round(Number(serviceQty) || 1)),
      feePreTax: Math.max(0, Number(draftFeePreTax) || 0),
      equipmentFee: Math.max(0, Number(draftEquipmentFee) || 0),
      equipmentQty: Math.max(0, Math.round(Number(draftEquipmentQty) || 0)),
      customerName: customerName.trim() || record.customerName,
      taxId: taxId.trim() || record.taxId,
    };
  }, [
    record,
    isPreSignDraft,
    draftService,
    draftPackageName,
    draftCycleMonths,
    serviceQty,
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

    setActiveTab('export');
    setTemplateKind('CONTRACT');
    setUploadDocKind('CONTRACT');
    setUploadServiceName(recordServices[0] || 'ALL');
    setUploadTemplateName('');
    setUploadError('');
    setConfirmDeleteId(null);
    setDocumentNumber(record.contractNumber?.trim() || `${refSuffix}/${year}/VNPT-KD`);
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
    setShowExtraContractFields(false);
    setServiceQty(String(Math.max(1, Math.round(Number(record.serviceQty) || 1))));
    setDraftService(recordServices[0] || availableServices[0] || 'VNPT-CA');
    setDraftPackageName(record.packageName || '');
    setDraftCycleMonths(String(Number(record.cycleMonths) >= 0 ? Number(record.cycleMonths) : 12));
    setDraftFeePreTax(String(Number(record.feePreTax) || 0));
    setDraftEquipmentFee(String(Number(record.equipmentFee) || 0));
    setDraftEquipmentQty(String(Number(record.equipmentQty) || 0));

    void reloadTemplates(recordServices, 'CONTRACT', record.preferredTemplateId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, fallbackDir, targetUsername]);

  // Re-evaluate best matching custom template whenever templateKind or draftService changes
  useEffect(() => {
    if (!open || !record) return;
    const matched = findMatchingCustomTemplate(
      customTemplates,
      services,
      templateKind,
      record.preferredTemplateId
    );
    setSelectedCustomTemplateId(matched ? matched.id : 'BUILTIN');
  }, [templateKind, draftService, open, record, customTemplates, services]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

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

  if (!open || !record || !metrics) return null;

  const parsedServiceQty = Math.max(1, Math.round(Number(serviceQty) || 1));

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
    serviceQty: parsedServiceQty,
    handoverNote: handoverNote.trim(),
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
        serviceQty: parsedServiceQty,
      });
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

  const handleDownloadDocx = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      let exportedBlob: Blob;
      let exportedFileName: string;
      let templateLabel: string;

      if (selectedCustomTemplate) {
        const stored = await getWordTemplateBinary(selectedCustomTemplate.id, targetUsername);
        if (!stored) {
          throw new Error(
            'Không tìm thấy dữ liệu file mẫu đã tải lên. Vui lòng chọn lại hoặc tải lại file mẫu.'
          );
        }
        const { mergeCustomDocxTemplate } = await import('../utils/customDocxMerge');
        const { blob, fileName } = await mergeCustomDocxTemplate(
          stored.binary,
          activeRecord,
          targetProfile,
          targetUsername,
          formValues,
          selectedCustomTemplate.name
        );
        exportedBlob = blob;
        exportedFileName = fileName;
        templateLabel = selectedCustomTemplate.name;
      } else {
        const { generateVnptWordBlob } = await import('../utils/docxExport');
        const { blob, fileName } = await generateVnptWordBlob(
          activeRecord,
          targetProfile,
          targetUsername,
          formValues
        );
        exportedBlob = blob;
        exportedFileName = fileName;
        templateLabel = 'Mẫu hệ thống VNPT';
      }

      triggerBlobDownload(exportedBlob, exportedFileName);

      // Tự động lưu bản Word đã tạo vào menu "Hợp đồng đã tạo" với tên yyddmm- tên khách hàng
      let savedDisplayName = formatGeneratedContractName(
        formValues.documentDateISO || activeRecord.contractDate,
        formValues.customerName || activeRecord.customerName
      );
      try {
        const binary = await exportedBlob.arrayBuffer();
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
            services,
            serviceQty: formValues.serviceQty,
            packageName: activeRecord.packageName || '',
            cycleMonths: Number(activeRecord.cycleMonths) >= 0 ? Number(activeRecord.cycleMonths) : 12,
            feePreTax: Math.max(0, Number(activeRecord.feePreTax) || 0),
            equipmentFee: Math.max(0, Number(activeRecord.equipmentFee) || 0),
            equipmentQty: Math.max(0, Math.round(Number(activeRecord.equipmentQty) || 0)),
            preferredTemplateId: selectedCustomTemplate?.id || activeRecord.preferredTemplateId || '',
          },
          binary,
        });
        savedDisplayName = savedMeta.displayName;
        onContractGenerated?.(savedMeta);
        showToast(
          `Đã xuất & lưu vào "Hợp đồng đã tạo": ${savedDisplayName}`,
          'success'
        );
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

  const handleUploadTemplateFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError('');
    if (!/\.docx$/i.test(file.name)) {
      setUploadError('Chỉ hỗ trợ file Microsoft Word chuẩn .docx (không hỗ trợ .doc cũ).');
      return;
    }
    if (file.size > MAX_WORD_TEMPLATE_BYTES) {
      setUploadError('Dung lượng file mẫu vượt quá giới hạn 15 MB.');
      return;
    }

    setUploadingTemplate(true);
    try {
      const arrayBuffer = await file.arrayBuffer();
      const { inspectDocxTemplate } = await import('../utils/customDocxMerge');
      const { detectedTags, delimiterMode } = inspectDocxTemplate(arrayBuffer);

      const cleanName =
        uploadTemplateName.trim() ||
        `${TEMPLATE_LABELS[uploadDocKind].shortTitle}${
          uploadServiceName !== 'ALL' ? ` ${uploadServiceName}` : ' chuẩn'
        } (${file.name.replace(/\.docx$/i, '')})`;

      const savedMeta = await saveWordTemplate({
        ownerUsername: targetUsername,
        name: cleanName,
        serviceName: uploadServiceName,
        docKind: uploadDocKind,
        fileName: file.name,
        sizeBytes: file.size,
        detectedTags,
        delimiterMode,
        binary: arrayBuffer,
      });

      setUploadTemplateName('');
      await reloadTemplates(services, templateKind, savedMeta.id);
      onTemplateLibraryChanged?.();

      if (detectedTags.length > 0) {
        showToast(
          `Đã lưu mẫu "${savedMeta.name}" (${detectedTags.length} biến trộn dữ liệu).`,
          'success'
        );
      } else {
        showToast(
          `Đã lưu mẫu "${savedMeta.name}". Lưu ý: chưa phát hiện biến {ten_bien} trong file.`,
          'warning'
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đọc hoặc lưu file mẫu .docx.';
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
      const { blob, fileName } = await generateStarterPlaceholderDocx(label);
      triggerBlobDownload(blob, fileName);
      showToast(`Đã tải mẫu có sẵn biến trộn: ${fileName}`, 'success');
    } catch {
      showToast('Không thể tạo file mẫu khởi tạo.', 'error');
    } finally {
      setDownloadingStarter(false);
    }
  };

  const unitHeader = normalizeUnitHeader(targetProfile.unitHeader);

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[96] flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-5xl w-full p-4 sm:p-6 border border-slate-200 my-auto space-y-4"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
              <FileSignature className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                Xuất Hợp Đồng / Biên Bản Word (.DOCX)
              </h3>
              <p className="text-[11px] text-slate-500">
                Dùng mẫu chuẩn VNPT riêng theo từng dịch vụ hoặc mẫu tích hợp sẵn trên hệ thống
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {activeTab === 'export' && onSaveCustomerLegalInfo && (!isLocked || isPreSignDraft) && (
              <button
                type="button"
                disabled={savingLegal}
                onClick={() => void handleSaveLegalToRecord()}
                className="h-8 px-3 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savingLegal ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5 text-[#005aab]" />
                )}
                <span>{isPreSignDraft ? 'Lưu vào Danh bạ KH' : 'Lưu thông tin Bên A'}</span>
              </button>
            )}
            {activeTab === 'export' && (
              <button
                type="button"
                disabled={exporting}
                onClick={() => void handleDownloadDocx()}
                className="h-8 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {exporting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>
                  {selectedCustomTemplate ? 'Xuất & Lưu Hợp Đồng (.docx)' : 'Xuất & Lưu File Word (.docx)'}
                </span>
              </button>
            )}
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

        {/* Navigation Switch */}
        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('export')}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'export'
                  ? 'bg-white text-[#005aab] shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Xuất Word cho hợp đồng này</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setUploadDocKind(templateKind);
                setUploadServiceName(services[0] || 'ALL');
                setActiveTab('templates');
              }}
              className={`h-8 px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'templates'
                  ? 'bg-white text-[#005aab] shadow-2xs border border-slate-200'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              <span>Kho mẫu VNPT riêng theo dịch vụ</span>
              <span className="px-1.5 py-0.5 rounded bg-blue-50 text-[#005aab] text-[10px] font-bold tabular-nums border border-blue-200">
                {customTemplates.length}
              </span>
            </button>
          </div>
          {activeTab === 'export' && (
            <div className="text-[11px] text-slate-500 px-2">
              Dịch vụ HĐ:{' '}
              <strong className="text-slate-700">
                {services.length > 0 ? services.join(', ') : 'Dịch vụ VNPT'}
              </strong>
            </div>
          )}
        </div>

        {activeTab === 'export' ? (
          <>
            {/* Template Kind Selector */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(['CONTRACT', 'HANDOVER', 'APPENDIX'] as WordTemplateKind[]).map((kind) => {
                const active = templateKind === kind;
                const kindCustomCount = customTemplates.filter((t) => t.docKind === kind).length;
                return (
                  <button
                    key={kind}
                    type="button"
                    onClick={() => setTemplateKind(kind)}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      active
                        ? 'bg-blue-50/90 border-[#005aab] text-slate-900 shadow-2xs'
                        : 'bg-slate-50 hover:bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-bold">{TEMPLATE_LABELS[kind].title}</span>
                      <div className="flex items-center gap-1">
                        {kindCustomCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold tabular-nums">
                            {kindCustomCount} mẫu riêng
                          </span>
                        )}
                        {active && <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                      {TEMPLATE_LABELS[kind].subtitle}
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Active Word Template Source Selector */}
            <div className="p-3 rounded-xl border border-slate-200 bg-slate-50/80 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>
                    Chọn phôi Word áp dụng cho {TEMPLATE_LABELS[templateKind].shortTitle}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setUploadDocKind(templateKind);
                    setUploadServiceName(services[0] || 'ALL');
                    setActiveTab('templates');
                  }}
                  className="text-[11px] font-semibold text-[#005aab] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  <span>+ Tải mẫu Word chuẩn VNPT của bạn</span>
                </button>
              </div>

              {loadingTemplates ? (
                <div className="text-xs text-slate-500 flex items-center gap-1.5 py-1">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang kiểm tra kho mẫu riêng...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {templatesForActiveKind.map((tpl) => {
                    const isSelected = selectedCustomTemplateId === tpl.id;
                    const isServiceMatch =
                      tpl.serviceName !== 'ALL' &&
                      services.some(
                        (s) => s.trim().toLowerCase() === tpl.serviceName.trim().toLowerCase()
                      );
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => setSelectedCustomTemplateId(tpl.id)}
                        className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                          isSelected
                            ? 'bg-emerald-50/90 border-emerald-600 text-slate-900'
                            : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="text-xs font-bold line-clamp-1">{tpl.name}</span>
                          {isSelected && (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px]">
                          {tpl.isDefault && (
                            <span className="px-1.5 py-0.5 rounded border bg-amber-50 text-amber-800 border-amber-200 font-bold">
                              Mặc định
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded border font-semibold ${
                              isServiceMatch
                                ? 'bg-emerald-100/80 text-emerald-800 border-emerald-300'
                                : 'bg-slate-100 text-slate-700 border-slate-200'
                            }`}
                          >
                            {tpl.serviceName === 'ALL'
                              ? 'Mọi dịch vụ'
                              : isServiceMatch
                              ? `Khớp: ${tpl.serviceName}`
                              : `DV: ${tpl.serviceName}`}
                          </span>
                          <span className="text-slate-500 tabular-nums">
                            {tpl.detectedTags.length > 0
                              ? `${tpl.detectedTags.length} biến`
                              : 'Chưa gắn biến'}
                          </span>
                        </div>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedCustomTemplateId('BUILTIN')}
                    className={`p-2.5 rounded-lg border text-left transition cursor-pointer ${
                      selectedCustomTemplateId === 'BUILTIN'
                        ? 'bg-blue-50/90 border-[#005aab] text-slate-900'
                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1.5">
                      <span className="text-xs font-bold">Mẫu hệ thống tích hợp sẵn</span>
                      {selectedCustomTemplateId === 'BUILTIN' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0 mt-0.5" />
                      )}
                    </div>
                    <div className="mt-1 text-[10px] text-slate-500">
                      Tự dàn trang chuẩn Nghị định 30/2020 (dùng khi chưa có phôi riêng)
                    </div>
                  </button>
                </div>
              )}

              {selectedCustomTemplate && selectedCustomTemplate.detectedTags.length === 0 && (
                <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>
                    File <strong>{selectedCustomTemplate.fileName}</strong> chưa chứa thẻ biến trộn{' '}
                    <code className="font-mono font-bold">{'{ten_khach_hang}'}</code> nên tải về sẽ giữ nguyên văn bản gốc. Mở tab{' '}
                    <strong>Kho mẫu VNPT riêng</strong> để sao chép biến trộn dán vào file Word của bạn.
                  </span>
                </div>
              )}
            </div>

            {/* Pre-sign customer draft service & pricing box */}
            {isPreSignDraft && (
              <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-indigo-900">
                      Xuất hợp đồng mẫu đi ký trước (chưa tạo công việc vào bảng kê)
                    </span>
                    <span className="block text-[11px] text-indigo-700">
                      Chọn dịch vụ để tự khớp mẫu mặc định; sau khi ký xong có thể chốt thành công việc ngay
                    </span>
                  </div>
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
                          preferredTemplateId: selectedCustomTemplate?.id || activeRecord.preferredTemplateId,
                        });
                      }}
                      className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer shrink-0"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Chốt thành công việc</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Dịch vụ VNPT
                    </label>
                    <select
                      value={draftService}
                      onChange={(e) => setDraftService(e.target.value)}
                      className="w-full h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-semibold"
                    >
                      {selectableServiceNames.map((svc) => (
                        <option key={svc} value={svc}>
                          {svc}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Gói cước dự kiến
                    </label>
                    <input
                      type="text"
                      value={draftPackageName}
                      onChange={(e) => setDraftPackageName(e.target.value)}
                      placeholder="VD: CA-12T, Hóa đơn ĐT..."
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Chu kỳ (tháng)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftCycleMonths}
                      onChange={(e) => setDraftCycleMonths(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Phí DV (trước VAT)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftFeePreTax}
                      onChange={(e) => setDraftFeePreTax(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Phí TB (trước VAT)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={draftEquipmentFee}
                      onChange={(e) => setDraftEquipmentFee(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Editable Mail-Merge Fields + Live Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-7 p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
                <div className="font-bold text-slate-800 flex items-center gap-1.5">
                  <FileCheck2 className="w-4 h-4 text-[#005aab]" />
                  <span>Thông tin điền vào mẫu Word (Mail Merge)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Số văn bản / HĐ
                    </label>
                    <input
                      type="text"
                      value={documentNumber}
                      onChange={(e) => setDocumentNumber(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Ngày lập văn bản
                    </label>
                    <input
                      type="date"
                      value={documentDateISO}
                      onChange={(e) => setDocumentDateISO(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Địa danh
                    </label>
                    <input
                      type="text"
                      value={locationName}
                      onChange={(e) => setLocationName(e.target.value)}
                      placeholder="VD: Cần Thơ"
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Tên Bên A (Khách hàng / Đơn vị)
                    </label>
                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      MST / Số CCCD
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
                        className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono"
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
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Địa chỉ trụ sở / Bàn giao
                  </label>
                  <input
                    type="text"
                    value={customerAddress}
                    onChange={(e) => setCustomerAddress(e.target.value)}
                    placeholder="Nhập địa chỉ khách hàng (hoặc quét ĐKKD trong form HĐ)..."
                    className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Người đại diện ký
                    </label>
                    <input
                      type="text"
                      value={representativeName}
                      onChange={(e) => setRepresentativeName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Chức vụ
                    </label>
                    <input
                      type="text"
                      value={representativeTitle}
                      onChange={(e) => setRepresentativeTitle(e.target.value)}
                      placeholder="Giám đốc"
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Số CCCD / Hộ chiếu ĐD
                    </label>
                    <input
                      type="text"
                      value={representativeIdCard}
                      onChange={(e) => setRepresentativeIdCard(e.target.value)}
                      placeholder="094090013236"
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Ngày cấp CCCD
                    </label>
                    <DateTextWithPicker
                      value={representativeIdDate}
                      onChange={setRepresentativeIdDate}
                      ariaLabel="Ngày cấp CCCD"
                      inputClassName="h-8 text-xs rounded-md"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Nơi cấp CCCD / Hộ chiếu
                    </label>
                    <input
                      type="text"
                      list="vnpt-id-issue-places"
                      value={representativeIdPlace}
                      onChange={(e) => setRepresentativeIdPlace(e.target.value)}
                      placeholder="VD: Cục CSQLHC về TTXH"
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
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
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Số điện thoại
                    </label>
                    <input
                      type="text"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      placeholder="091..."
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Email nhận HĐ / Chữ ký số
                    </label>
                    <input
                      type="email"
                      value={customerEmail}
                      onChange={(e) => setCustomerEmail(e.target.value)}
                      placeholder="ketoan@congty.vn"
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Số lượng dịch vụ (trên bảng cước)
                    </label>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={serviceQty}
                      onChange={(e) => setServiceQty(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-semibold tabular-nums"
                    />
                  </div>
                  <div className="flex items-end pb-1 text-[11px] text-slate-600 tabular-nums">
                    <span>
                      Đơn giá chia đều:{' '}
                      <strong className="text-slate-900">
                        {formatVND(Math.round(metrics.feePreTax / parsedServiceQty))}
                      </strong>{' '}
                      / gói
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

                  {showExtraContractFields && (
                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-lg bg-white border border-slate-200">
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
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Số ĐKDN / ĐKHKD / QĐ thành lập
                        </label>
                        <input
                          type="text"
                          value={businessLicenseNo}
                          onChange={(e) => setBusinessLicenseNo(e.target.value)}
                          placeholder="2200822628"
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Giấy ủy quyền số (nếu có)
                        </label>
                        <input
                          type="text"
                          value={authorizationDoc}
                          onChange={(e) => setAuthorizationDoc(e.target.value)}
                          placeholder="Số GUQ"
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Website Bên A
                        </label>
                        <input
                          type="text"
                          value={customerWebsite}
                          onChange={(e) => setCustomerWebsite(e.target.value)}
                          placeholder="https://congty.vn"
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Số tài khoản Bên A
                        </label>
                        <input
                          type="text"
                          value={customerBankAccount}
                          onChange={(e) => setCustomerBankAccount(e.target.value)}
                          placeholder="Số TK ngân hàng KH"
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                          Tại Ngân hàng
                        </label>
                        <input
                          type="text"
                          value={customerBankName}
                          onChange={(e) => setCustomerBankName(e.target.value)}
                          placeholder="VD: Vietcombank Cần Thơ"
                          className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                        />
                      </div>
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
                    </div>
                  )}
                </div>

                {templateKind === 'HANDOVER' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Ghi chú nghiệm thu kỹ thuật
                    </label>
                    <input
                      type="text"
                      value={handoverNote}
                      onChange={(e) => setHandoverNote(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
                    />
                  </div>
                )}
              </div>

              {/* Right: Structured Preview Summary */}
              <div className="lg:col-span-5 p-4 rounded-xl bg-white border border-slate-300 text-slate-900 space-y-3 text-xs leading-relaxed">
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
                    <span>Tổng giá trị (đã VAT 8%):</span>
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
                  accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                  onChange={(e) => void handleUploadTemplateFile(e)}
                  className="hidden"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingTemplate}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {uploadingTemplate ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <FileUp className="w-4 h-4" />
                    )}
                    <span>Chọn file Word (.docx) để tải lên</span>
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
                              <div className="text-xs font-bold text-slate-900 truncate">
                                {tpl.name}
                              </div>
                              <div className="text-[10.5px] text-slate-500 truncate">
                                {tpl.fileName} · {formatBytesReadable(tpl.sizeBytes)}
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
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
    </div>
  );
};
