import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Contact,
  FileCode2,
  FilePlus2,
  Loader2,
  Plus,
  PlusCircle,
  Save,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  ContractAttachment,
  ContractRecord,
  CustomerDirectoryItem,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import {
  buildCustomerDirectory,
  formatDateVN,
  formatPeriodLabel,
  formatVND,
  getTodayISODate,
  getYearMonth,
  isPeriodLocked,
  parseRecordServices,
  parseVNDateInputToISO,
} from '../utils/formatters';
import {
  ParsedEInvoiceData,
  inferCycleMonthsFromDescription,
  matchVnptServicesFromDescription,
  parseEInvoiceFile,
} from '../utils/invoiceParser';
import { AttachmentsEditor } from './AttachmentsEditor';

interface RecordModalProps {
  open: boolean;
  editingRecord: ContractRecord | null;
  allRecords: ContractRecord[];
  savedCustomers?: SavedCustomerEntry[];
  prefillCustomer?: CustomerDirectoryItem | null;
  prefillInvoice?: ParsedEInvoiceData | null;
  services: string[];
  docStatuses: string[];
  lockedPeriods: Record<string, boolean>;
  onClose: () => void;
  onSave: (record: ContractRecord, isEdit: boolean) => Promise<void>;
  onOpenCustomOption: (type: 'service' | 'docStatus') => void;
  onQuickAddService: (serviceName: string) => Promise<string>;
  onLinkCustomer?: (payload: {
    customerName: string;
    taxId: string;
    attachments: ContractAttachment[];
  }) => Promise<void> | void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const RecordModal: React.FC<RecordModalProps> = ({
  open,
  editingRecord,
  allRecords,
  savedCustomers = [],
  prefillCustomer = null,
  prefillInvoice = null,
  services,
  docStatuses,
  lockedPeriods,
  onClose,
  onSave,
  onOpenCustomOption,
  onQuickAddService,
  onLinkCustomer,
  showToast,
}) => {
  const [contractDate, setContractDate] = useState(getTodayISODate());
  const [selectedServices, setSelectedServices] = useState<string[]>([]);
  const [docStatus, setDocStatus] = useState('Đủ hồ sơ');
  const [paymentCode, setPaymentCode] = useState('');
  const [subscriberCode, setSubscriberCode] = useState('');
  const [taxId, setTaxId] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [cycleMonths, setCycleMonths] = useState('12');
  const [packageName, setPackageName] = useState('');
  const [feePreTax, setFeePreTax] = useState('');
  const [equipmentFee, setEquipmentFee] = useState('0');
  const [equipmentQty, setEquipmentQty] = useState('0');
  const [invoiceDateText, setInvoiceDateText] = useState('');
  const [invoiceDateISO, setInvoiceDateISO] = useState('');
  const [invoiceNo, setInvoiceNo] = useState('');
  const [paymentDateText, setPaymentDateText] = useState('');
  const [paymentDateISO, setPaymentDateISO] = useState('');
  const [unitSalaryPct, setUnitSalaryPct] = useState('10');
  const [commissionPct, setCommissionPct] = useState('0');
  const [note, setNote] = useState('');
  const [attachments, setAttachments] = useState<ContractAttachment[]>([]);

  // Directory lookup state
  const [custDirSearch, setCustDirSearch] = useState('');
  const [custDirOpen, setCustDirOpen] = useState(false);
  const [historyBadgeCount, setHistoryBadgeCount] = useState<number | null>(null);

  // Multi-service dropdown state
  const [svcDropdownOpen, setSvcDropdownOpen] = useState(false);
  const [svcSearch, setSvcSearch] = useState('');

  // E-Invoice XML / PDF import state
  const [invoiceParsing, setInvoiceParsing] = useState(false);
  const [appliedInvoiceInfo, setAppliedInvoiceInfo] = useState<ParsedEInvoiceData | null>(null);

  const custDirWrapperRef = useRef<HTMLDivElement>(null);
  const multiSvcWrapperRef = useRef<HTMLDivElement>(null);
  const svcSearchInputRef = useRef<HTMLInputElement>(null);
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
    if (!open) {
      initializedSessionKeyRef.current = null;
      return;
    }

    const sessionKey = editingRecord
      ? `edit:${editingRecord.id}`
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

    if (editingRecord) {
      setContractDate(editingRecord.contractDate || getTodayISODate());
      setDocStatus(editingRecord.docStatus || docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode(editingRecord.paymentCode || '');
      setSubscriberCode(editingRecord.subscriberCode || '');
      setSelectedServices(parseRecordServices(editingRecord));
      setTaxId(editingRecord.taxId || '');
      setCustomerName(editingRecord.customerName || '');
      setCycleMonths(String(Number(editingRecord.cycleMonths) >= 0 ? Number(editingRecord.cycleMonths) : 12));
      setPackageName(editingRecord.packageName || '');
      setFeePreTax(String(Number(editingRecord.feePreTax) || 0));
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

      const cleanTax = String(editingRecord.taxId || '').trim().toLowerCase();
      const found = cleanTax
        ? customerDirectory.find((c) => c.taxId && c.taxId.toLowerCase() === cleanTax)
        : null;
      setHistoryBadgeCount(found ? found.contractCount : null);
      setAppliedInvoiceInfo(null);
      setInvoiceParsing(false);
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
      setTaxId(prefillInvoice.taxId || '');
      setCustomerName(prefillInvoice.customerName || found?.customerName || '');
      setCycleMonths(String(inferredCycle ?? 12));
      setPackageName(prefillInvoice.serviceDescription || '');
      setFeePreTax(prefillInvoice.feePreTax > 0 ? String(prefillInvoice.feePreTax) : '');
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
      setHistoryBadgeCount(found ? found.contractCount : null);
      setAppliedInvoiceInfo(prefillInvoice);
      setInvoiceParsing(false);
    } else {
      setContractDate(getTodayISODate());
      setSelectedServices([]);
      setDocStatus(docStatuses[0] || 'Đủ hồ sơ');
      setPaymentCode('');
      setSubscriberCode('');
      setTaxId(prefillCustomer?.taxId || '');
      setCustomerName(prefillCustomer?.customerName || '');
      setCycleMonths('12');
      setPackageName('');
      setFeePreTax('');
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
      setHistoryBadgeCount(prefillCustomer ? prefillCustomer.contractCount : null);
      setAppliedInvoiceInfo(null);
      setInvoiceParsing(false);
    }
    // Intentionally exclude customerDirectory, services, and docStatuses so background syncs or quick-adding a service never wipe in-progress typing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editingRecord, prefillCustomer, prefillInvoice]);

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
      setHistoryBadgeCount(found.contractCount);
      if (notifyOnMatch && found.customerName) {
        showToast(`Tự động điền tên KH theo MST: ${found.customerName}`, 'info');
      }
    } else {
      setHistoryBadgeCount(null);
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetContractMonth = getYearMonth(contractDate);

    if (isPeriodLocked(targetContractMonth, lockedPeriods)) {
      showToast(
        `Kỳ lương tháng ${formatPeriodLabel(targetContractMonth)} đã Chốt sổ, không thể thêm/sửa hợp đồng thuộc kỳ này.`,
        'error'
      );
      return;
    }

    if (selectedServices.length === 0) {
      showToast('Vui lòng chọn ít nhất 1 Loại dịch vụ trước khi lưu!', 'error');
      setSvcDropdownOpen(true);
      return;
    }

    const feeVal = Number(feePreTax);
    if (!Number.isFinite(feeVal) || feeVal <= 0) {
      showToast('Phí DV trước thuế bắt buộc phải lớn hơn 0!', 'error');
      feePreTaxRef.current?.focus();
      return;
    }

    const parsedInvISO = validateInvoiceDate(true);
    if (parsedInvISO === null) {
      invoiceDateRef.current?.focus();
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
      services: [...selectedServices],
      service: selectedServices.join(', '),
      taxId: taxId.trim(),
      customerName: customerName.trim(),
      cycleMonths: Math.max(0, Math.round(Number(cycleMonths) || 0)),
      packageName: packageName.trim(),
      feePreTax: feeVal,
      equipmentFee: Math.max(0, Number(equipmentFee) || 0),
      equipmentQty: Math.max(0, Math.round(Number(equipmentQty) || 0)),
      invoiceDate: parsedInvISO,
      invoiceNo: parsedInvISO ? invoiceNo.trim() : '',
      paymentDate: parsedPayISO,
      unitSalaryPct: Math.max(0, Number(unitSalaryPct) || 0),
      commissionPct: Math.max(0, Number(commissionPct) || 0),
      note: note.trim(),
      ...(attachments.length > 0 ? { attachments } : {}),
    };

    await onSave(payload, Boolean(editingRecord));
  };

  const hasValidInvoice = Boolean(invoiceDateISO);
  const hasValidPayment = Boolean(paymentDateISO);

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-start sm:items-center justify-center p-2.5 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full p-4 sm:p-6 border border-slate-200 my-2 sm:my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <FilePlus2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {editingRecord ? 'Chỉnh Sửa Thông Tin Hợp Đồng' : 'Thêm Công Việc / Hợp Đồng Mới'}
              </h3>
              <p className="text-xs text-slate-500">
                Tự động tính lương đơn giá, hoa hồng và theo dõi kỳ gia hạn hợp đồng
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* VNPT-Invoice XML / PDF Quick Reader */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <FileCode2 className="w-4 h-4 text-[#005aab] shrink-0" />
                  <span>Đọc nhanh từ Hóa đơn điện tử VNPT-Invoice (XML / PDF)</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tự động điền Số hóa đơn, Ngày xuất HĐ, MST, Tên khách hàng và Tiền trước thuế
                </p>
              </div>
              <div className="shrink-0">
                <input
                  ref={invoiceFileInputRef}
                  type="file"
                  accept=".xml,text/xml,application/xml,.pdf,application/pdf,image/*"
                  onChange={handleInvoiceFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={invoiceParsing}
                  onClick={() => invoiceFileInputRef.current?.click()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition border ${
                    invoiceParsing
                      ? 'bg-slate-200 text-slate-500 border-slate-300 cursor-wait'
                      : 'bg-white hover:bg-blue-50 text-[#005aab] border-blue-200 cursor-pointer'
                  }`}
                >
                  {invoiceParsing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Đang đọc hóa đơn...</span>
                    </>
                  ) : (
                    <>
                      <Upload className="w-3.5 h-3.5" />
                      <span>Chọn file .XML / .PDF</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            {appliedInvoiceInfo && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px]">
                <div className="text-emerald-900 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
                  <span className="font-bold text-emerald-700">
                    {appliedInvoiceInfo.sourceType === 'xml' ? 'XML chuẩn' : 'PDF trích xuất'}:
                  </span>
                  {appliedInvoiceInfo.invoiceNo && (
                    <span className="tabular-nums">
                      Số HĐ <strong>{appliedInvoiceInfo.invoiceNo}</strong>
                    </span>
                  )}
                  {appliedInvoiceInfo.invoiceDate && (
                    <span className="tabular-nums">
                      · Ngày <strong>{formatDateVN(appliedInvoiceInfo.invoiceDate)}</strong>
                    </span>
                  )}
                  {appliedInvoiceInfo.taxId && (
                    <span className="tabular-nums">
                      · MST <strong>{appliedInvoiceInfo.taxId}</strong>
                    </span>
                  )}
                  {appliedInvoiceInfo.feePreTax > 0 && (
                    <span className="tabular-nums">
                      · Trước thuế <strong>{formatVND(appliedInvoiceInfo.feePreTax)}</strong>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setAppliedInvoiceInfo(null)}
                  title="Ẩn thông báo hóa đơn"
                  className="text-emerald-700 hover:text-emerald-900 p-0.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Customer Directory Lookup */}
          <div
            ref={custDirWrapperRef}
            className="p-3 rounded-xl bg-blue-50/75 border border-blue-200/90 space-y-2 relative"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-blue-900 flex items-center gap-1.5">
                <Contact className="w-4 h-4 text-blue-600" />
                <span>Danh bạ khách hàng cũ — Tự động điền Tên & MST/CCCD</span>
              </label>
              {historyBadgeCount !== null && (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                  Khách quen • Đã có {historyBadgeCount} HĐ
                </span>
              )}
            </div>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={custDirSearch}
                onFocus={() => setCustDirOpen(true)}
                onChange={(e) => {
                  setCustDirSearch(e.target.value);
                  setCustDirOpen(true);
                }}
                placeholder="Gõ MST / CCCD hoặc Tên khách hàng đã lưu để tự động điền..."
                autoComplete="off"
                className="w-full pl-8 pr-8 py-2 rounded-xl border border-blue-200 bg-white text-xs"
              />
              {custDirSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setCustDirSearch('');
                    setCustDirOpen(false);
                    setHistoryBadgeCount(null);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}

              {custDirOpen && (
                <div className="absolute left-0 right-0 mt-1 bg-white rounded-xl shadow-2xl border border-slate-200 max-h-52 overflow-y-auto z-50 divide-y divide-slate-100">
                  {filteredDirectory.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-400 italic">
                      Chưa tìm thấy khách hàng cũ khớp "{custDirSearch.trim()}".
                    </div>
                  ) : (
                    filteredDirectory.map((c, idx) => (
                      <button
                        key={`${c.taxId}-${idx}`}
                        type="button"
                        onClick={() => handleSelectDirectoryItem(c)}
                        className="w-full px-3 py-2 text-left hover:bg-blue-50 transition flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {c.customerName || '(Chưa đặt tên)'}
                          </div>
                          <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
                            <span className="font-semibold tabular-nums text-blue-700">
                              {c.taxId || 'Không có MST'}
                            </span>
                            {c.lastServices.length > 0 && (
                              <span className="truncate">• {c.lastServices.join(', ')}</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {c.savedAttachments && c.savedAttachments.length > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                              {c.savedAttachments.length} ảnh
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-bold">
                            {c.contractCount > 0 ? `${c.contractCount} HĐ` : 'Danh mục'}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ngày tạo hợp đồng <span className="text-red-500">*</span>
              </label>
              <input
                type="date"
                required
                value={contractDate}
                onChange={(e) => setContractDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">
                  Loại dịch vụ (Bắt buộc chọn) <span className="text-red-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => onOpenCustomOption('service')}
                  className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-0.5 cursor-pointer"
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] bg-white text-left flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span
                    className={`truncate ${
                      selectedServices.length === 0 ? 'text-slate-400' : 'font-semibold text-slate-800'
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
                        placeholder="Gõ tên dịch vụ để tìm gợi ý..."
                        autoComplete="off"
                        className="w-full pl-8 pr-7 py-1.5 rounded-lg border border-slate-300 text-xs bg-slate-50"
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
                    <div className="max-h-48 overflow-y-auto space-y-0.5 pr-0.5">
                      {normalizedServicesList.filtered.length === 0 ? (
                        <div className="px-2.5 py-2 text-[11px] text-slate-400 italic">
                          Không có dịch vụ sẵn khớp "{normalizedServicesList.rawKw}".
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
                              className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg hover:bg-blue-50/70 cursor-pointer text-xs transition ${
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
                          className="w-full mt-1 flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold text-left cursor-pointer transition"
                        >
                          <PlusCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="truncate">+ Thêm & chọn ngay "{normalizedServicesList.rawKw}"</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-semibold text-slate-700">Trạng thái hồ sơ</label>
                <button
                  type="button"
                  onClick={() => onOpenCustomOption('docStatus')}
                  className="text-[11px] font-bold text-indigo-600 hover:underline flex items-center gap-0.5 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Thêm TT</span>
                </button>
              </div>
              <select
                value={docStatus}
                onChange={(e) => setDocStatus(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium bg-white"
              >
                {docStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mã thanh toán <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={paymentCode}
                onChange={(e) => setPaymentCode(e.target.value)}
                placeholder="VD: STG-LD/00287976"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mã thuê bao <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={subscriberCode}
                onChange={(e) => setSubscriberCode(e.target.value)}
                placeholder="VD: edu001orl"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                MST / Số CCCD (Tự điền tên KH)
              </label>
              <input
                type="text"
                value={taxId}
                onChange={(e) => {
                  setTaxId(e.target.value);
                  handleTaxIdLookup(e.target.value, false);
                }}
                onBlur={(e) => handleTaxIdLookup(e.target.value, true)}
                placeholder="VD: 1801234567"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tên khách hàng / Đơn vị <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Nhập đầy đủ tên công ty hoặc cá nhân"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Chu kỳ sử dụng (Tháng)</label>
              <input
                type="number"
                min={0}
                max={120}
                step={1}
                value={cycleMonths}
                onChange={(e) => setCycleMonths(e.target.value)}
                placeholder="VD: 12, 24, 36..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-semibold tabular-nums text-indigo-700"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Gói cước / Nội dung</label>
              <input
                type="text"
                value={packageName}
                onChange={(e) => setPackageName(e.target.value)}
                placeholder="VD: CA-3 năm, HDDT 500 số..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phí DV trước thuế (VNĐ) <span className="text-red-500">*</span>
              </label>
              <input
                ref={feePreTaxRef}
                type="number"
                required
                min={0.0001}
                step="any"
                value={feePreTax}
                onChange={(e) => setFeePreTax(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-semibold tabular-nums text-blue-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Phí thiết bị (VNĐ • Không tính lương/HH)
              </label>
              <input
                type="number"
                min={0}
                step="any"
                value={equipmentFee}
                onChange={(e) => setEquipmentFee(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-semibold tabular-nums text-purple-700"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Số lượng thiết bị</label>
              <input
                type="number"
                min={0}
                step={1}
                value={equipmentQty}
                onChange={(e) => setEquipmentQty(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-semibold tabular-nums text-slate-800"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ngày xuất hóa đơn (dd/mm/yyyy hoặc ddmmyyyy)
              </label>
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
                  }}
                  title="Nháy đúp chuột để điền ngày xuất hóa đơn hôm nay"
                  onBlur={() => validateInvoiceDate(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      validateInvoiceDate(true);
                    }
                  }}
                  placeholder="dd/mm/yyyy hoặc ddmmyyyy"
                  className="w-full pl-3 pr-8 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums bg-white"
                />
                <label className="absolute right-2 text-slate-400 hover:text-blue-600 cursor-pointer" title="Chọn nhanh trên lịch">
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Số hóa đơn (Khi đã có ngày xuất HĐ)
              </label>
              <input
                type="text"
                value={invoiceNo}
                disabled={!hasValidInvoice}
                onChange={(e) => setInvoiceNo(e.target.value)}
                placeholder="VD: 0001245"
                className={`w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums ${
                  hasValidInvoice ? 'bg-white' : 'bg-slate-100'
                }`}
              />
              <p className={`text-[11px] mt-1 ${hasValidInvoice ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                {hasValidInvoice
                  ? 'Đã có ngày xuất HĐ: cho phép nhập số hóa đơn.'
                  : 'Chưa có ngày xuất HĐ: khóa nhập số hóa đơn.'}
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ngày thanh toán (dd/mm/yyyy hoặc ddmmyyyy)
              </label>
              <div className="relative flex items-center">
                <input
                  ref={paymentDateRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={10}
                  value={paymentDateText}
                  onChange={(e) => setPaymentDateText(e.target.value)}
                  onBlur={() => validatePaymentDate(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      validatePaymentDate(true);
                    }
                  }}
                  placeholder="dd/mm/yyyy hoặc ddmmyyyy"
                  className="w-full pl-3 pr-8 py-2 rounded-xl border border-slate-300 text-[11px] font-medium tabular-nums bg-white"
                />
                <label className="absolute right-2 text-slate-400 hover:text-blue-600 cursor-pointer" title="Chọn nhanh trên lịch">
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                % Lương ĐG (Trên Phí DV khi có ngày HĐ)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={unitSalaryPct}
                onChange={(e) => setUnitSalaryPct(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-semibold tabular-nums"
              />
              <p className={`text-[11px] mt-1 ${hasValidInvoice ? 'text-indigo-700 font-medium' : 'text-slate-500'}`}>
                {hasValidInvoice
                  ? 'Đã có ngày hóa đơn: tính lương ĐG trên Phí DV (không tính phí thiết bị).'
                  : 'Chưa có ngày hóa đơn: vẫn lưu % ĐG, lương đơn giá tạm tính bằng 0 ₫.'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                % Hoa hồng (Trên Phí DV khi thanh toán)
              </label>
              <input
                type="number"
                min={0}
                max={100}
                step={0.5}
                value={commissionPct}
                onChange={(e) => setCommissionPct(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-semibold tabular-nums bg-white"
              />
              <p className={`text-[11px] mt-1 ${hasValidPayment ? 'text-emerald-700 font-medium' : 'text-slate-500'}`}>
                {hasValidPayment
                  ? 'Đã có ngày thanh toán: tính hoa hồng trên Phí DV (không tính phí thiết bị).'
                  : 'Chưa thanh toán: vẫn lưu % hoa hồng, tiền hoa hồng tạm tính bằng 0 ₫.'}
              </p>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Ghi chú hợp đồng</label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ghi chú thêm (nếu có)..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-[11px] font-medium"
              />
            </div>
          </div>

          <AttachmentsEditor
            attachments={attachments}
            allRecords={allRecords}
            currentRecordId={editingRecord?.id}
            defaultCustomerName={customerName}
            defaultTaxId={taxId}
            onExtractedCustomer={(info) => {
              if (info.customerName) setCustomerName(info.customerName);
              if (info.taxId) setTaxId(info.taxId);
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
                    await onLinkCustomer(payload);
                  }
                : undefined
            }
            onChange={setAttachments}
            showToast={showToast}
          />

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-md transition flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>Lưu Công Việc</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
