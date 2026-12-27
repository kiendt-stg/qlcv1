import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Download,
  ExternalLink,
  Eye,
  FileSignature,
  FolderArchive,
  Loader2,
  Pencil,
  PlusCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ContractDocPreviewModal,
  ContractPreviewTarget,
} from './ContractDocPreviewModal';
import { ContractRecord, ToastType } from '../types';
import { IllustratedEmblem } from './VisualEmblems';
import { formatDateVN, formatPeriodLabel, formatVND, getYearMonth } from '../utils/formatters';
import {
  GeneratedContractMeta,
  deleteGeneratedContract,
  getGeneratedContractBinary,
  renameGeneratedContract,
  updateGeneratedContractDriveInfo,
} from '../utils/generatedContractStore';
import { CustomWordDocKind } from '../utils/wordTemplateStore';
import {
  ensureDriveAccessToken,
  hasDriveSyncConfigured,
  resolveContractDriveDestination,
  uploadBlobToVnptDrive,
} from '../services/googleDrive';

interface GeneratedContractsViewProps {
  contracts: GeneratedContractMeta[];
  loading: boolean;
  records: ContractRecord[];
  selectedPeriod: string;
  driveConnected?: boolean;
  onOpenDriveModal?: () => void;
  onRefresh: () => Promise<void> | void;
  onBackToRecords: () => void;
  onOpenNewRecord: () => void;
  onReExportRecord: (record: ContractRecord) => void;
  onInspectRecord: (record: ContractRecord) => void;
  onConvertDraftToRecord?: (item: GeneratedContractMeta) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const DOC_KIND_LABELS: Record<CustomWordDocKind, string> = {
  CONTRACT: 'Hợp đồng dịch vụ',
  HANDOVER: 'Biên bản bàn giao',
  LIQUIDATION: 'Biên bản thanh lý',
  APPENDIX: 'Phụ lục gia hạn',
  DRAFT_INVOICE: 'Hóa đơn nháp',
};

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

export const GeneratedContractsView: React.FC<GeneratedContractsViewProps> = ({
  contracts,
  loading,
  records,
  selectedPeriod,
  driveConnected = false,
  onOpenDriveModal,
  onRefresh,
  onBackToRecords,
  onOpenNewRecord,
  onReExportRecord,
  onInspectRecord,
  onConvertDraftToRecord,
  showToast,
}) => {
  const [searchKeyword, setSearchKeyword] = useState('');
  const [docKindFilter, setDocKindFilter] = useState<'ALL' | 'PENDING_DRAFT' | CustomWordDocKind>('ALL');
  const [respectPeriod, setRespectPeriod] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [syncingDriveId, setSyncingDriveId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<ContractPreviewTarget | null>(null);

  const recordsById = useMemo(() => {
    const map = new Map<string, ContractRecord>();
    records.forEach((r) => map.set(r.id, r));
    return map;
  }, [records]);

  const filteredContracts = useMemo(() => {
    const q = searchKeyword.trim().toLowerCase();
    return contracts.filter((item) => {
      if (docKindFilter === 'PENDING_DRAFT') {
        const linked =
          (item.convertedRecordId ? recordsById.get(item.convertedRecordId) : undefined) ||
          recordsById.get(item.recordId);
        const isPending =
          !linked &&
          (Boolean(item.isPreSignDraft) ||
            String(item.recordId || '').startsWith('draft_customer_'));
        if (!isPending) return false;
      } else if (docKindFilter !== 'ALL' && item.docKind !== docKindFilter) {
        return false;
      }
      if (respectPeriod && selectedPeriod !== 'ALL') {
        const ym = getYearMonth(item.contractDateISO);
        if (ym !== selectedPeriod) return false;
      }
      if (!q) return true;
      return (
        item.displayName.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        item.customerName.toLowerCase().includes(q) ||
        item.taxId.toLowerCase().includes(q) ||
        item.contractNumber.toLowerCase().includes(q) ||
        item.serviceName.toLowerCase().includes(q) ||
        item.templateName.toLowerCase().includes(q)
      );
    });
  }, [contracts, docKindFilter, respectPeriod, selectedPeriod, searchKeyword, recordsById]);

  const totalValue = useMemo(
    () => filteredContracts.reduce((sum, item) => sum + (Number(item.feeAfterTax) || 0), 0),
    [filteredContracts]
  );

  const pendingDraftCount = useMemo(
    () =>
      filteredContracts.filter((item) => {
        const linked =
          (item.convertedRecordId ? recordsById.get(item.convertedRecordId) : undefined) ||
          recordsById.get(item.recordId);
        return (
          !linked &&
          (Boolean(item.isPreSignDraft) || String(item.recordId || '').startsWith('draft_customer_'))
        );
      }).length,
    [filteredContracts, recordsById]
  );

  const handleDownloadSaved = async (meta: GeneratedContractMeta) => {
    if (downloadingId) return;
    setDownloadingId(meta.id);
    try {
      const stored = await getGeneratedContractBinary(meta.id, meta.ownerUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file đã lưu. Hãy bấm "Xuất lại" để tạo bản mới.', 'error');
        return;
      }
      const blob = new Blob([stored.binary], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      triggerBlobDownload(blob, stored.meta.fileName || `${stored.meta.displayName}.docx`);
      showToast(`Đã tải xuống: ${stored.meta.fileName}`, 'success');
    } catch {
      showToast('Không thể tải file hợp đồng đã lưu.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleSaveRename = async (id: string) => {
    const next = editingDraft.trim();
    if (!next) {
      setEditingId(null);
      return;
    }
    const targetItem = contracts.find((c) => c.id === id);
    try {
      await renameGeneratedContract(id, next, targetItem?.ownerUsername);
      await onRefresh();
      setEditingId(null);
      showToast('Đã cập nhật tên hợp đồng.', 'success');
    } catch {
      showToast('Không thể đổi tên hợp đồng.', 'error');
    }
  };

  const handleConfirmDelete = async (item: GeneratedContractMeta) => {
    try {
      await deleteGeneratedContract(item.id, item.ownerUsername);
      setConfirmDeleteId(null);
      await onRefresh();
      showToast(`Đã xóa "${item.displayName}" khỏi danh sách đã tạo.`, 'info');
    } catch {
      showToast('Không thể xóa hợp đồng đã tạo.', 'error');
    }
  };

  const handleUploadToDrive = async (item: GeneratedContractMeta) => {
    if (!hasDriveSyncConfigured()) {
      showToast('Hãy kết nối Google Drive trước để lưu hợp đồng vào thư mục VNPT.', 'info');
      onOpenDriveModal?.();
      return;
    }
    if (syncingDriveId) return;
    setSyncingDriveId(item.id);
    try {
      const token = await ensureDriveAccessToken({ interactiveIfNeeded: true });
      const stored = await getGeneratedContractBinary(item.id, item.ownerUsername);
      if (!stored) {
        showToast('Không tìm thấy dữ liệu file .docx để đẩy lên Drive.', 'error');
        return;
      }
      const blob = new Blob([stored.binary], {
        type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      });
      const driveDest = resolveContractDriveDestination({
        contractDateISO: item.contractDateISO,
        services: item.serviceName,
      });
      const res = await uploadBlobToVnptDrive({
        blob,
        fileName: stored.meta.fileName || `${stored.meta.displayName}.docx`,
        rootFolderName: driveDest.rootFolderName,
        subFolderPath: driveDest.subFolderPath,
        tokenOverride: token || undefined,
        interactiveAuthFallback: !token,
      });
      await updateGeneratedContractDriveInfo(
        item.id,
        {
          driveFileId: res.fileId,
          driveWebViewLink: res.webViewLink,
          driveFolderPath: res.folderPath,
        },
        item.ownerUsername
      );
      await onRefresh();
      showToast(
        `Đã lưu lên Google Drive (${res.folderPath}): ${stored.meta.fileName}`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể lưu hợp đồng lên Google Drive.',
        'error'
      );
    } finally {
      setSyncingDriveId(null);
    }
  };

  return (
    <section
      aria-label="Danh sách hợp đồng đã tạo"
      className="bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden flex-1 flex flex-col"
    >
      {/* Top Toolbar */}
      <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <IllustratedEmblem kind="ledger" size={32} rounded="lg" />
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Hợp đồng đã tạo
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              {filteredContracts.length} văn bản
              {' · '}
              {formatVND(totalValue)}
              {pendingDraftCount > 0 && (
                <>
                  {' · '}
                  <span className="font-semibold text-emerald-700">
                    {pendingDraftCount} chờ chốt
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {onOpenDriveModal && (
            <button
              type="button"
              onClick={onOpenDriveModal}
              className={`h-8 px-2.5 rounded-md border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                driveConnected
                  ? 'bg-emerald-50 hover:bg-emerald-100 border-emerald-200 text-emerald-800'
                  : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-700'
              }`}
            >
              {driveConnected ? (
                <Cloud className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <CloudOff className="w-3.5 h-3.5 text-slate-400" />
              )}
              <span>{driveConnected ? 'Drive: VNPT' : 'Kết nối Drive'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onBackToRecords}
            className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại</span>
          </button>
          <button
            type="button"
            onClick={onOpenNewRecord}
            className="h-8 px-3 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Thêm Công Việc</span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="Tìm tên file yyddmm, khách hàng, MST, số HĐ..."
              className="w-full h-8 pl-8 pr-7 rounded-md border border-slate-300 bg-slate-50 text-xs text-slate-800"
            />
            {searchKeyword && (
              <button
                type="button"
                onClick={() => setSearchKeyword('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                aria-label="Xóa từ khóa"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {selectedPeriod !== 'ALL' && (
            <button
              type="button"
              onClick={() => setRespectPeriod((v) => !v)}
              className={`h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                respectPeriod
                  ? 'bg-blue-50 border-blue-300 text-[#005aab]'
                  : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
            >
              {respectPeriod
                ? `Đang lọc Kỳ ${formatPeriodLabel(selectedPeriod)}`
                : `Chỉ xem Kỳ ${formatPeriodLabel(selectedPeriod)}`}
            </button>
          )}
        </div>

        <div
          className="inline-flex flex-wrap items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200 self-start md:self-auto"
          role="group"
          aria-label="Lọc loại văn bản"
        >
          {(
            [
              { id: 'ALL', label: 'Tất cả' },
              { id: 'CONTRACT', label: 'Hợp đồng' },
              { id: 'HANDOVER', label: 'BB Bàn giao' },
              { id: 'LIQUIDATION', label: 'BB Thanh lý' },
              { id: 'APPENDIX', label: 'Phụ lục' },
              { id: 'PENDING_DRAFT', label: 'Chờ chốt' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDocKindFilter(tab.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 ${
                docKindFilter === tab.id
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="p-6 space-y-2 animate-pulse">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-11 rounded-md bg-slate-100 border border-slate-200"
            />
          ))}
        </div>
      ) : filteredContracts.length === 0 ? (
        <div className="py-16 px-4 text-center flex flex-col items-center justify-center gap-3 max-w-md mx-auto">
          <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-400">
            <FileSignature className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-slate-800">
              {contracts.length === 0
                ? 'Chưa có hợp đồng Word nào được lưu'
                : 'Không tìm thấy hợp đồng phù hợp bộ lọc'}
            </h3>
            <p className="text-xs text-slate-500 leading-relaxed">
              {contracts.length === 0
                ? 'Khi thêm công việc xong, bấm "Lưu & Xuất Hợp Đồng" hoặc xuất file Word từ bảng công việc, bản hợp đồng .docx sẽ tự động lưu tại đây theo tên yyddmm- tên khách hàng.'
                : 'Hãy thử đổi từ khóa tìm kiếm hoặc chọn "Tất cả" loại văn bản.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            {contracts.length === 0 ? (
              <button
                type="button"
                onClick={onOpenNewRecord}
                className="h-8 px-4 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Thêm công việc đầu tiên</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSearchKeyword('');
                  setDocKindFilter('ALL');
                  setRespectPeriod(false);
                }}
                className="h-8 px-3.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Đặt lại bộ lọc
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="overflow-x-auto flex-1">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-800 text-slate-100 text-[11px] font-semibold">
                <th className="px-3 py-2.5 text-center w-12 border-r border-slate-700">STT</th>
                <th className="px-3 py-2.5 border-r border-slate-700 min-w-[260px]">
                  Tên hợp đồng (yyddmm- tên khách hàng)
                </th>
                <th className="px-3 py-2.5 border-r border-slate-700 min-w-[180px]">
                  Khách hàng / MST
                </th>
                <th className="px-3 py-2.5 border-r border-slate-700 min-w-[150px]">
                  Dịch vụ &amp; Mẫu áp dụng
                </th>
                <th className="px-3 py-2.5 border-r border-slate-700 text-right whitespace-nowrap">
                  Giá trị sau VAT
                </th>
                <th className="px-3 py-2.5 border-r border-slate-700 whitespace-nowrap">
                  Ngày ký / Cập nhật
                </th>
                <th className="px-3 py-2.5 text-center whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredContracts.map((item, idx) => {
                const linkedRecord =
                  (item.convertedRecordId ? recordsById.get(item.convertedRecordId) : undefined) ||
                  recordsById.get(item.recordId);
                const isPendingDraft =
                  !linkedRecord &&
                  (Boolean(item.isPreSignDraft) ||
                    String(item.recordId || '').startsWith('draft_customer_'));
                const isEditingName = editingId === item.id;
                const isConfirmingDel = confirmDeleteId === item.id;

                return (
                  <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-2.5 text-center font-semibold text-slate-600 tabular-nums border-r border-slate-200">
                      {idx + 1}
                    </td>

                    <td className="px-3 py-2.5 border-r border-slate-200">
                      {isEditingName ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingDraft}
                            onChange={(e) => setEditingDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleSaveRename(item.id);
                              if (e.key === 'Escape') setEditingId(null);
                            }}
                            autoFocus
                            className="flex-1 h-7 px-2 rounded border border-[#005aab] bg-white text-xs font-semibold text-slate-900"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(item.id)}
                            className="h-7 px-2 rounded bg-[#005aab] text-white inline-flex items-center justify-center cursor-pointer"
                            title="Lưu tên"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="h-7 px-2 rounded bg-slate-100 text-slate-600 inline-flex items-center justify-center cursor-pointer"
                            title="Hủy"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <button
                            type="button"
                            onClick={() =>
                              setPreviewTarget({
                                title: item.displayName,
                                customerName: item.customerName || item.displayName,
                                taxId: item.taxId,
                                contractNumber: item.contractNumber,
                                contractDateISO: item.contractDateISO,
                                serviceLabel: item.serviceName,
                                packageName: item.packageName,
                                feeAfterTax: item.feeAfterTax,
                                record: linkedRecord,
                                savedDocs: [item],
                                initialDocId: item.id,
                              })
                            }
                            title="Bấm để xem trước nội dung file Word trước khi tải về"
                            className="font-bold text-slate-900 hover:text-[#005aab] text-left break-words cursor-pointer transition-colors"
                          >
                            {item.displayName}
                          </button>
                          <div className="text-[11px] text-slate-500 tabular-nums">
                            <span>{DOC_KIND_LABELS[item.docKind]}</span>
                            {item.contractNumber && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-mono">Số {item.contractNumber}</span>
                              </>
                            )}
                            <span aria-hidden="true"> · </span>
                            <span>{formatFileSize(item.sizeBytes)}</span>
                            {isPendingDraft && (
                              <>
                                <span aria-hidden="true"> · </span>
                                <span className="font-semibold text-amber-700">
                                  Chờ chốt
                                </span>
                              </>
                            )}
                          </div>
                          {item.driveFolderPath && (
                            <div
                              className="text-[10.5px] text-emerald-700 font-medium truncate max-w-[320px]"
                              title={`Đã lưu trên Google Drive: ${item.driveFolderPath}`}
                            >
                              Drive: {item.driveFolderPath}
                            </div>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-3 py-2.5 border-r border-slate-200">
                      <div className="font-semibold text-slate-800">{item.customerName || '—'}</div>
                      <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                        MST/CCCD: {item.taxId || '—'}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 border-r border-slate-200">
                      <div className="font-medium text-slate-800">
                        {item.serviceName || '—'}
                        {item.packageName ? ` · ${item.packageName}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                        Mẫu: {item.templateName}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 border-r border-slate-200 text-right font-bold text-[#005aab] tabular-nums whitespace-nowrap">
                      {formatVND(item.feeAfterTax)}
                    </td>

                    <td className="px-3 py-2.5 border-r border-slate-200 tabular-nums whitespace-nowrap">
                      <div className="font-medium text-slate-800">
                        {item.contractDateISO ? formatDateVN(item.contractDateISO) : '—'}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Lưu lúc {new Date(item.updatedAt || item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewTarget({
                              title: item.displayName,
                              customerName: item.customerName || item.displayName,
                              taxId: item.taxId,
                              contractNumber: item.contractNumber,
                              contractDateISO: item.contractDateISO,
                              serviceLabel: item.serviceName,
                              packageName: item.packageName,
                              feeAfterTax: item.feeAfterTax,
                              record: linkedRecord,
                              savedDocs: [item],
                              initialDocId: item.id,
                            })
                          }
                          className="h-7 px-2 rounded-md bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          title={`Xem trước ${item.fileName} trước khi tải về`}
                        >
                          <Eye className="w-3 h-3" />
                          <span>Xem</span>
                        </button>

                        <button
                          type="button"
                          disabled={downloadingId === item.id}
                          onClick={() => void handleDownloadSaved(item)}
                          className="h-7 px-2 rounded-md btn-primary-vnpt text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          title={`Tải lại ${item.fileName}`}
                        >
                          <Download className="w-3 h-3" />
                          <span>Tải</span>
                        </button>

                        {item.driveWebViewLink ? (
                          <a
                            href={item.driveWebViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Mở file trên Google Drive (${item.driveFolderPath || 'VNPT'})`}
                            className="h-7 px-2 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Cloud className="w-3 h-3" />
                            <span>Drive</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={syncingDriveId === item.id}
                            onClick={() => void handleUploadToDrive(item)}
                            title={`Lưu vào Google Drive: ${
                              resolveContractDriveDestination({
                                contractDateISO: item.contractDateISO,
                                services: item.serviceName,
                              }).displayPath
                            }`}
                            className="h-7 px-2 rounded-md bg-white hover:bg-blue-50 text-slate-700 hover:text-[#005aab] border border-slate-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                          >
                            {syncingDriveId === item.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Cloud className="w-3 h-3 text-[#005aab]" />
                            )}
                            <span>Drive</span>
                          </button>
                        )}

                        {isPendingDraft && onConvertDraftToRecord && (
                          <button
                            type="button"
                            onClick={() => onConvertDraftToRecord(item)}
                            className="h-7 px-2.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shadow-2xs"
                            title="Bấm Đã chốt để tạo công việc nhanh với đầy đủ dịch vụ đã tạo ở hợp đồng"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Đã chốt</span>
                          </button>
                        )}

                        {linkedRecord && (
                          <button
                            type="button"
                            onClick={() => onReExportRecord(linkedRecord)}
                            className="h-7 px-2 rounded-md bg-white hover:bg-blue-50 text-[#005aab] border border-slate-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            title="Mở hộp thoại Xuất Word để chỉnh sửa hoặc xuất lại"
                          >
                            <FileSignature className="w-3 h-3" />
                            <span>Xuất lại</span>
                          </button>
                        )}

                        {linkedRecord && (
                          <button
                            type="button"
                            onClick={() => onInspectRecord(linkedRecord)}
                            className="h-7 px-2 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-[11px] font-medium cursor-pointer"
                            title="Xem chi tiết công việc gốc"
                          >
                            Hồ sơ
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setEditingDraft(item.displayName);
                            setConfirmDeleteId(null);
                          }}
                          className="h-7 w-7 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 inline-flex items-center justify-center cursor-pointer"
                          title="Đổi tên hợp đồng"
                          aria-label="Đổi tên hợp đồng"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>

                        {isConfirmingDel ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleConfirmDelete(item)}
                              className="h-7 px-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Xóa
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-7 px-2 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(item.id)}
                            className="h-7 w-7 rounded-md bg-white hover:bg-rose-50 text-rose-600 border border-slate-300 hover:border-rose-300 inline-flex items-center justify-center cursor-pointer"
                            title="Xóa hợp đồng đã lưu"
                            aria-label="Xóa hợp đồng đã lưu"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ContractDocPreviewModal
        open={Boolean(previewTarget)}
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
        onOpenWordExportForRecord={(rec) => {
          setPreviewTarget(null);
          onReExportRecord(rec);
        }}
        showToast={showToast}
      />
    </section>
  );
};
