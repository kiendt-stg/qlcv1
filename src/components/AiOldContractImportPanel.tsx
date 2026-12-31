import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Contact,
  FilePlus2,
  FileText,
  FileUp,
  Loader2,
  Plus,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  ContractRecord,
  CustomerDirectoryItem,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import {
  DEFAULT_TAX_RATE_PCT,
  buildCustomerDirectory,
  computeTaxRatePctFromAmount,
  formatQtyVN,
  formatVND,
  getDefaultTaxRatePct,
  getTodayISODate,
  parseVnIntegerInput,
  resolveTaxRatePct,
} from '../utils/formatters';
import { parseOldContractDocumentWithAi } from '../utils/aiWorkspaceTools';

export interface OldContractImportDraft {
  documentType: string;
  fileName: string;
  summaryNote: string;
  customerMatchMode: 'NONE' | 'EXISTING' | 'NEW';
  existingContractCount: number;
  contractNumber: string;
  contractDate: string;
  acceptanceDate: string;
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
  paymentCode: string;
  subscriberCode: string;
  invoiceNo: string;
  invoiceDate: string;
  note: string;
  saveToCustomerDirectory: boolean;
}

interface AiOldContractImportPanelProps {
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  services: string[];
  onQuickAddService: (serviceName: string) => Promise<string | void> | string | void;
  onSaveCustomerOnly: (draft: OldContractImportDraft) => Promise<void>;
  onImportOldContractRecord: (
    draft: OldContractImportDraft,
    options: { openFullModal: boolean }
  ) => Promise<void>;
  showToast: (msg: string, type?: ToastType) => void;
}

function createEmptyImportDraft(): OldContractImportDraft {
  return {
    documentType: '',
    fileName: '',
    summaryNote: '',
    customerMatchMode: 'NONE',
    existingContractCount: 0,
    contractNumber: '',
    contractDate: getTodayISODate(),
    acceptanceDate: '',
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
    handoverContactPhone: '',
    handoverContactEmail: '',
    services: [],
    registrationType: 'NEW',
    packageName: '',
    cycleMonths: '12',
    serviceQty: '1',
    feePreTax: '',
    taxRatePct: String(getDefaultTaxRatePct()),
    serviceTaxOverride: '',
    equipmentFee: '0',
    equipmentQty: '0',
    paymentCode: '',
    subscriberCode: '',
    invoiceNo: '',
    invoiceDate: '',
    note: '',
    saveToCustomerDirectory: true,
  };
}

