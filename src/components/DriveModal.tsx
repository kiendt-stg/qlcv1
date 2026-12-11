import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CloudUpload,
  Download,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  LogOut,
  X,
} from 'lucide-react';
import {
  DRIVE_VNPT_FOLDER_NAME,
  DriveFolderInfo,
  ensureVnptDriveFolder,
  getCachedVnptFolder,
  getCurrentDriveUser,
  getDriveAutoSaveEnabled,
  isDriveConnected,
  setDriveAutoSaveEnabled,
  signInToGoogleDrive,
  signOutGoogleDrive,
  uploadBlobToVnptDrive,
} from '../services/googleDrive';
import { ToastType } from '../types';

interface DriveModalProps {
  open: boolean;
  onClose: () => void;
  driveConnected: boolean;
  driveUserEmail: string;
  onDownloadBackup: () => void;
  buildBackupBlob: () => { blob: Blob; fileName: string };
  showToast: (msg: string, type?: ToastType) => void;
  onDriveStateChange?: () => void;
}

export const DriveModal: React.FC<DriveModalProps> = ({
  open,
  onClose,
  driveConnected,
  driveUserEmail,
  onDownloadBackup,
  buildBackupBlob,
  showToast,
  onDriveStateChange,
}) => {
  const [connecting, setConnecting] = useState(false);
  const [uploadingBackup, setUploadingBackup] = useState(false);
  const [autoSaveContracts, setAutoSaveContracts] = useState<boolean>(() =>
    getDriveAutoSaveEnabled()
  );
  const [vnptFolder, setVnptFolder] = useState<DriveFolderInfo | null>(() =>
    getCachedVnptFolder()
  );
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDisconnect(false);
    setAutoSaveContracts(getDriveAutoSaveEnabled());
    if (isDriveConnected()) {
      void ensureVnptDriveFolder()
        .then((folder) => setVnptFolder(folder))
        .catch(() => {
          // ignore silent check errors
        });
    } else {
      setVnptFolder(null);
    }
  }, [open, driveConnected]);

  if (!open) return null;

  const activeEmail =
    driveUserEmail || getCurrentDriveUser()?.email || getCurrentDriveUser()?.displayName || '';

  const handleGoogleSignIn = async () => {
    setConnecting(true);
    try {
      const { user } = await signInToGoogleDrive();
      const folder = await ensureVnptDriveFolder();
      setVnptFolder(folder);
      onDriveStateChange?.();
      showToast(
        `Đã kết nối Google Drive (${user.email || 'Google'}) · Thư mục "${folder.name}" sẵn sàng!`,
        'success'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đăng nhập Google Drive.';
      showToast(msg, 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await signOutGoogleDrive();
      setVnptFolder(null);
      setConfirmDisconnect(false);
      onDriveStateChange?.();
      showToast('Đã ngắt kết nối Google Drive.', 'info');
    } catch {
      showToast('Không thể ngắt kết nối lúc này.', 'error');
    }
  };

  const handleUploadBackupToDrive = async () => {
    if (!isDriveConnected()) {
      showToast('Vui lòng đăng nhập Google Drive trước khi tải lên.', 'warning');
      return;
    }
    setUploadingBackup(true);
    try {
      const { blob, fileName } = buildBackupBlob();
      const res = await uploadBlobToVnptDrive({
        blob,
        fileName,
        mimeType: 'application/json',
      });
      setVnptFolder({
        id: res.folderId,
        name: res.folderName,
        webViewLink: res.folderWebViewLink,
      });
      showToast(`Đã tải file sao lưu lên thư mục "${res.folderName}" trên Google Drive!`, 'success');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể tải file lên Google Drive.';
      showToast(msg, 'error');
    } finally {
      setUploadingBackup(false);
    }
  };

  const handleToggleAutoSave = (checked: boolean) => {
    setAutoSaveContracts(checked);
    setDriveAutoSaveEnabled(checked);
    showToast(
      checked
        ? `Đã bật tự động lưu hợp đồng Word vào thư mục "${DRIVE_VNPT_FOLDER_NAME}" trên Google Drive.`
        : 'Đã tắt tự động lưu hợp đồng sang Google Drive (vẫn lưu lên Firebase).',
      'info'
    );
  };

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="animate-modal-dialog bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 sm:p-6 border border-slate-200 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Đồng Bộ Google Drive · Thư mục &ldquo;{DRIVE_VNPT_FOLDER_NAME}&rdquo;
              </h3>
              <p className="text-xs text-slate-500">
                Lưu hợp đồng Word song song với Firebase và sao lưu dữ liệu vào thư mục {DRIVE_VNPT_FOLDER_NAME}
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

        <div className="space-y-4">
          {!driveConnected ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center gap-3">
              <div className="text-xs text-slate-700 leading-relaxed max-w-md">
                Đăng nhập tài khoản Google để hệ thống tự động tìm (hoặc tạo nếu chưa có) thư mục{' '}
                <strong className="text-slate-900">{DRIVE_VNPT_FOLDER_NAME}</strong> trên Google Drive và lưu bản hợp đồng Word mỗi khi tạo.
              </div>
              <button
                type="button"
                disabled={connecting}
                onClick={() => void handleGoogleSignIn()}
                className="gsi-material-button"
              >
                <div className="gsi-material-button-state" />
                <div className="gsi-material-button-content-wrapper">
                  <div className="gsi-material-button-icon">
                    <svg
                      version="1.1"
                      xmlns="http://www.w3.org/2000/svg"
                      viewBox="0 0 48 48"
                    >
                      <path
                        fill="#EA4335"
                        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                      />
                      <path
                        fill="#4285F4"
                        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                      />
                      <path
                        fill="#34A853"
                        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                      />
                      <path fill="none" d="M0 0h48v48H0z" />
                    </svg>
                  </div>
                  <span className="gsi-material-button-contents">
                    {connecting ? 'Đang kết nối...' : 'Sign in with Google'}
                  </span>
                  <span className="gsi-material-button-hidden">Sign in with Google</span>
                </div>
              </button>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-emerald-900 truncate">
                      Đã kết nối: {activeEmail || 'Google Drive'}
                    </div>
                    <div className="text-[11px] text-emerald-700">
                      Thư mục đích: <strong>{vnptFolder?.name || DRIVE_VNPT_FOLDER_NAME}</strong>
                    </div>
                  </div>
                </div>

                {vnptFolder?.webViewLink && (
                  <a
                    href={vnptFolder.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-7 px-2.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <FolderOpen className="w-3.5 h-3.5" />
                    <span>Mở thư mục</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <label className="flex items-start gap-2 pt-2 border-t border-emerald-200/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSaveContracts}
                  onChange={(e) => handleToggleAutoSave(e.target.checked)}
                  className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                />
                <span className="text-xs text-slate-800 leading-snug">
                  Tự động tải bản hợp đồng Word (<code>.docx</code>) vào thư mục{' '}
                  <strong>{DRIVE_VNPT_FOLDER_NAME}</strong> trên Google Drive ngay khi bấm tạo &amp; lưu hợp đồng (song song với Firebase).
                </span>
              </label>

              {confirmDisconnect ? (
                <div className="p-2.5 rounded-lg bg-white border border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-rose-700 font-medium">
                    Ngắt kết nối Google Drive khỏi phiên hiện tại?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(false)}
                      className="px-2.5 py-1 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDisconnect()}
                      className="px-2.5 py-1 rounded-md bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer"
                    >
                      Xác nhận ngắt
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setConfirmDisconnect(true)}
                    className="text-[11px] font-semibold text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3 h-3" />
                    <span>Ngắt kết nối Google Drive</span>
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onDownloadBackup}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải JSON về máy</span>
            </button>
            <button
              type="button"
              disabled={!driveConnected || uploadingBackup}
              onClick={() => void handleUploadBackupToDrive()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold shadow-xs transition flex items-center gap-1.5 cursor-pointer"
            >
              {uploadingBackup ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CloudUpload className="w-4 h-4" />
              )}
              <span>
                {uploadingBackup
                  ? 'Đang tải lên...'
                  : `Sao lưu JSON vào "${DRIVE_VNPT_FOLDER_NAME}"`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
