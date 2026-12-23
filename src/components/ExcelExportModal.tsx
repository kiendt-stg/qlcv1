import React, { useMemo, useState } from 'react';
import type * as XLSXTypes from 'xlsx';
import {
  Download,
  FileSpreadsheet,
  Layers,
  Table2,
  X,
} from 'lucide-react';
import {
  ContractRecord,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  getTodayISODate,
  parseRecordServices,
} from '../utils/formatters';
import { GeneratedContractMeta } from '../utils/generatedContractStore';

export type ExcelExportMode = 'SUMMARY' | 'BY_SERVICE';

interface ExcelExportModalProps {
  open: boolean;
  onClose: () => void;
  allRecords: ContractRecord[];
  filteredRecords: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  generatedContracts: GeneratedContractMeta[];
  services: string[];
  selectedPeriod: string;
  showToast: (msg: string, type?: ToastType) => void;
}

function normalizeLookupKey(val?: string): string {
  return String(val || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function sanitizeSheetName(rawName: string, usedNames: Set<string>): string {
  const cleaned = String(rawName || 'DichVu')
    .replace(/[:\\/?*[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = (cleaned || 'DichVu').slice(0, 31);
  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }
  let idx = 2;
  while (idx < 100) {
    const suffix = ` (${idx})`;
    const candidate = `${base.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    idx += 1;
  }
  const fallback = `Sheet_${usedNames.size + 1}`;
  usedNames.add(fallback);
  return fallback;
}

function applyReadableColWidths(ws: XLSXTypes.WorkSheet, rows: Record<string, unknown>[]): void {
  if (!rows.length) return;
  const keys = Object.keys(rows[0]);
  ws['!cols'] = keys.map((key) => {
    let maxLen = key.length;
    for (let i = 0; i < Math.min(rows.length, 200); i += 1) {
      const val = rows[i][key];
      const len = val !== undefined && val !== null ? String(val).length : 0;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(46, Math.max(11, maxLen + 3)) };
  });
}

export const ExcelExportModal: React.FC<ExcelExportModalProps> = ({
  open,
  onClose,
  allRecords,
  filteredRecords,
  savedCustomers,
  generatedContracts,
  services,
  selectedPeriod,
  showToast,
}) => {
  const [mode, setMode] = useState<ExcelExportMode>('BY_SERVICE');
  const [selectedServiceScope, setSelectedServiceScope] = useState<string>('ALL_SEPARATE');
  const [dataScope, setDataScope] = useState<'FILTERED' | 'ALL'>('ALL');
  const [includePendingDrafts, setIncludePendingDrafts] = useState<boolean>(true);

  const availableServices = useMemo(() => {
    const set = new Set<string>();
    services.forEach((s) => {
      if (s && s.trim()) set.add(s.trim());
    });
    allRecords.forEach((rec) => {
      parseRecordServices(rec).forEach((s) => {
        if (s && s.trim()) set.add(s.trim());
      });
    });
    generatedContracts.forEach((gc) => {
      String(gc.serviceName || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .forEach((s) => set.add(s));
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [services, allRecords, generatedContracts]);

  const savedCustomerMaps = useMemo(() => {
    const byTax = new Map<string, SavedCustomerEntry>();
    const byName = new Map<string, SavedCustomerEntry>();
    savedCustomers.forEach((c) => {
      const taxKey = normalizeLookupKey(c.taxId);
      const nameKey = normalizeLookupKey(c.customerName);
      if (taxKey) byTax.set(taxKey, c);
      if (nameKey) byName.set(nameKey, c);
    });
    return { byTax, byName };
  }, [savedCustomers]);

  const generatedByRecordId = useMemo(() => {
    const map = new Map<string, GeneratedContractMeta>();
    generatedContracts.forEach((gc) => {
      if (gc.recordId && !map.has(gc.recordId)) {
        map.set(gc.recordId, gc);
      }
    });
    return map;
  }, [generatedContracts]);

  if (!open) return null;

  const sourceRecords = dataScope === 'FILTERED' ? filteredRecords : allRecords;

  const handleExportSummary = async () => {
    const XLSX = await import('xlsx');
    const rows = sourceRecords.map((rec, i) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      const linkedGen = generatedByRecordId.get(rec.id);
      return {
        STT: i + 1,
        'Ngày tạo HĐ': formatDateVN(rec.contractDate),
        'Mã hợp đồng': rec.contractNumber || linkedGen?.contractNumber || '',
        'Trạng thái hồ sơ': rec.docStatus || '',
        'Mã thanh toán': rec.paymentCode,
        'Mã thuê bao': rec.subscriberCode,
        'Loại dịch vụ': parseRecordServices(rec).join(', '),
        'MST / CCCD': rec.taxId || '',
        'Tên khách hàng': rec.customerName,
        'Gói cước': rec.packageName || '',
        'Phí DV trước thuế': m.unitFeePreTax,
        'SL dịch vụ': m.serviceQty,
        'Đơn giá trước thuế': m.feePreTax,
        'Thuế (%)': m.taxRatePct,
        'Tiền thuế': m.serviceTaxAmount,
        'Tổng tiền sau thuế': m.serviceAfterTax,
        'Phí thiết bị': m.equipFeePreTax,
        'SL thiết bị': m.equipQty,
        'Ngày xuất HĐ': rec.invoiceDate ? formatDateVN(rec.invoiceDate) : '',
        'Số hóa đơn': rec.invoiceNo || '',
        'Ngày thanh toán': rec.paymentDate ? formatDateVN(rec.paymentDate) : '',
        '% Lương ĐG': m.unitSalaryPct,
        'Lương đơn giá': m.unitSalaryAmount,
        '% Hoa hồng': m.commissionPct,
        'Hoa hồng': m.commissionAmount,
        'Ghi chú': rec.note || '',
      };
    });

    if (rows.length === 0) {
      showToast('Không có dữ liệu hợp đồng để xuất Excel.', 'warning');
      return;
    }

    const ws = XLSX.utils.json_to_sheet(rows);
    applyReadableColWidths(ws, rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CongViecVNPT');
    XLSX.writeFile(
      wb,
      `VNPT_CongViec_${dataScope === 'FILTERED' && selectedPeriod !== 'ALL' ? selectedPeriod : 'TatCa'}.xlsx`
    );
    showToast(`Đã xuất bảng kê tổng hợp (${rows.length} dòng) ra Excel!`, 'success');
    onClose();
  };

  const buildRegistryRow = (
    stt: number,
    serviceName: string,
    input: {
      installDate: string;
      customerName: string;
      taxId?: string;
      customerAddress?: string;
      contractNumber?: string;
      paymentCode?: string;
      subscriberCode?: string;
      packageName?: string;
      cycleMonths?: number;
      representativeName?: string;
      representativeTitle?: string;
      representativeIdCard?: string;
      representativeIdDate?: string;
      representativeIdPlace?: string;
      customerPhone?: string;
      customerEmail?: string;
      handoverContactName?: string;
      handoverContactTitle?: string;
      handoverContactPhone?: string;
      handoverContactEmail?: string;
      handoverContactIdCard?: string;
      handoverContactIdDate?: string;
      statusText: string;
      note?: string;
    }
  ): Record<string, unknown> => {
    const cust =
      savedCustomerMaps.byTax.get(normalizeLookupKey(input.taxId)) ||
      savedCustomerMaps.byName.get(normalizeLookupKey(input.customerName));

    const repIdDate = input.representativeIdDate || cust?.representativeIdDate || '';
    const handoverIdDate =
      input.handoverContactIdDate || cust?.handoverContactIdDate || '';

    return {
      STT: stt,
      'Dịch vụ': serviceName,
      'Ngày lắp / Ngày HĐ': input.installDate ? formatDateVN(input.installDate) : '',
      'Đơn vị / Khách hàng': input.customerName || '',
      'MST / CCCD': input.taxId || cust?.taxId || '',
      'Địa chỉ đơn vị': input.customerAddress || cust?.customerAddress || '',
      'Mã hợp đồng': input.contractNumber || '',
      'Mã thanh toán': input.paymentCode || '',
      'Mã thuê bao': input.subscriberCode || '',
      'Gói cước': input.packageName || '',
      'Chu kỳ (Tháng)': input.cycleMonths && input.cycleMonths > 0 ? input.cycleMonths : '',
      'Người đại diện': input.representativeName || cust?.representativeName || '',
      'Chức vụ ĐD': input.representativeTitle || cust?.representativeTitle || '',
      'CCCD người đại diện':
        input.representativeIdCard || cust?.representativeIdCard || '',
      'Ngày cấp CCCD ĐD': repIdDate ? formatDateVN(repIdDate) : '',
      'Nơi cấp CCCD ĐD':
        input.representativeIdPlace || cust?.representativeIdPlace || '',
      'SĐT đơn vị / ĐD': input.customerPhone || cust?.customerPhone || '',
      'Email đơn vị / ĐD': input.customerEmail || cust?.customerEmail || '',
      'Đầu mối tiếp nhận':
        input.handoverContactName || cust?.handoverContactName || '',
      'Chức vụ đầu mối':
        input.handoverContactTitle || cust?.handoverContactTitle || '',
      'SĐT đầu mối':
        input.handoverContactPhone || cust?.handoverContactPhone || '',
      'Email đầu mối':
        input.handoverContactEmail || cust?.handoverContactEmail || '',
      'CCCD đầu mối':
        input.handoverContactIdCard || cust?.handoverContactIdCard || '',
      'Ngày cấp CCCD đầu mối': handoverIdDate ? formatDateVN(handoverIdDate) : '',
      'Trạng thái lưu': input.statusText,
      'Ghi chú': input.note || '',
    };
  };

  const handleExportByService = async () => {
    const XLSX = await import('xlsx');
    type ServiceEntry = {
      serviceName: string;
      sortDate: string;
      rowBuilder: (stt: number) => Record<string, unknown>;
    };

    const groupedByService = new Map<string, ServiceEntry[]>();
    const addEntry = (svc: string, entry: ServiceEntry) => {
      const key = svc.trim() || 'Chưa phân loại';
      const list = groupedByService.get(key) || [];
      list.push(entry);
      groupedByService.set(key, list);
    };

    sourceRecords.forEach((rec) => {
      const svcs = parseRecordServices(rec);
      const list = svcs.length > 0 ? svcs : ['Chưa phân loại'];
      const linkedGen = generatedByRecordId.get(rec.id);
      const resolvedContractNo = rec.contractNumber || linkedGen?.contractNumber || '';

      list.forEach((svc) => {
        addEntry(svc, {
          serviceName: svc,
          sortDate: rec.contractDate || '',
          rowBuilder: (stt) =>
            buildRegistryRow(stt, svc, {
              installDate: rec.contractDate,
              customerName: rec.customerName,
              taxId: rec.taxId,
              customerAddress: rec.customerAddress,
              contractNumber: resolvedContractNo,
              paymentCode: rec.paymentCode,
              subscriberCode: rec.subscriberCode,
              packageName: rec.packageName,
              cycleMonths: rec.cycleMonths,
              representativeName: rec.representativeName,
              representativeTitle: rec.representativeTitle,
              representativeIdCard: rec.representativeIdCard,
              representativeIdDate: rec.representativeIdDate,
              representativeIdPlace: rec.representativeIdPlace,
              customerPhone: rec.customerPhone,
              customerEmail: rec.customerEmail,
              handoverContactName: rec.handoverContactName,
              handoverContactTitle: rec.handoverContactTitle,
              handoverContactPhone: rec.handoverContactPhone,
              handoverContactEmail: rec.handoverContactEmail,
              handoverContactIdCard: rec.handoverContactIdCard,
              handoverContactIdDate: rec.handoverContactIdDate,
              statusText: 'Đã lưu công việc',
              note: rec.note,
            }),
        });
      });
    });

    if (includePendingDrafts) {
      generatedContracts
        .filter((gc) => gc.isPreSignDraft && !gc.convertedRecordId)
        .forEach((gc) => {
          const snap = gc.draftSnapshot;
          const rawSvcs =
            snap?.services && snap.services.length > 0
              ? snap.services
              : String(gc.serviceName || '')
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
          const list = rawSvcs.length > 0 ? rawSvcs : ['Chưa phân loại'];

          list.forEach((svc) => {
            addEntry(svc, {
              serviceName: svc,
              sortDate: gc.contractDateISO || '',
              rowBuilder: (stt) =>
                buildRegistryRow(stt, svc, {
                  installDate: gc.contractDateISO,
                  customerName: gc.customerName,
                  taxId: gc.taxId,
                  customerAddress: snap?.customerAddress,
                  contractNumber: gc.contractNumber,
                  packageName: snap?.packageName || gc.packageName,
                  cycleMonths: snap?.cycleMonths,
                  representativeName: snap?.representativeName,
                  representativeTitle: snap?.representativeTitle,
                  representativeIdCard: snap?.representativeIdCard,
                  representativeIdDate: snap?.representativeIdDate,
                  representativeIdPlace: snap?.representativeIdPlace,
                  customerPhone: snap?.customerPhone,
                  customerEmail: snap?.customerEmail,
                  handoverContactName: snap?.handoverContactName,
                  handoverContactTitle: snap?.handoverContactTitle,
                  handoverContactPhone: snap?.handoverContactPhone,
                  handoverContactEmail: snap?.handoverContactEmail,
                  handoverContactIdCard: snap?.handoverContactIdCard,
                  handoverContactIdDate: snap?.handoverContactIdDate,
                  statusText: 'Đi ký trước (Chờ chốt)',
                  note: gc.displayName ? `Hồ sơ: ${gc.displayName}` : '',
                }),
            });
          });
        });
    }

    const wb = XLSX.utils.book_new();
    const usedSheetNames = new Set<string>();
    let totalExportedRows = 0;

    if (selectedServiceScope === 'ALL_SEPARATE') {
      const sortedServiceKeys = Array.from(groupedByService.keys()).sort((a, b) =>
        a.localeCompare(b, 'vi')
      );

      const allCombinedRows: Record<string, unknown>[] = [];
      sortedServiceKeys.forEach((svcKey) => {
        const entries = (groupedByService.get(svcKey) || [])
          .slice()
          .sort((a, b) => a.sortDate.localeCompare(b.sortDate));
        entries.forEach((entry) => {
          allCombinedRows.push(entry.rowBuilder(allCombinedRows.length + 1));
        });
      });

      if (allCombinedRows.length === 0) {
        showToast('Chưa có dữ liệu dịch vụ nào để xuất Sổ lưu trữ Mã hợp đồng.', 'warning');
        return;
      }

      const summarySheetName = sanitizeSheetName('TongHop_MaHD', usedSheetNames);
      const summaryWs = XLSX.utils.json_to_sheet(allCombinedRows);
      applyReadableColWidths(summaryWs, allCombinedRows);
      XLSX.utils.book_append_sheet(wb, summaryWs, summarySheetName);

      sortedServiceKeys.forEach((svcKey) => {
        const entries = (groupedByService.get(svcKey) || [])
          .slice()
          .sort((a, b) => a.sortDate.localeCompare(b.sortDate));
        if (!entries.length) return;
        const rows = entries.map((entry, idx) => entry.rowBuilder(idx + 1));
        totalExportedRows += rows.length;
        const sheetName = sanitizeSheetName(svcKey, usedSheetNames);
        const ws = XLSX.utils.json_to_sheet(rows);
        applyReadableColWidths(ws, rows);
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      });

      XLSX.writeFile(wb, `VNPT_SoLuuTru_MaHopDong_TungDichVu_${getTodayISODate()}.xlsx`);
      showToast(
        `Đã xuất Sổ lưu trữ Mã hợp đồng gồm ${sortedServiceKeys.length} sheet dịch vụ (${totalExportedRows} dòng)!`,
        'success'
      );
      onClose();
      return;
    }

    // Specific single service selected
    const matchedEntries = (groupedByService.get(selectedServiceScope) || [])
      .slice()
      .sort((a, b) => a.sortDate.localeCompare(b.sortDate));

    if (matchedEntries.length === 0) {
      showToast(
        `Không có hợp đồng nào thuộc dịch vụ "${selectedServiceScope}".`,
        'warning'
      );
      return;
    }

    const singleRows = matchedEntries.map((entry, idx) => entry.rowBuilder(idx + 1));
    const singleWs = XLSX.utils.json_to_sheet(singleRows);
    applyReadableColWidths(singleWs, singleRows);
    XLSX.utils.book_append_sheet(
      wb,
      singleWs,
      sanitizeSheetName(selectedServiceScope, usedSheetNames)
    );

    const safeFileTag = selectedServiceScope
      .replace(/[^\p{L}\p{N}_-]+/gu, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40);
    XLSX.writeFile(
      wb,
      `VNPT_MaHopDong_${safeFileTag || 'DichVu'}_${getTodayISODate()}.xlsx`
    );
    showToast(
      `Đã xuất Sổ lưu trữ dịch vụ "${selectedServiceScope}" (${singleRows.length} hợp đồng)!`,
      'success'
    );
    onClose();
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-xl w-full p-5 sm:p-6 border border-slate-200 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Xuất Dữ Liệu Ra Excel (.xlsx)
              </h3>
              <p className="text-xs text-slate-500">
                Chọn xuất bảng kê công việc hoặc sổ lưu trữ mã hợp đồng từng dịch vụ
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Export Type Switcher */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setMode('BY_SERVICE')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer space-y-1 ${
              mode === 'BY_SERVICE'
                ? 'bg-blue-50/90 border-[#005aab] ring-1 ring-[#005aab]'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <Layers
                className={`w-4 h-4 shrink-0 ${
                  mode === 'BY_SERVICE' ? 'text-[#005aab]' : 'text-slate-500'
                }`}
              />
              <span className="text-xs font-bold text-slate-900">
                Theo từng dịch vụ (Lưu mã HĐ)
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-snug">
              Gồm Ngày lắp, Đơn vị, Mã hợp đồng, thông tin Người đại diện &amp; Đầu mối bàn giao.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setMode('SUMMARY')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer space-y-1 ${
              mode === 'SUMMARY'
                ? 'bg-blue-50/90 border-[#005aab] ring-1 ring-[#005aab]'
                : 'bg-white border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <Table2
                className={`w-4 h-4 shrink-0 ${
                  mode === 'SUMMARY' ? 'text-[#005aab]' : 'text-slate-500'
                }`}
              />
              <span className="text-xs font-bold text-slate-900">
                Bảng kê công việc &amp; lương
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-snug">
              Xuất bảng kê tổng hợp doanh thu, hóa đơn, thanh toán, lương ĐG và hoa hồng.
            </p>
          </button>
        </div>

        {/* Scope & Options */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
          {mode === 'BY_SERVICE' && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chọn dịch vụ xuất Sổ lưu trữ Mã hợp đồng
              </label>
              <select
                value={selectedServiceScope}
                onChange={(e) => setSelectedServiceScope(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800"
              >
                <option value="ALL_SEPARATE">
                  Tất cả dịch vụ (Mỗi dịch vụ 1 Sheet riêng + Sheet Tổng hợp)
                </option>
                {availableServices.map((svc) => (
                  <option key={svc} value={svc}>
                    Chỉ xuất dịch vụ: {svc}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Phạm vi dữ liệu
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setDataScope('ALL')}
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                  dataScope === 'ALL'
                    ? 'bg-white border-[#005aab] text-[#005aab] shadow-2xs'
                    : 'bg-white/70 border-slate-200 text-slate-600'
                }`}
              >
                Tất cả hợp đồng ({allRecords.length})
              </button>
              <button
                type="button"
                onClick={() => setDataScope('FILTERED')}
                className={`h-8 px-2.5 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                  dataScope === 'FILTERED'
                    ? 'bg-white border-[#005aab] text-[#005aab] shadow-2xs'
                    : 'bg-white/70 border-slate-200 text-slate-600'
                }`}
              >
                Theo bộ lọc đang xem ({filteredRecords.length})
              </button>
            </div>
          </div>

          {mode === 'BY_SERVICE' && (
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-0.5">
              <input
                type="checkbox"
                checked={includePendingDrafts}
                onChange={(e) => setIncludePendingDrafts(e.target.checked)}
                className="w-3.5 h-3.5 rounded text-[#005aab]"
              />
              <span>
                Bao gồm cả hợp đồng đã xuất đi ký trước chưa chốt (để không sót mã hợp đồng)
              </span>
            </label>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Hủy
          </button>
          <button
            type="button"
            onClick={() =>
              mode === 'BY_SERVICE' ? handleExportByService() : handleExportSummary()
            }
            className="h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>
              {mode === 'BY_SERVICE'
                ? 'Xuất Excel Sổ Mã HĐ'
                : 'Xuất Excel Bảng kê'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
