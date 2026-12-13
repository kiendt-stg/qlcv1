import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  FileSpreadsheet,
  FileText,
  Hash,
  Lock,
  Pencil,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import {
  formatDateVN,
  isRecordLocked,
  parseRecordServices,
  suggestNextContractNumber,
} from '../utils/formatters';
import { GeneratedContractMeta } from '../utils/generatedContractStore';

interface ContractCodeRegistryModalProps {
  open: boolean;
  onClose: () => void;
  records: ContractRecord[];
  generatedContracts: GeneratedContractMeta[];
  services: string[];
  lockedPeriods: Record<string, boolean>;
  onUpdateContractNumber: (params: {
    sourceType: 'record' | 'draft';
    recordId?: string;
    generatedContractId?: string;
    nextContractNumber: string;
  }) => Promise<void>;
  onOpenWordExportForRecord: (rec: ContractRecord) => void;
  onOpenExcelExport: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

interface RegistryRowItem {
  key: string;
  sourceType: 'record' | 'draft';
  record?: ContractRecord;
  draft?: GeneratedContractMeta;
  linkedGenerated?: GeneratedContractMeta;
  contractDateISO: string;
  customerName: string;
  taxId: string;
  servicesList: string[];
  serviceLabel: string;
  packageName: string;
  cycleMonths: number;
  contractNumber: string;
  isLocked: boolean;
  representativeName?: string;
}

export const ContractCodeRegistryModal: React.FC<ContractCodeRegistryModalProps> = ({
  open,
  onClose,
  records,
  generatedContracts,
  services,
  lockedPeriods,
  onUpdateContractNumber,
  onOpenWordExportForRecord,
  onOpenExcelExport,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [serviceFilter, setServiceFilter] = useState('ALL');
  const [codeFilter, setCodeFilter] = useState<'ALL' | 'WITH_CODE' | 'MISSING_CODE' | 'DRAFT'>('ALL');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingKey(null);
      setEditingDraft('');
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingKey) {
          setEditingKey(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, editingKey, onClose]);

  const rows = useMemo<RegistryRowItem[]>(() => {
    const genByRecordId = new Map<string, GeneratedContractMeta>();
    generatedContracts.forEach((gc) => {
      if (gc.recordId && !genByRecordId.has(gc.recordId)) {
        genByRecordId.set(gc.recordId, gc);
      }
      if (gc.convertedRecordId && !genByRecordId.has(gc.convertedRecordId)) {
        genByRecordId.set(gc.convertedRecordId, gc);
      }
    });

    const list: RegistryRowItem[] = [];

    records.forEach((rec) => {
      const svcs = parseRecordServices(rec);
      const linked = genByRecordId.get(rec.id);
      list.push({
        key: `rec:${rec.id}`,
        sourceType: 'record',
        record: rec,
        linkedGenerated: linked,
        contractDateISO: rec.contractDate || '',
        customerName: rec.customerName || '',
        taxId: rec.taxId || '',
        servicesList: svcs,
        serviceLabel: svcs.join(', '),
        packageName: rec.packageName || '',
        cycleMonths: Number(rec.cycleMonths) || 0,
        contractNumber: (rec.contractNumber || linked?.contractNumber || '').trim(),
        isLocked: isRecordLocked(rec, lockedPeriods),
        representativeName: rec.representativeName || '',
      });
    });

    generatedContracts
      .filter((gc) => gc.isPreSignDraft && !gc.convertedRecordId)
      .forEach((gc) => {
        const snap = gc.draftSnapshot;
        const svcs =
          snap?.services && snap.services.length > 0
            ? snap.services
            : String(gc.serviceName || '')
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
        list.push({
          key: `draft:${gc.id}`,
          sourceType: 'draft',
          draft: gc,
          contractDateISO: gc.contractDateISO || '',
          customerName: gc.customerName || '',
          taxId: gc.taxId || '',
          servicesList: svcs,
          serviceLabel: svcs.join(', ') || gc.serviceName || '',
          packageName: snap?.packageName || gc.packageName || '',
          cycleMonths: Number(snap?.cycleMonths) || 0,
          contractNumber: (gc.contractNumber || '').trim(),
          isLocked: false,
          representativeName: snap?.representativeName || '',
        });
      });

    return list.sort((a, b) => (b.contractDateISO || '').localeCompare(a.contractDateISO || ''));
  }, [records, generatedContracts, lockedPeriods]);

  const availableServiceFilters = useMemo(() => {
    const set = new Set<string>();
    services.forEach((s) => {
      if (s && s.trim()) set.add(s.trim());
    });
    rows.forEach((r) => {
      r.servicesList.forEach((s) => {
        if (s && s.trim()) set.add(s.trim());
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [services, rows]);

  const stats = useMemo(() => {
    const total = rows.length;
    const withCode = rows.filter((r) => Boolean(r.contractNumber)).length;
    const missingCode = total - withCode;
    const preSign = rows.filter((r) => r.sourceType === 'draft').length;
    return { total, withCode, missingCode, preSign };
  }, [rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (codeFilter === 'WITH_CODE' && !r.contractNumber) return false;
      if (codeFilter === 'MISSING_CODE' && r.contractNumber) return false;
      if (codeFilter === 'DRAFT' && r.sourceType !== 'draft') return false;
      if (serviceFilter !== 'ALL') {
        const hasSvc = r.servicesList.some(
          (s) => s.toLowerCase() === serviceFilter.toLowerCase()
        );
        if (!hasSvc) return false;
      }
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.taxId.toLowerCase().includes(q) ||
        r.contractNumber.toLowerCase().includes(q) ||
        r.serviceLabel.toLowerCase().includes(q) ||
        r.packageName.toLowerCase().includes(q) ||
        formatDateVN(r.contractDateISO).toLowerCase().includes(q)
      );
    });
  }, [rows, codeFilter, serviceFilter, searchQuery]);

  if (!open) return null;

  const startEditing = (row: RegistryRowItem) => {
    if (row.isLocked) {
      showToast('Kỳ lương của hợp đồng này đã Chốt sổ, không thể sửa số hợp đồng.', 'warning');
      return;
    }
    setEditingKey(row.key);
    setEditingDraft(row.contractNumber);
  };

  const handleSuggestForRow = (row: RegistryRowItem) => {
    const suggested = suggestNextContractNumber(
      row.servicesList,
      row.contractDateISO,
      records,
      generatedContracts
    );
    setEditingDraft(suggested);
  };

  const handleSaveRow = async (row: RegistryRowItem) => {
    if (savingKey) return;
    setSavingKey(row.key);
    try {
      await onUpdateContractNumber({
        sourceType: row.sourceType,
        recordId: row.record?.id,
        generatedContractId: row.draft?.id || row.linkedGenerated?.id,
        nextContractNumber: editingDraft.trim(),
      });
      setEditingKey(null);
      setEditingDraft('');
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#005aab] flex items-center justify-center shrink-0">
              <Hash className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Sổ Lưu Trữ &amp; Sửa Nhanh Mã Hợp Đồng
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                Sửa số hợp đồng tại đây sẽ tự động đồng bộ sang Xuất Word, Xuất Excel và Gợi ý số HĐ kế tiếp
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenExcelExport();
              }}
              className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-2xs"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Xuất Excel Mã HĐ</span>
              <span className="sm:hidden">Excel</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Filters & Stats */}
        <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'ALL', label: `Tất cả (${stats.total})` },
                { id: 'WITH_CODE', label: `Đã có mã (${stats.withCode})` },
                { id: 'MISSING_CODE', label: `Chưa có mã (${stats.missingCode})` },
                ...(stats.preSign > 0
                  ? [{ id: 'DRAFT' as const, label: `Đi ký trước (${stats.preSign})` }]
                  : []),
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCodeFilter(tab.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  codeFilter === tab.id
                    ? 'bg-[#005aab] text-white'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end min-w-[220px]">
            <select
              value={serviceFilter}
              onChange={(e) => setServiceFilter(e.target.value)}
              aria-label="Lọc dịch vụ"
              className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-700 max-w-[160px]"
            >
              <option value="ALL">Tất cả dịch vụ</option>
              {availableServiceFilters.map((svc) => (
                <option key={svc} value={svc}>
                  {svc}
                </option>
              ))}
            </select>

            <div className="relative flex-1 sm:w-52">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tên KH, MST, mã HĐ..."
                className="w-full h-8 pl-7 pr-2.5 rounded-lg border border-slate-300 text-xs"
              />
            </div>
          </div>
        </div>

        {/* List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {filteredRows.length === 0 ? (
            <div className="py-12 px-4 text-center text-xs text-slate-500">
              Không tìm thấy hợp đồng nào phù hợp với bộ lọc hiện tại.
            </div>
          ) : (
            filteredRows.map((row) => {
              const isEditing = editingKey === row.key;
              return (
                <div
                  key={row.key}
                  className="px-4 sm:px-6 py-3 hover:bg-slate-50/80 transition flex flex-col md:flex-row md:items-center justify-between gap-2.5"
                >
                  {/* Left: Date + Contract Info */}
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <div className="shrink-0 w-22 pt-0.5">
                      <div className="text-[11px] font-bold text-slate-800 tabular-nums">
                        {row.contractDateISO ? formatDateVN(row.contractDateISO) : '—'}
                      </div>
                      <span
                        className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${
                          row.sourceType === 'draft'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-blue-50 text-[#005aab] border border-blue-200'
                        }`}
                      >
                        {row.sourceType === 'draft' ? 'Đi ký trước' : 'Công việc'}
                      </span>
                    </div>

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 truncate max-w-full">
                          {row.customerName || 'Chưa rõ tên khách hàng'}
                        </span>
                        {row.taxId && (
                          <span className="text-[10.5px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                            MST: {row.taxId}
                          </span>
                        )}
                        {row.isLocked && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                            <Lock className="w-2.5 h-2.5" />
                            <span>Đã chốt kỳ</span>
                          </span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-semibold text-[#005aab]">
                          {row.serviceLabel || 'Chưa chọn DV'}
                        </span>
                        {row.packageName && (
                          <span>· Gói: <strong className="font-medium text-slate-800">{row.packageName}</strong></span>
                        )}
                        {row.cycleMonths > 0 && <span>· {row.cycleMonths} tháng</span>}
                        {row.representativeName && (
                          <span className="text-slate-500">· ĐD: {row.representativeName}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Contract Number + Inline Editor */}
                  <div className="flex items-center gap-1.5 shrink-0 md:w-[360px] justify-end">
                    {isEditing ? (
                      <div className="flex items-center gap-1 w-full">
                        <input
                          type="text"
                          value={editingDraft}
                          onChange={(e) => setEditingDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleSaveRow(row);
                            }
                            if (e.key === 'Escape') {
                              setEditingKey(null);
                            }
                          }}
                          placeholder="VD: 261211-01/VNPT VNP-CTO-NNM/HD BLDT"
                          className="flex-1 min-w-0 h-8 px-2 rounded-lg border border-[#005aab] text-xs font-mono font-semibold bg-white"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSuggestForRow(row)}
                          title="Tự động gợi ý số hợp đồng tiếp theo"
                          className="h-8 px-2 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Sparkles className="w-3 h-3" />
                          <span>Gợi ý</span>
                        </button>
                        <button
                          type="button"
                          disabled={savingKey === row.key}
                          onClick={() => void handleSaveRow(row)}
                          title="Lưu mã hợp đồng"
                          className="h-8 w-8 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white inline-flex items-center justify-center cursor-pointer shrink-0 disabled:opacity-60"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingKey(null)}
                          title="Hủy"
                          className="h-8 w-8 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 inline-flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => startEditing(row)}
                          title={row.isLocked ? 'Kỳ lương đã chốt' : 'Nhấn để sửa nhanh mã hợp đồng'}
                          className={`group flex-1 md:flex-initial min-w-0 max-w-[285px] px-2.5 py-1.5 rounded-lg border text-left inline-flex items-center justify-between gap-2 transition cursor-pointer ${
                            row.contractNumber
                              ? 'bg-slate-50 hover:bg-blue-50 border-slate-200 hover:border-blue-300 text-slate-800'
                              : 'bg-amber-50/70 hover:bg-amber-100/70 border-dashed border-amber-300 text-amber-800'
                          }`}
                        >
                          <span className="font-mono text-[11.5px] font-semibold truncate">
                            {row.contractNumber || 'Chưa có mã HĐ — Bấm nhập'}
                          </span>
                          {!row.isLocked && (
                            <Pencil className="w-3 h-3 text-slate-400 group-hover:text-[#005aab] shrink-0" />
                          )}
                        </button>

                        {row.record && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenWordExportForRecord(row.record!);
                            }}
                            title="Mở xuất hợp đồng Word với mã hợp đồng này"
                            className="h-8 px-2 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">Xuất HĐ</span>
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