export const AiOldContractImportPanel: React.FC<AiOldContractImportPanelProps> = ({
  records,
  savedCustomers,
  services,
  onQuickAddService,
  onSaveCustomerOnly,
  onImportOldContractRecord,
  showToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsing, setParsing] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [importingRecord, setImportingRecord] = useState(false);
  const [unmatchedService, setUnmatchedService] = useState('');
  const [draft, setDraft] = useState<OldContractImportDraft>(() => createEmptyImportDraft());

  const customerDirectory = useMemo(
    () => buildCustomerDirectory(records, savedCustomers),
    [records, savedCustomers]
  );

  const findCustomerInDirectory = (
    taxIdRaw: string,
    nameRaw: string
  ): CustomerDirectoryItem | undefined => {
    const cleanTax = taxIdRaw.trim().toLowerCase();
    if (cleanTax) {
      const byTax = customerDirectory.find(
        (c) => c.taxId && c.taxId.trim().toLowerCase() === cleanTax
      );
      if (byTax) return byTax;
    }
    const cleanName = nameRaw.trim().toLowerCase();
    if (cleanName) {
      return customerDirectory.find(
        (c) => c.customerName && c.customerName.trim().toLowerCase() === cleanName
      );
    }
    return undefined;
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setParsing(true);
    try {
      const parsed = await parseOldContractDocumentWithAi({
        file,
        availableServices: services,
      });

      const matchedSvcs = parsed.services.filter((s) =>
        services.some((avail) => avail.toLowerCase() === s.toLowerCase())
      );
      const firstUnmatched =
        parsed.services.find(
          (s) => !services.some((avail) => avail.toLowerCase() === s.toLowerCase())
        ) || '';
      setUnmatchedService(firstUnmatched);

      const dirMatch = findCustomerInDirectory(parsed.taxId, parsed.customerName);
      const mergedServices =
        matchedSvcs.length > 0 ? matchedSvcs : parsed.services.slice(0, 2);

      const noteSegments = [
        parsed.note,
        parsed.acceptanceDate && parsed.acceptanceDate !== parsed.contractDate
          ? `Nghiệm thu ngày ${parsed.acceptanceDate}`
          : '',
      ].filter(Boolean);

      setDraft({
        documentType: parsed.documentType || 'Hợp đồng / Biên bản',
        fileName: file.name,
        summaryNote: parsed.summaryNote || '',
        customerMatchMode: dirMatch ? 'EXISTING' : 'NEW',
        existingContractCount: dirMatch?.contractCount || 0,
        contractNumber: parsed.contractNumber || '',
        contractDate: parsed.contractDate || parsed.acceptanceDate || getTodayISODate(),
        acceptanceDate: parsed.acceptanceDate || '',
        taxId: parsed.taxId || dirMatch?.taxId || '',
        customerName: parsed.customerName || dirMatch?.customerName || '',
        customerAddress: parsed.customerAddress || dirMatch?.customerAddress || '',
        representativeName: parsed.representativeName || dirMatch?.representativeName || '',
        representativeTitle: parsed.representativeTitle || dirMatch?.representativeTitle || '',
        representativeIdCard: parsed.representativeIdCard || dirMatch?.representativeIdCard || '',
        representativeIdDate: parsed.representativeIdDate || dirMatch?.representativeIdDate || '',
        representativeIdPlace: parsed.representativeIdPlace || dirMatch?.representativeIdPlace || '',
        customerPhone: parsed.phone || dirMatch?.customerPhone || '',
        customerEmail: parsed.email || dirMatch?.customerEmail || '',
        customerCategory: dirMatch?.customerCategory || 'INDIVIDUAL_IN_ORG',
        handoverContactName:
          parsed.handoverContactName || dirMatch?.handoverContactName || '',
        handoverContactTitle:
          parsed.handoverContactTitle || dirMatch?.handoverContactTitle || '',
        handoverContactIdCard:
          parsed.handoverContactIdCard || dirMatch?.handoverContactIdCard || '',
        handoverContactPhone:
          parsed.handoverContactPhone || dirMatch?.handoverContactPhone || '',
        handoverContactEmail:
          parsed.handoverContactEmail || dirMatch?.handoverContactEmail || '',
        services: mergedServices,
        registrationType: parsed.registrationType || 'NEW',
        packageName: parsed.packageName || '',
        cycleMonths: String(parsed.cycleMonths > 0 ? parsed.cycleMonths : 12),
        serviceQty: String(parsed.serviceQty > 0 ? parsed.serviceQty : 1),
        feePreTax: parsed.feePreTax > 0 ? String(parsed.feePreTax) : '',
        taxRatePct: String(getDefaultTaxRatePct(parsed.contractDate || parsed.invoiceDate || getTodayISODate())),
        serviceTaxOverride: '',
        equipmentFee: parsed.equipmentFee > 0 ? String(parsed.equipmentFee) : '0',
        equipmentQty: parsed.equipmentQty > 0 ? String(parsed.equipmentQty) : '0',
        paymentCode: parsed.paymentCode || '',
        subscriberCode: parsed.subscriberCode || '',
        invoiceNo: parsed.invoiceNo || '',
        invoiceDate: parsed.invoiceDate || '',
        note: noteSegments.join(' • '),
        saveToCustomerDirectory: true,
      });

      showToast(
        `AI đã bóc tách xong "${file.name}" (${parsed.documentType || 'Hồ sơ'}).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể đọc file hợp đồng / biên bản.',
        'error'
      );
    } finally {
      setParsing(false);
    }
  };

  const toggleService = (svc: string) => {
    setDraft((prev) => ({
      ...prev,
      services: prev.services.includes(svc)
        ? prev.services.filter((s) => s !== svc)
        : [...prev.services, svc],
    }));
  };

  const feeNum = Math.max(0, Number(draft.feePreTax) || 0);
  const svcQtyNum = parseVnIntegerInput(draft.serviceQty, 1, 1);
  const subtotalPreTax = Math.round(feeNum * svcQtyNum);
  const equipNum = Math.max(0, Number(draft.equipmentFee) || 0);

  return (
    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
      {/* LEFT: Upload Old Contract / Acceptance Minutes */}
      <div className="lg:col-span-4 flex flex-col gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <FileUp className="w-4 h-4 text-[#005aab]" />
              <span>Tải hợp đồng cũ / Biên bản nghiệm thu</span>
            </span>
            {draft.fileName && (
              <button
                type="button"
                onClick={() => {
                  setDraft(createEmptyImportDraft());
                  setUnmatchedService('');
                }}
                className="text-xs font-semibold text-slate-500 hover:text-rose-600 inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa</span>
              </button>
            )}
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Hỗ trợ file <strong>Word (.docx / .doc)</strong>, <strong>PDF</strong> hoặc <strong>Ảnh chụp</strong> hợp đồng đã ký, biên bản nghiệm thu, phụ lục gia hạn để trích xuất ngược mã thuê bao, mã thanh toán, thông tin Bên A &amp; đầu mối.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            accept=".docx,.doc,.pdf,image/*"
            onChange={(e) => void handleFileSelected(e)}
            className="hidden"
          />

          <button
            type="button"
            disabled={parsing}
            onClick={() => fileInputRef.current?.click()}
            className="w-full h-11 rounded-xl bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {parsing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI đang đọc &amp; bóc tách tài liệu...</span>
              </>
            ) : (
              <>
                <FileText className="w-4 h-4" />
                <span>Chọn file Hợp đồng / Biên bản</span>
              </>
            )}
          </button>

          {draft.fileName && (
            <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs space-y-1">
              <div className="font-semibold text-slate-900 truncate">{draft.fileName}</div>
              <div className="text-[11px] text-slate-500 flex items-center gap-1.5">
                <span>Loại: {draft.documentType || 'Hồ sơ'}</span>
                {draft.acceptanceDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">Nghiệm thu: {draft.acceptanceDate}</span>
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {draft.summaryNote && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/70 p-3.5 text-xs text-slate-800 space-y-1">
            <div className="font-bold text-[#005aab]">Tóm tắt hồ sơ vừa đọc</div>
            <p className="leading-relaxed">{draft.summaryNote}</p>
          </div>
        )}
      </div>

      {/* RIGHT: Editable Extracted Form & Import Actions */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {draft.customerMatchMode === 'EXISTING' && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-center gap-2 text-xs text-emerald-900">
            <UserCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              <strong>Khách hàng đã có trong Danh bạ</strong> ({draft.existingContractCount} hợp đồng trước đó) — Đã tự đối chiếu và điền bổ sung các trường còn thiếu.
            </span>
          </div>
        )}
        {draft.customerMatchMode === 'NEW' && (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 flex items-center gap-2 text-xs text-blue-900">
            <UserPlus className="w-4 h-4 text-[#005aab] shrink-0" />
            <span>
              <strong>Khách hàng mới từ hồ sơ cũ</strong> — Có thể lưu trực tiếp vào Danh bạ KH và/hoặc nhập vào Bảng công việc.
            </span>
          </div>
        )}

        {/* Customer & Codes */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Contact className="w-4 h-4 text-[#005aab]" />
            <span>Thông tin Bên A &amp; Mã đối soát VNPT</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mã số thuế / CCCD
              </label>
              <input
                type="text"
                value={draft.taxId}
                onChange={(e) => setDraft((prev) => ({ ...prev, taxId: e.target.value }))}
                placeholder="180xxxxxxx"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mã thuê bao (Account)
              </label>
              <input
                type="text"
                value={draft.subscriberCode}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, subscriberCode: e.target.value }))
                }
                placeholder="VD: cto_ctyabc"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mã thanh toán
              </label>
              <input
                type="text"
                value={draft.paymentCode}
                onChange={(e) => setDraft((prev) => ({ ...prev, paymentCode: e.target.value }))}
                placeholder="VD: CTO0012345"
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tên đơn vị / Khách hàng (Bên A)
              </label>
              <input
                type="text"
                value={draft.customerName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customerName: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Số hợp đồng cũ
              </label>
              <input
                type="text"
                value={draft.contractNumber}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, contractNumber: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Địa chỉ
            </label>
            <input
              type="text"
              value={draft.customerAddress}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, customerAddress: e.target.value }))
              }
              className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Người đại diện
              </label>
              <input
                type="text"
                value={draft.representativeName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, representativeName: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Chức danh
              </label>
              <input
                type="text"
                value={draft.representativeTitle}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, representativeTitle: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                CCCD đại diện
              </label>
              <input
                type="text"
                value={draft.representativeIdCard}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, representativeIdCard: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-mono focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                SĐT đơn vị
              </label>
              <input
                type="text"
                value={draft.customerPhone}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customerPhone: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Email
              </label>
              <input
                type="text"
                value={draft.customerEmail}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, customerEmail: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Đầu mối bàn giao
              </label>
              <input
                type="text"
                value={draft.handoverContactName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, handoverContactName: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                SĐT đầu mối
              </label>
              <input
                type="text"
                value={draft.handoverContactPhone}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, handoverContactPhone: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>
        </div>

        {/* Service, Package & Finance */}
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              Dịch vụ, gói cước &amp; giá trị trên hợp đồng cũ
            </span>
            {unmatchedService &&
              !services.some((s) => s.toLowerCase() === unmatchedService.toLowerCase()) && (
                <button
                  type="button"
                  onClick={async () => {
                    const candidate = unmatchedService.trim();
                    if (!candidate) return;
                    const saved = await onQuickAddService(candidate);
                    const finalName =
                      typeof saved === 'string' && saved.trim() ? saved.trim() : candidate;
                    setDraft((prev) => ({
                      ...prev,
                      services: prev.services.includes(finalName)
                        ? prev.services
                        : [...prev.services, finalName],
                    }));
                    setUnmatchedService('');
                  }}
                  className="text-xs font-semibold text-[#005aab] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm dịch vụ "{unmatchedService}"</span>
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
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition cursor-pointer ${
                    selected
                      ? 'bg-[#005aab] text-white border-[#005aab]'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {svc}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tên gói cước
              </label>
              <input
                type="text"
                value={draft.packageName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, packageName: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Ngày ký / lập HĐ
              </label>
              <input
                type="date"
                value={draft.contractDate}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, contractDate: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Chu kỳ (tháng)
              </label>
              <input
                type="number"
                min={0}
                value={draft.cycleMonths}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, cycleMonths: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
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
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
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
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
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
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-bold text-amber-700 tabular-nums focus:outline-none focus:border-[#005aab]"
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
                  draft.serviceTaxOverride.trim() !== ''
                    ? draft.serviceTaxOverride
                    : formatQtyVN(
                        Math.round(
                          subtotalPreTax *
                            (1 + resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT) / 100)
                        ) - subtotalPreTax
                      )
                }
                onFocus={(e) => {
                  if (draft.serviceTaxOverride.trim() === '') {
                    const autoTax =
                      Math.round(
                        subtotalPreTax *
                          (1 + resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT) / 100)
                      ) - subtotalPreTax;
                    setDraft((prev) => ({
                      ...prev,
                      serviceTaxOverride: formatQtyVN(autoTax),
                    }));
                  }
                  e.currentTarget.select();
                }}
                onChange={(e) => {
                  const raw = e.target.value;
                  setDraft((prev) => {
                    const curRate = resolveTaxRatePct(prev.taxRatePct, DEFAULT_TAX_RATE_PCT);
                    const amt = parseVnIntegerInput(raw, -1, 0);
                    const nextPct =
                      raw.trim() !== '' && subtotalPreTax > 0 && amt >= 0
                        ? String(computeTaxRatePctFromAmount(amt, subtotalPreTax, curRate))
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
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 text-right tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Phí thiết bị
              </label>
              <input
                type="number"
                min={0}
                value={draft.equipmentFee}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, equipmentFee: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Số hóa đơn (nếu có)
              </label>
              <input
                type="text"
                value={draft.invoiceNo}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, invoiceNo: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Ngày hóa đơn
              </label>
              <input
                type="date"
                value={draft.invoiceDate}
                title="Nháy đúp chuột để điền ngày xuất hóa đơn hôm nay"
                onDoubleClick={() => {
                  const now = new Date();
                  const y = now.getFullYear();
                  const m = String(now.getMonth() + 1).padStart(2, '0');
                  const d = String(now.getDate()).padStart(2, '0');
                  const todayIso = `${y}-${m}-${d}`;
                  setDraft((prev) => ({ ...prev, invoiceDate: todayIso }));
                  showToast(`Đã điền ngày hóa đơn hôm nay (${d}/${m}/${y}).`, 'success');
                }}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, invoiceDate: e.target.value }))
                }
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 text-xs tabular-nums focus:outline-none focus:border-[#005aab]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-600">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.saveToCustomerDirectory}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, saveToCustomerDirectory: e.target.checked }))
                }
                className="rounded border-slate-300 text-[#005aab]"
              />
              <span>Đồng thời lưu / cập nhật thông tin vào Danh bạ khách hàng</span>
            </label>
            <span className="font-semibold text-slate-900 tabular-nums">
              Đơn giá trước thuế: {formatVND(subtotalPreTax)} · Tổng sau VAT ({resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT)}%):{' '}
              {formatVND(
                (() => {
                  const rate = resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT);
                  const svcTax =
                    draft.serviceTaxOverride.trim() !== ''
                      ? parseVnIntegerInput(draft.serviceTaxOverride, 0, 0)
                      : Math.round(subtotalPreTax * (1 + rate / 100)) - subtotalPreTax;
                  const equipAfter = Math.round(equipNum * (1 + rate / 100));
                  return subtotalPreTax + svcTax + equipAfter;
                })()
              )}
            </span>
          </div>
        </div>

        {/* Bottom Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={savingCustomer}
            onClick={async () => {
              setSavingCustomer(true);
              try {
                await onSaveCustomerOnly(draft);
              } finally {
                setSavingCustomer(false);
              }
            }}
            className="h-10 px-4 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {savingCustomer ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            )}
            <span>Chỉ lưu Danh bạ KH</span>
          </button>

          <button
            type="button"
            onClick={() => void onImportOldContractRecord(draft, { openFullModal: true })}
            className="h-10 px-4 rounded-xl bg-white hover:bg-blue-50 border border-[#005aab]/40 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Mở Form chi tiết</span>
          </button>

          <button
            type="button"
            disabled={importingRecord}
            onClick={async () => {
              setImportingRecord(true);
              try {
                await onImportOldContractRecord(draft, { openFullModal: false });
              } finally {
                setImportingRecord(false);
              }
            }}
            className="h-10 px-4 rounded-xl bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {importingRecord ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FilePlus2 className="w-4 h-4" />
            )}
            <span>Nhập vào Bảng công việc</span>
          </button>
        </div>
      </div>
    </div>
  );
};
