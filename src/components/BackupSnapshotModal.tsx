import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArchiveRestore,
  CheckCircle2,
  Clock,
  Code2,
  DatabaseBackup,
  Download,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { safeStorage } from '../services/storage';
import { ContractRecord, SavedCustomerEntry, ToastType } from '../types';
import { downloadCleanSourceCodeZip } from '../utils/telegramBotApi';

export interface WorkspaceBackupPayload {
  version: number;
  createdAt: string;
  username: string;
  label: string;
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  services: string[];
  docStatuses: string[];
  lockedPeriods: Record<string, boolean>;
  monthlyTarget?: number;
}

interface StoredBackupSnapshot {
  id: string;
  createdAt: string;
  label: string;
  recordCount: number;
  customerCount: number;
  sizeKb: number;
  payload: WorkspaceBackupPayload;
}

export type BackupRestoreMode = 'merge' | 'replace';

interface BackupSnapshotModalProps {
  open: boolean;
  username: string;
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  services: string[];
  docStatuses: string[];
  lockedPeriods: Record<string, boolean>;
  monthlyTarget?: number;
  onClose: () => void;
  onRestoreBackup: (payload: WorkspaceBackupPayload, mode: BackupRestoreMode) => Promise<void>;
  showToast: (msg: string, type?: ToastType) => void;
}

const MAX_LOCAL_SNAPSHOTS = 6;

function getSnapshotsStorageKey(username: string): string {
  return `vnpt_backup_snapshots_v1_${(username || 'default').toLowerCase()}`;
}

function loadLocalSnapshots(username: string): StoredBackupSnapshot[] {
  try {
    const raw = safeStorage.getItem(getSnapshotsStorageKey(username));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredBackupSnapshot[]) : [];
  } catch {
    return [];
  }
}

function saveLocalSnapshots(username: string, list: StoredBackupSnapshot[]): boolean {
  const key = getSnapshotsStorageKey(username);
  let trimmed = list.slice(0, MAX_LOCAL_SNAPSHOTS);
  while (trimmed.length > 0) {
    try {
      const serialized = JSON.stringify(trimmed);
      localStorage.setItem(key, serialized);
      return true;
    } catch {
      // Storage quota tight — drop oldest snapshot and retry
      trimmed = trimmed.slice(0, trimmed.length - 1);
    }
  }
  return false;
}

function formatDateTimeVN(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(
    2,
    '0'
  )}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

function normalizeImportedBackupJson(
  rawObj: unknown,
  fallbackUsername: string
): WorkspaceBackupPayload | null {
  if (!rawObj || typeof rawObj !== 'object') return null;
  const obj = rawObj as Record<string, unknown>;
  const rawRecords = Array.isArray(obj.records) ? (obj.records as ContractRecord[]) : null;
  if (!rawRecords) return null;

  const validRecords = rawRecords.filter(
    (r) => r && typeof r === 'object' && typeof r.id === 'string' && r.id.trim().length > 0
  );
  const savedCustomers = Array.isArray(obj.savedCustomers)
    ? (obj.savedCustomers as SavedCustomerEntry[]).filter((c) => c && typeof c === 'object')
    : [];
  const services = Array.isArray(obj.services)
    ? (obj.services as string[]).filter((s) => typeof s === 'string' && s.trim().length > 0)
    : [];
  const docStatuses = Array.isArray(obj.docStatuses)
    ? (obj.docStatuses as string[]).filter((s) => typeof s === 'string' && s.trim().length > 0)
    : [];
  const lockedPeriods =
    obj.lockedPeriods && typeof obj.lockedPeriods === 'object' && !Array.isArray(obj.lockedPeriods)
      ? (obj.lockedPeriods as Record<string, boolean>)
      : {};

  return {
    version: Number(obj.version) || 1,
    createdAt:
      typeof obj.createdAt === 'string'
        ? obj.createdAt
        : typeof obj.exportedAt === 'string'
          ? obj.exportedAt
          : new Date().toISOString(),
    username:
      typeof obj.username === 'string' && obj.username.trim()
        ? obj.username
        : fallbackUsername,
    label:
      typeof obj.label === 'string' && obj.label.trim()
        ? obj.label
        : 'Bản sao lưu nhập từ file JSON',
    records: validRecords,
    savedCustomers,
    services,
    docStatuses,
    lockedPeriods,
    monthlyTarget:
      typeof obj.monthlyTarget === 'number' && obj.monthlyTarget > 0
        ? obj.monthlyTarget
        : undefined,
  };
}

