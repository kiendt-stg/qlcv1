import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Hash,
  Layers,
  Lock,
  Pencil,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ContractRecord, ToastType, UserProfile } from '../types';
import {
  computeRecordMetrics,
  formatDateVN,
  isRecordLocked,
  parseRecordServices,
  suggestNextContractNumber,
} from '../utils/formatters';
import { GeneratedContractMeta } from '../utils/generatedContractStore';
import { normalizeServiceToDriveFolder } from '../services/googleDrive';
import {
  ContractDocPreviewModal,
  ContractPreviewTarget,
} from './ContractDocPreviewModal';

interface ContractCodeRegistryModalProps {
  open: boolean;
  onClose: () => void;
  records: ContractRecord[];
  generatedContracts: GeneratedContractMeta[];
  services: string[];
  lockedPeriods: Record<string, boolean>;
  profile?: UserProfile;
  username?: string;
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
  linkedDocs: GeneratedContractMeta[];
  contractDateISO: string;
  customerName: string;
  taxId: string;
  servicesList: string[];
  serviceLabel: string;
  primaryServiceGroup: string;
  serviceGroups: string[];
  packageName: string;
  cycleMonths: number;
  feeAfterTax: number;
  contractNumber: string;
  isLocked: boolean;
  representativeName?: string;
}

const SERVICE_GROUP_META: Record<
  string,
  { title: string; badgeClass: string; headerBg: string }
> = {
  CA: {
    title: 'VNPT-CA (Chữ ký số)',
    badgeClass: 'bg-blue-100 text-[#005aab] border-blue-200',
    headerBg: 'bg-blue-50/70 border-blue-200/80',
  },
  SmartCA: {
    title: 'VNPT-SmartCA (Ký số từ xa)',
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    headerBg: 'bg-sky-50/70 border-sky-200/80',
  },
  HDDT: {
    title: 'VNPT-Invoice (Hóa đơn điện tử)',
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    headerBg: 'bg-emerald-50/70 border-emerald-200/80',
  },
  BHXH: {
    title: 'VNPT-BHXH (Bảo hiểm xã hội)',
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    headerBg: 'bg-indigo-50/70 border-indigo-200/80',
  },
  eContract: {
    title: 'VNPT-eContract (Hợp đồng điện tử)',
    badgeClass: 'bg-violet-100 text-violet-800 border-violet-200',
    headerBg: 'bg-violet-50/70 border-violet-200/80',
  },
  HKD: {
    title: 'VNPT-HKD (Hộ kinh doanh)',
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    headerBg: 'bg-amber-50/70 border-amber-200/80',
  },
  Internet: {
    title: 'Internet FiberVNN / Truyền số liệu',
    badgeClass: 'bg-cyan-100 text-cyan-800 border-cyan-200',
    headerBg: 'bg-cyan-50/70 border-cyan-200/80',
  },
  HIS: {
    title: 'VNPT-HIS / Y tế',
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    headerBg: 'bg-teal-50/70 border-teal-200/80',
  },
  'VNPT-Edu': {
    title: 'VNPT-Edu / Giáo dục',
    badgeClass: 'bg-orange-100 text-orange-800 border-orange-200',
    headerBg: 'bg-orange-50/70 border-orange-200/80',
  },
  'Cloud-Hosting': {
    title: 'VNPT Cloud / VPS / Hosting',
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    headerBg: 'bg-purple-50/70 border-purple-200/80',
  },
  MyTV: {
    title: 'MyTV',
    badgeClass: 'bg-pink-100 text-pink-800 border-pink-200',
    headerBg: 'bg-pink-50/70 border-pink-200/80',
  },
  VinaPhone: {
    title: 'VinaPhone / Di động',
    badgeClass: 'bg-rose-100 text-rose-800 border-rose-200',
    headerBg: 'bg-rose-50/70 border-rose-200/80',
  },
};

function getServiceGroupMeta(groupKey: string) {
  return (
    SERVICE_GROUP_META[groupKey] || {
      title: groupKey === 'Khác' ? 'Dịch vụ khác / Chưa phân loại' : groupKey,
      badgeClass: 'bg-slate-200/80 text-slate-700 border-slate-300',
      headerBg: 'bg-slate-100/80 border-slate-200',
    }
  );
}

export const ContractCodeRegistryModal: React.FC<ContractCodeRegistryModalProps> = ({
  open,
  onClose,
  records,
  generatedContracts,
  services,
  lockedPeriods,
  profile,
  username,
  onUpdateContractNumber,
  onOpenWordExportForRecord,
  onOpenExcelExport,
  showToast,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [serviceGroupFilter, setServiceGroupFilter] = useState<string>('ALL');
  const [codeFilter, setCodeFilter] = useState<'ALL' | 'WITH_CODE' | 'MISSING_CODE' | 'DRAFT'>('ALL');
  const [groupByService, setGroupByService] = useState(true);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<ContractPreviewTarget | null>(null);

  useEffect(() => {
    if (!open) {
      setEditingKey(null);
      setEditingDraft('');
      setPreviewTarget(null);
      return;
    }
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewTarget) {
          setPreviewTarget(null);
        } else if (editingKey) {
          setEditingKey(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, editingKey, previewTarget, onClose]);

  const rows = useMemo<RegistryRowItem[]>(() => {
    const genDocsByRecordId = new Map<string, GeneratedContractMeta[]>();
    const pushDoc = (recId: string, doc: GeneratedContractMeta) => {
      if (!recId) return;
      const list = genDocsByRecordId.get(recId) || [];
      if (!list.some((d) => d.id === doc.id)) {
        list.push(doc);
        genDocsByRecordId.set(recId, list);
      }
    };
    generatedContracts.forEach((gc) => {
      if (gc.recordId) pushDoc(gc.recordId, gc);
      if (gc.convertedRecordId) pushDoc(gc.convertedRecordId, gc);
    });

    const list: RegistryRowItem[] = [];

    records.forEach((rec) => {
      const svcs = parseRecordServices(rec);
      const docs = genDocsByRecordId.get(rec.id) || [];
      const linked = docs.find((d) => d.docKind === 'CONTRACT') || docs[0];
      const normalizedGroups = Array.from(
        new Set(svcs.map((s) => normalizeServiceToDriveFolder(s)).filter(Boolean))
      );
      const primaryGroup = normalizedGroups[0] || 'Khác';
      const metrics = computeRecordMetrics(rec, 'ALL');

      list.push({
        key: `rec:${rec.id}`,
        sourceType: 'record',
        record: rec,
        linkedGenerated: linked,
        linkedDocs: docs,
        contractDateISO: rec.contractDate || '',
        customerName: rec.customerName || '',
        taxId: rec.taxId || '',
        servicesList: svcs,
        serviceLabel: svcs.join(', '),
        primaryServiceGroup: primaryGroup,
        serviceGroups: normalizedGroups.length > 0 ? normalizedGroups : ['Khác'],
        packageName: rec.packageName || '',
        cycleMonths: Number(rec.cycleMonths) || 0,
        feeAfterTax: metrics.feeAfterTax,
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
        const normalizedGroups = Array.from(
          new Set(svcs.map((s) => normalizeServiceToDriveFolder(s)).filter(Boolean))
        );
        const primaryGroup = normalizedGroups[0] || 'Khác';

        list.push({
          key: `draft:${gc.id}`,
          sourceType: 'draft',
          draft: gc,
          linkedGenerated: gc,
          linkedDocs: [gc],
          contractDateISO: gc.contractDateISO || '',
          customerName: gc.customerName || '',
          taxId: gc.taxId || '',
          servicesList: svcs,
          serviceLabel: svcs.join(', ') || gc.serviceName || '',
          primaryServiceGroup: primaryGroup,
          serviceGroups: normalizedGroups.length > 0 ? normalizedGroups : ['Khác'],
          packageName: snap?.packageName || gc.packageName || '',
          cycleMonths: Number(snap?.cycleMonths) || 0,
          feeAfterTax: Number(gc.feeAfterTax) || 0,
          contractNumber: (gc.contractNumber || '').trim(),
          isLocked: false,
          representativeName: snap?.representativeName || '',
        });
      });

    return list.sort((a, b) => (b.contractDateISO || '').localeCompare(a.contractDateISO || ''));
  }, [records, generatedContracts, lockedPeriods]);

  // Danh sách các loại hình dịch vụ có trong sổ (kèm số lượng hợp đồng)
  const serviceGroupTabs = useMemo(() => {
    const counts = new Map<string, number>();
    rows.forEach((r) => {
      r.serviceGroups.forEach((g) => {
        counts.set(g, (counts.get(g) || 0) + 1);
      });
    });
    // Bảo đảm thứ tự ưu tiên các dịch vụ phổ biến, còn lại sắp xếp theo số lượng giảm dần
    const priorityOrder = [
      'CA',
      'SmartCA',
      'HDDT',
      'BHXH',
      'eContract',
      'HKD',
      'Internet',
      'HIS',
      'VNPT-Edu',
      'Cloud-Hosting',
      'MyTV',
      'VinaPhone',
    ];
    return Array.from(counts.entries())
      .map(([groupKey, count]) => ({
        groupKey,
        count,
        meta: getServiceGroupMeta(groupKey),
      }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        const idxA = priorityOrder.indexOf(a.groupKey);
        const idxB = priorityOrder.indexOf(b.groupKey);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        return a.groupKey.localeCompare(b.groupKey, 'vi');
      });
  }, [rows]);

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
      if (serviceGroupFilter !== 'ALL') {
        if (!r.serviceGroups.includes(serviceGroupFilter)) return false;
      }
      if (!q) return true;
      return (
        r.customerName.toLowerCase().includes(q) ||
        r.taxId.toLowerCase().includes(q) ||
        r.contractNumber.toLowerCase().includes(q) ||
        r.serviceLabel.toLowerCase().includes(q) ||
        r.primaryServiceGroup.toLowerCase().includes(q) ||
        r.packageName.toLowerCase().includes(q) ||
        formatDateVN(r.contractDateISO).toLowerCase().includes(q)
      );
    });
  }, [rows, codeFilter, serviceGroupFilter, searchQuery]);

  // Nhóm danh sách đã lọc theo từng loại hình dịch vụ
  const groupedSections = useMemo(() => {
    const map = new Map<string, RegistryRowItem[]>();
    filteredRows.forEach((row) => {
      const groupKey =
        serviceGroupFilter !== 'ALL' ? serviceGroupFilter : row.primaryServiceGroup;
      const list = map.get(groupKey) || [];
      list.push(row);
      map.set(groupKey, list);
    });

    const tabOrder = new Map<string, number>();
    serviceGroupTabs.forEach((t, idx) => tabOrder.set(t.groupKey, idx));

    return Array.from(map.entries())
      .map(([groupKey, items]) => {
        const withCode = items.filter((i) => Boolean(i.contractNumber)).length;
        const missingCode = items.length - withCode;
        const withWordDoc = items.filter((i) => i.linkedDocs.length > 0).length;
        return {
          groupKey,
          meta: getServiceGroupMeta(groupKey),
          items,
          withCode,
          missingCode,
          withWordDoc,
        };
      })
      .sort((a, b) => {
        const oa = tabOrder.get(a.groupKey) ?? 999;
        const ob = tabOrder.get(b.groupKey) ?? 999;
        if (oa !== ob) return oa - ob;
        return b.items.length - a.items.length;
      });
  }, [filteredRows, serviceGroupFilter, serviceGroupTabs]);

  // Giữ biến `services` được sử dụng tránh cảnh báo unused prop
  void services;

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

  const handleOpenPreview = (row: RegistryRowItem) => {
    setPreviewTarget({
      title: row.linkedGenerated?.displayName || row.customerName,
      customerName: row.customerName,
      taxId: row.taxId,
      contractNumber: row.contractNumber,
      contractDateISO: row.contractDateISO,
      serviceLabel: row.serviceLabel,
      packageName: row.packageName,
      feeAfterTax: row.feeAfterTax,
      record: row.record,
      savedDocs: row.linkedDocs,
      initialDocId: row.linkedGenerated?.id,
    });
  };

  const toggleGroupCollapse = (groupKey: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupKey]: !prev[groupKey] }));
  };

  const renderRow = (row: RegistryRowItem) => {
    const isEditing = editingKey === row.key;
    const hasSavedWord = row.linkedDocs.length > 0;
    const canPreview = hasSavedWord || Boolean(row.record);

    return (
      <div
        key={row.key}
        onClick={() => {
          if (!isEditing && canPreview) {
            handleOpenPreview(row);
          }
        }}
        className={`px-4 sm:px-5 py-2.5 transition flex flex-col md:flex-row md:items-center justify-between gap-2.5 ${
          !isEditing && canPreview
            ? 'hover:bg-blue-50/45 cursor-pointer group/row'
            : 'hover:bg-slate-50/80'
        }`}
      >
        {/* Left: Date + Contract Info */}
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div className="shrink-0 w-22 pt-0.5">
            <div className="text-[11px] font-bold text-slate-800 tabular-nums">
              {row.contractDateISO ? formatDateVN(row.contractDateISO) : '—'}
            </div>
            <div className="flex items-center gap-1 mt-0.5 flex-wrap">
              <span
                className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-semibold ${
                  row.sourceType === 'draft'
                    ? 'bg-amber-50 text-amber-700 border border-amber-200'
                    : 'bg-blue-50 text-[#005aab] border border-blue-200'
                }`}
              >
                {row.sourceType === 'draft' ? 'Đi ký trước' : 'Công việc'}
              </span>
            </div>
          </div>

          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold text-slate-900 group-hover/row:text-[#005aab] transition-colors truncate max-w-full">
                {row.customerName || 'Chưa rõ tên khách hàng'}
              </span>
              {row.taxId && (
                <span className="text-[10.5px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                  MST: {row.taxId}
                </span>
              )}
              {hasSavedWord && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  <FileText className="w-2.5 h-2.5" />
                  <span>
                    {row.linkedDocs.length > 1
                      ? `${row.linkedDocs.length} file Word`
                      : 'Có file Word'}
                  </span>
                </span>
              )}
              {row.isLocked && (
                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-600 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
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
                <span>
                  · Gói: <strong className="font-medium text-slate-800">{row.packageName}</strong>
                </span>
              )}
              {row.cycleMonths > 0 && <span>· {row.cycleMonths} tháng</span>}
              {row.representativeName && (
                <span className="text-slate-500">· ĐD: {row.representativeName}</span>
              )}
            </div>
          </div>
        </div>

        {/* Right: Contract Number + Actions */}
        <div
          className="flex items-center gap-1.5 shrink-0 md:w-[410px] justify-end"
          onClick={(e) => e.stopPropagation()}
        >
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
                className={`group flex-1 md:flex-initial min-w-0 max-w-[230px] px-2.5 py-1.5 rounded-lg border text-left inline-flex items-center justify-between gap-2 transition cursor-pointer ${
                  row.contractNumber
                    ? 'bg-slate-50 hover:bg-blue-50 border-slate-200 hover:border-blue-300 text-slate-800'
                    : 'bg-amber-50/70 hover:bg-amber-100/70 border-dashed border-amber-300 text-amber-800'
                }`}
              >
                <span className="font-mono text-[11px] font-semibold truncate">
                  {row.contractNumber || 'Chưa có mã HĐ'}
                </span>
                {!row.isLocked && (
                  <Pencil className="w-3 h-3 text-slate-400 group-hover:text-[#005aab] shrink-0" />
                )}
              </button>

              {canPreview && (
                <button
                  type="button"
                  onClick={() => handleOpenPreview(row)}
                  title="Xem trước nội dung hợp đồng Word trước khi tải về"
                  className="h-8 px-2.5 rounded-lg bg-blue-50 hover:bg-blue-100 border border-blue-200 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Xem trước</span>
                </button>
              )}

              {row.record && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWordExportForRecord(row.record!);
                  }}
                  title="Mở hộp thoại Xuất Word để chỉnh sửa hoặc đổi mẫu"
                  className="h-8 px-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                >
                  <FileText className="w-3.5 h-3.5 text-[#005aab]" />
                  <span className="hidden sm:inline">Xuất HĐ</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      <div
        className="animate-modal-backdrop fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-2.5 sm:p-4"
        onClick={onClose}
      >
        <div
          className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-5xl w-full max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden"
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
                  Sổ Lưu Trữ &amp; Quản Lý Mã Hợp Đồng Theo Dịch Vụ
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  Phân chia theo từng loại hình dịch vụ · Bấm vào hợp đồng để xem trước tài liệu Word trước khi tải về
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

          {/* Service Category Tabs Bar */}
          {serviceGroupTabs.length > 0 && (
            <div className="px-4 sm:px-6 py-2 bg-slate-50/70 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto shrink-0">
              <span className="text-[11px] font-semibold text-slate-500 inline-flex items-center gap-1 shrink-0 mr-1">
                <FolderKanban className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Dịch vụ:</span>
              </span>

              <button
                type="button"
                onClick={() => setServiceGroupFilter('ALL')}
                className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                  serviceGroupFilter === 'ALL'
                    ? 'bg-[#005aab] text-white shadow-2xs'
                    : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                }`}
              >
                <span>Tất cả</span>
                <span
                  className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                    serviceGroupFilter === 'ALL'
                      ? 'bg-white/20 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {rows.length}
                </span>
              </button>

              {serviceGroupTabs.map((tab) => {
                const active = serviceGroupFilter === tab.groupKey;
                return (
                  <button
                    key={tab.groupKey}
                    type="button"
                    onClick={() => setServiceGroupFilter(tab.groupKey)}
                    title={tab.meta.title}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                      active
                        ? 'bg-[#005aab] text-white shadow-2xs'
                        : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-200'
                    }`}
                  >
                    <span>{tab.groupKey}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded text-[10px] font-bold tabular-nums ${
                        active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Filters & Search */}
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
              {serviceGroupFilter === 'ALL' && (
                <button
                  type="button"
                  onClick={() => setGroupByService((v) => !v)}
                  className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 transition ${
                    groupByService
                      ? 'bg-blue-50 border-blue-300 text-[#005aab]'
                      : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                  }`}
                  title="Bật/tắt chế độ gom nhóm theo từng loại hình dịch vụ"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Chia theo dịch vụ</span>
                </button>
              )}

              <div className="relative flex-1 sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên KH, MST, mã HĐ..."
                  className="w-full h-8 pl-7 pr-7 rounded-lg border border-slate-300 text-xs"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Xóa tìm kiếm"
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Content List (Grouped by Service Type OR Flat) */}
          <div className="flex-1 overflow-y-auto bg-slate-50/40">
            {filteredRows.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-slate-500">
                Không tìm thấy hợp đồng nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : groupByService || serviceGroupFilter !== 'ALL' ? (
              <div className="p-3 sm:p-4 space-y-3">
                {groupedSections.map((section) => {
                  const isCollapsed = Boolean(collapsedGroups[section.groupKey]);
                  return (
                    <div
                      key={section.groupKey}
                      className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-2xs"
                    >
                      {/* Service Group Header */}
                      <div
                        onClick={() => toggleGroupCollapse(section.groupKey)}
                        className={`px-3.5 sm:px-4 py-2 border-b flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${section.meta.headerBg}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-slate-500 shrink-0">
                            {isCollapsed ? (
                              <ChevronRight className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-md border text-[11px] font-bold shrink-0 ${section.meta.badgeClass}`}
                          >
                            {section.groupKey}
                          </span>
                          <span className="text-xs font-bold text-slate-800 truncate">
                            {section.meta.title}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-[11px] shrink-0">
                          <span className="font-bold text-slate-700 tabular-nums">
                            {section.items.length} hợp đồng
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-emerald-700 tabular-nums">
                            {section.withCode} có mã
                          </span>
                          {section.missingCode > 0 && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="font-semibold text-amber-700 tabular-nums">
                                {section.missingCode} chưa mã
                              </span>
                            </>
                          )}
                          {serviceGroupFilter === 'ALL' && groupedSections.length > 1 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setServiceGroupFilter(section.groupKey);
                              }}
                              className="ml-1 px-2 py-0.5 rounded-md bg-white/80 hover:bg-white border border-slate-200 text-[10.5px] font-semibold text-[#005aab] cursor-pointer"
                            >
                              Chỉ xem nhóm này
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Service Group Rows */}
                      {!isCollapsed && (
                        <div className="divide-y divide-slate-100">
                          {section.items.map((row) => renderRow(row))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 bg-white">
                {filteredRows.map((row) => renderRow(row))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Live Document Preview Modal before download */}
      <ContractDocPreviewModal
        open={Boolean(previewTarget)}
        target={previewTarget}
        profile={profile}
        username={username}
        onClose={() => setPreviewTarget(null)}
        onOpenWordExportForRecord={(rec) => {
          setPreviewTarget(null);
          onClose();
          onOpenWordExportForRecord(rec);
        }}
        showToast={showToast}
      />
    </>
  );
};