export const BackupSnapshotModal: React.FC<BackupSnapshotModalProps> = ({
  open,
  username,
  records,
  savedCustomers,
  services,
  docStatuses,
  lockedPeriods,
  monthlyTarget,
  onClose,
  onRestoreBackup,
  showToast,
}) => {
  const [snapshots, setSnapshots] = useState<StoredBackupSnapshot[]>([]);
  const [snapshotLabel, setSnapshotLabel] = useState('');
  const [pendingRestore, setPendingRestore] = useState<{
    sourceName: string;
    payload: WorkspaceBackupPayload;
  } | null>(null);
  const [restoreMode, setRestoreMode] = useState<BackupRestoreMode>('merge');
  const [isRestoring, setIsRestoring] = useState(false);
  const [isExportingSource, setIsExportingSource] = useState(false);
  const [keepAuthorCredit, setKeepAuthorCredit] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSnapshots(loadLocalSnapshots(username));
    setSnapshotLabel('');
    setPendingRestore(null);
    setRestoreMode('merge');
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, username, onClose]);

  if (!open) return null;

  const buildCurrentPayload = (label: string): WorkspaceBackupPayload => ({
    version: 2,
    createdAt: new Date().toISOString(),
    username,
    label: label.trim() || `Mốc sao lưu ${formatDateTimeVN(new Date().toISOString())}`,
    records,
    savedCustomers,
    services,
    docStatuses,
    lockedPeriods,
    monthlyTarget,
  });

  const handleCreateLocalSnapshot = (customLabel?: string) => {
    const payload = buildCurrentPayload(customLabel ?? snapshotLabel);
    const serialized = JSON.stringify(payload);
    const sizeKb = Math.max(1, Math.round(new Blob([serialized]).size / 1024));
    const entry: StoredBackupSnapshot = {
      id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: payload.createdAt,
      label: payload.label,
      recordCount: payload.records.length,
      customerCount: payload.savedCustomers.length,
      sizeKb,
      payload,
    };
    const nextList = [entry, ...snapshots].slice(0, MAX_LOCAL_SNAPSHOTS);
    const saved = saveLocalSnapshots(username, nextList);
    if (!saved) {
      showToast(
        'Bộ nhớ trình duyệt gần đầy — vui lòng dùng nút "Tải file JSON" để lưu an toàn về máy.',
        'warning'
      );
      return false;
    }
    setSnapshots(loadLocalSnapshots(username));
    if (!customLabel) {
      setSnapshotLabel('');
      showToast(`Đã tạo mốc sao lưu "${entry.label}" (${entry.recordCount} HĐ)!`, 'success');
    }
    return true;
  };

  const handleDownloadJsonFile = (payloadToDownload?: WorkspaceBackupPayload) => {
    const payload = payloadToDownload || buildCurrentPayload('Sao lưu thủ công về máy');
    const dt = new Date(payload.createdAt);
    const stamp = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}${String(
      dt.getDate()
    ).padStart(2, '0')}_${String(dt.getHours()).padStart(2, '0')}${String(
      dt.getMinutes()
    ).padStart(2, '0')}`;
    const safeUser = (username || 'vnpt').replace(/[^a-zA-Z0-9_-]+/g, '_');
    const fileName = `VNPT_Backup_${safeUser}_${stamp}.json`;
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
    showToast(`Đã tải file sao lưu an toàn: ${fileName}`, 'success');
  };

  const handleExportCleanSourceCode = async () => {
    setIsExportingSource(true);
    try {
      const res = await downloadCleanSourceCodeZip({ keepAuthorCredit });
      showToast(
        `Đã xuất mã nguồn thô sạch: ${res.fileName} (${res.fileCount} tệp · ${res.sizeKb} KB, không kèm dữ liệu đã nhập).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất gói mã nguồn thô.',
        'error'
      );
    } finally {
      setIsExportingSource(false);
    }
  };

  const handleDeleteSnapshot = (id: string) => {
    const nextList = snapshots.filter((s) => s.id !== id);
    saveLocalSnapshots(username, nextList);
    setSnapshots(nextList);
    showToast('Đã xóa mốc sao lưu cục bộ.', 'info');
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const normalized = normalizeImportedBackupJson(parsed, username);
      if (!normalized) {
        showToast('File JSON không đúng cấu trúc sao lưu hợp đồng VNPT.', 'error');
        return;
      }
      setPendingRestore({
        sourceName: file.name,
        payload: normalized,
      });
      setRestoreMode('merge');
    } catch {
      showToast('Không thể đọc file JSON sao lưu. Vui lòng kiểm tra lại tệp.', 'error');
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingRestore || isRestoring) return;
    setIsRestoring(true);
    try {
      // Automatically create a safety checkpoint before restoring
      handleCreateLocalSnapshot(`Tự động lưu trước khi khôi phục`);
      await onRestoreBackup(pendingRestore.payload, restoreMode);
      setPendingRestore(null);
      onClose();
    } catch {
      showToast('Khôi phục dữ liệu gặp lỗi. Dữ liệu hiện tại vẫn được bảo toàn.', 'error');
    } finally {
      setIsRestoring(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[92] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#005aab] border border-blue-200 flex items-center justify-center shrink-0">
              <DatabaseBackup className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Sao lưu An toàn &amp; Khôi phục theo mốc
              </h3>
              <p className="text-[11px] text-slate-500 tabular-nums">
                Hiện tại: {records.length} hợp đồng · {savedCustomers.length} khách hàng danh bạ
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {/* Quick Backup Controls */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={snapshotLabel}
                onChange={(e) => setSnapshotLabel(e.target.value)}
                placeholder="Ghi chú mốc sao lưu (vd: Trước khi chốt sổ T03/2026)..."
                className="flex-1 h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs"
              />
              <button
                type="button"
                onClick={() => handleCreateLocalSnapshot()}
                className="h-9 px-3.5 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Tạo mốc sao lưu</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/80">
              <button
                type="button"
                onClick={() => handleDownloadJsonFile()}
                className="h-8 px-3 rounded-lg bg-white hover:bg-blue-50 text-[#005aab] border border-blue-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải file JSON về máy</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5 text-amber-600" />
                <span>Nhập file JSON để khôi phục</span>
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* Export Sanitized Raw Source Code (Idea Sharing) */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <div className="space-y-0.5">
                <div className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                  <Code2 className="w-4 h-4 text-emerald-700" />
                  <span>Xuất mã nguồn thô (.ZIP) để chia sẻ ý tưởng</span>
                </div>
                <p className="text-[11px] text-emerald-900/80 leading-relaxed">
                  Tự động gỡ bỏ 100% dữ liệu hợp đồng/khách hàng, cấu hình Firebase thật, số tài khoản ngân hàng, SĐT, khóa API và chuyển sang chế độ Demo cục bộ.
                </p>
              </div>
              <button
                type="button"
                disabled={isExportingSource}
                onClick={() => void handleExportCleanSourceCode()}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                {isExportingSource ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{isExportingSource ? 'Đang đóng gói...' : 'Tải mã nguồn thô (.ZIP)'}</span>
              </button>
            </div>
            <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={keepAuthorCredit}
                onChange={(e) => setKeepAuthorCredit(e.target.checked)}
                className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
              />
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Giữ tên tác giả trong phần Giới thiệu (vẫn ẩn toàn bộ dữ liệu, DB, STK &amp; SĐT)</span>
            </label>
          </div>

          {/* Pending Restore Confirmation Box */}
          {pendingRestore && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      Xác nhận khôi phục từ: {pendingRestore.sourceName}
                    </div>
                    <div className="text-[11px] text-slate-600 mt-0.5 tabular-nums">
                      Bản sao lưu ngày {formatDateTimeVN(pendingRestore.payload.createdAt)} ·{' '}
                      <strong>{pendingRestore.payload.records.length}</strong> hợp đồng (hiện có{' '}
                      {records.length}) ·{' '}
                      <strong>{pendingRestore.payload.savedCustomers.length}</strong> khách hàng
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setRestoreMode('merge')}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    restoreMode === 'merge'
                      ? 'bg-white border-emerald-500 ring-1 ring-emerald-500'
                      : 'bg-white/70 border-slate-200 hover:bg-white'
                  }`}
                >
                  <div className="font-bold text-emerald-800 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Gộp an toàn (Khuyên dùng)</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    Bổ sung các hợp đồng &amp; khách hàng bị thiếu mà không xóa các hợp đồng mới tạo sau mốc này.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setRestoreMode('replace')}
                  className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    restoreMode === 'replace'
                      ? 'bg-white border-amber-500 ring-1 ring-amber-500'
                      : 'bg-white/70 border-slate-200 hover:bg-white'
                  }`}
                >
                  <div className="font-bold text-amber-800 flex items-center gap-1.5">
                    <ArchiveRestore className="w-3.5 h-3.5" />
                    <span>Khôi phục nguyên trạng</span>
                  </div>
                  <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                    Đưa toàn bộ dữ liệu về đúng thời điểm bản sao lưu (tự lưu 1 mốc dự phòng trước khi thay thế).
                  </p>
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setPendingRestore(null)}
                  className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isRestoring}
                  onClick={() => void handleConfirmRestore()}
                  className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isRestoring ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArchiveRestore className="w-3.5 h-3.5" />
                  )}
                  <span>{isRestoring ? 'Đang khôi phục...' : 'Xác nhận khôi phục'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Local Snapshots List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-900">
                Các mốc sao lưu trên thiết bị ({snapshots.length}/{MAX_LOCAL_SNAPSHOTS})
              </h4>
              <span className="text-[11px] text-slate-500">
                Nên tải thêm file JSON về máy khi chốt sổ cuối tháng
              </span>
            </div>

            {snapshots.length === 0 ? (
              <div className="border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                Chưa có mốc sao lưu nào trên thiết bị này. Nhấn <strong>&ldquo;Tạo mốc sao lưu&rdquo;</strong> để chụp nhanh dữ liệu hiện tại chỉ với 1 chạm.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
                {snapshots.map((snap) => (
                  <div
                    key={snap.id}
                    className="p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors tabular-nums"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-bold text-slate-900 truncate">{snap.label}</div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3 h-3 text-slate-400" />
                          {formatDateTimeVN(snap.createdAt)}
                        </span>
                        <span>·</span>
                        <span>{snap.recordCount} hợp đồng</span>
                        <span>·</span>
                        <span>{snap.customerCount} danh bạ KH</span>
                        <span>·</span>
                        <span>~{snap.sizeKb} KB</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPendingRestore({
                            sourceName: snap.label,
                            payload: snap.payload,
                          })
                        }
                        className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <ArchiveRestore className="w-3.5 h-3.5" />
                        <span>Khôi phục</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadJsonFile(snap.payload)}
                        title="Tải mốc sao lưu này dạng file JSON"
                        className="w-7 h-7 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteSnapshot(snap.id)}
                        title="Xóa mốc sao lưu cục bộ"
                        className="w-7 h-7 rounded-md bg-white hover:bg-rose-50 text-slate-400 hover:text-rose-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
