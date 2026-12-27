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
  RefreshCw,
  X,
} from 'lucide-react';
import {
  DRIVE_VNPT_2027_FOLDER_NAME,
  DRIVE_VNPT_FOLDER_NAME,
  DriveFolderInfo,
  ensureDriveAccessToken,
  ensureNamedRootDriveFolder,
  ensureVnptDriveFolder,
  getCachedVnptFolder,
  getCurrentDriveUser,
  getDriveAutoBackupOnLogin,
  getDriveAutoSaveEnabled,
  getDriveOrganizeByMonthAndService,
  getLinkedDriveEmail,
  hasDriveSyncConfigured,
  isDriveConnected,
  setDriveAutoBackupOnLogin,
  setDriveAutoSaveEnabled,
  setDriveOrganizeByMonthAndService,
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
  const [autoBackupOnLogin, setAutoBackupOnLogin] = useState<boolean>(() =>
    getDriveAutoBackupOnLogin()
  );
  const [organizeByMonthService, setOrganizeByMonthService] = useState<boolean>(() =>
    getDriveOrganizeByMonthAndService()
  );
  const [vnptFolder, setVnptFolder] = useState<DriveFolderInfo | null>(() =>
    getCachedVnptFolder()
  );
  const [vnpt2027Folder, setVnpt2027Folder] = useState<DriveFolderInfo | null>(null);
  const [creating2027Folder, setCreating2027Folder] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  useEffect(() => {
    if (!open) return;
    setConfirmDisconnect(false);
    setAutoSaveContracts(getDriveAutoSaveEnabled());
    setAutoBackupOnLogin(getDriveAutoBackupOnLogin());
    setOrganizeByMonthService(getDriveOrganizeByMonthAndService());
    if (isDriveConnected()) {
      void ensureVnptDriveFolder()
        .then((folder) => setVnptFolder(folder))
        .catch(() => {
          // ignore silent check errors
        });
    } else {
      setVnptFolder(getCachedVnptFolder());
    }
  }, [open, driveConnected]);

  if (!open) return null;

  const activeEmail =
    driveUserEmail ||
    getLinkedDriveEmail() ||
    getCurrentDriveUser()?.email ||
    getCurrentDriveUser()?.displayName ||
    '';
  const isLinkedConfigured = driveConnected || hasDriveSyncConfigured();

  const handleGoogleSignIn = async () => {
    setConnecting(true);
    try {
      const { email } = await signInToGoogleDrive(activeEmail || undefined);
      const folder = await ensureVnptDriveFolder();
      setVnptFolder(folder);
      onDriveStateChange?.();
      showToast(
        `Đã kết nối Google Drive (${email || 'Google'}) · Thư mục "${folder.name}" tự lưu mọi thiết bị!`,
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

  const handleRefreshSession = async () => {
    setConnecting(true);
    try {
      const token = await ensureDriveAccessToken({
        interactiveIfNeeded: true,
        hintEmail: activeEmail || undefined,
      });
      if (token) {
        const folder = await ensureVnptDriveFolder(token);
        setVnptFolder(folder);
        onDriveStateChange?.();
        showToast('Đã làm mới kết nối Google Drive thành công!', 'success');
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể làm mới phiên Google Drive.';
      showToast(msg, 'error');
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    try {
      await signOutGoogleDrive();
      setVnptFolder(null);
      setVnpt2027Folder(null);
      setConfirmDisconnect(false);
      onDriveStateChange?.();
      showToast('Đã ngắt kết nối Google Drive trên tất cả tài khoản.', 'info');
    } catch {
      showToast('Không thể ngắt kết nối lúc này.', 'error');
    }
  };

  const handleEnsureVnpt2027Folder = async () => {
    if (!isLinkedConfigured) {
      showToast('Vui lòng đăng nhập Google Drive trước.', 'warning');
      return;
    }
    setCreating2027Folder(true);
    try {
      const folder = await ensureNamedRootDriveFolder(
        DRIVE_VNPT_2027_FOLDER_NAME,
        undefined,
        true
      );
      setVnpt2027Folder(folder);
      onDriveStateChange?.();
      showToast(
        `Đã sẵn sàng thư mục "${folder.name}" trên Google Drive (áp dụng tự động từ 01/01/2027).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : `Không thể tạo thư mục "${DRIVE_VNPT_2027_FOLDER_NAME}".`,
        'error'
      );
    } finally {
      setCreating2027Folder(false);
    }
  };

  const handleUploadBackupToDrive = async () => {
    if (!isLinkedConfigured) {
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
        interactiveAuthFallback: true,
      });
      setVnptFolder({
        id: res.folderId,
        name: res.folderName,
        webViewLink: res.folderWebViewLink,
      });
      onDriveStateChange?.();
      showToast(
        `Đã tải file sao lưu lên thư mục "${res.folderName}" trên Google Drive!`,
        'success'
      );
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
        ? `Đã bật tự động lưu hợp đồng Word vào thư mục "${DRIVE_VNPT_FOLDER_NAME}" trên mọi tài khoản & trình duyệt.`
        : 'Đã tắt tự động lưu hợp đồng sang Google Drive (vẫn lưu lên Firebase).',
      'info'
    );
  };

  const handleToggleAutoBackupOnLogin = (checked: boolean) => {
    setAutoBackupOnLogin(checked);
    setDriveAutoBackupOnLogin(checked);
    showToast(
      checked
        ? `Đã bật tự động sao lưu dữ liệu (JSON) vào thư mục "${DRIVE_VNPT_FOLDER_NAME}" khi đăng nhập.`
        : 'Đã tắt tự động sao lưu JSON khi đăng nhập.',
      'info'
    );
  };

  const handleToggleOrganizeByMonthService = (checked: boolean) => {
    setOrganizeByMonthService(checked);
    setDriveOrganizeByMonthAndService(checked);
    showToast(
      checked
        ? `Đã bật tự động tạo thư mục theo Tháng & Loại dịch vụ trong "${DRIVE_VNPT_2027_FOLDER_NAME}" (từ 01/01/2027).`
        : `Đã tắt chia thư mục con — từ 01/01/2027 hợp đồng sẽ lưu trực tiếp vào "${DRIVE_VNPT_2027_FOLDER_NAME}".`,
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
                Đồng bộ cấu hình tự lưu vào thư mục {DRIVE_VNPT_FOLDER_NAME} trên mọi tài khoản &amp; trình duyệt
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
          {!isLinkedConfigured ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center text-center gap-3">
              <div className="text-xs text-slate-700 leading-relaxed max-w-md">
                Đăng nhập tài khoản Google một lần để hệ thống ghi nhớ liên kết thư mục{' '}
                <strong className="text-slate-900">{DRIVE_VNPT_FOLDER_NAME}</strong> trên đám mây, tự động làm mới phiên &amp; sao lưu trên mọi tài khoản, mọi trình duyệt.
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
                      {driveConnected
                        ? `Đang kết nối: ${activeEmail || 'Google Drive'}`
                        : `Đã liên kết tự động: ${activeEmail || 'Google Drive'}`}
                    </div>
                    <div className="text-[11px] text-emerald-700">
                      Thư mục đích: <strong>{vnptFolder?.name || DRIVE_VNPT_FOLDER_NAME}</strong>
                      {!driveConnected && ' · Tự xác thực lại khi tải file'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!driveConnected && (
                    <button
                      type="button"
                      disabled={connecting}
                      onClick={() => void handleRefreshSession()}
                      className="h-7 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {connecting ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3 h-3" />
                      )}
                      <span>Kích hoạt ngay</span>
                    </button>
                  )}
                  {vnptFolder?.webViewLink && (
                    <a
                      href={vnptFolder.webViewLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-7 px-2.5 rounded-lg bg-white hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      <span>Mở thư mục</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-emerald-200/70">
                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoSaveContracts}
                    onChange={(e) => handleToggleAutoSave(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                  />
                  <span className="text-xs text-slate-800 leading-snug">
                    Tự động lưu hợp đồng Word (<code>.docx</code>) vào thư mục{' '}
                    <strong>{DRIVE_VNPT_FOLDER_NAME}</strong> ngay khi tạo &amp; lưu hợp đồng (áp dụng mọi tài khoản &amp; trình duyệt).
                  </span>
                </label>

                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={organizeByMonthService}
                    onChange={(e) => handleToggleOrganizeByMonthService(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                  />
                  <span className="text-xs text-slate-800 leading-snug">
                    Từ <strong>01/01/2027</strong>: tự động chuyển sang thư mục{' '}
                    <strong>{DRIVE_VNPT_2027_FOLDER_NAME}</strong> và chia theo{' '}
                    <strong>Tháng</strong> &amp; <strong>Loại dịch vụ</strong> (đến hết 31/12/2026 vẫn lưu vào{' '}
                    <strong>{DRIVE_VNPT_FOLDER_NAME}</strong> như cũ).
                  </span>
                </label>

                <div className="ml-6 px-2.5 py-2 rounded-lg bg-white/90 border border-emerald-200/80 text-[11px] text-slate-700 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-800">
                      Lộ trình lưu Google Drive:
                    </span>
                    {vnpt2027Folder?.webViewLink ? (
                      <a
                        href={vnpt2027Folder.webViewLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2 py-0.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold inline-flex items-center gap-1"
                      >
                        <FolderOpen className="w-3 h-3" />
                        <span>Mở {DRIVE_VNPT_2027_FOLDER_NAME}</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    ) : (
                      <button
                        type="button"
                        disabled={creating2027Folder}
                        onClick={() => void handleEnsureVnpt2027Folder()}
                        className="px-2 py-0.5 rounded-md bg-[#005aab] hover:bg-[#004687] disabled:opacity-60 text-white text-[10.5px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {creating2027Folder ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <FolderOpen className="w-3 h-3" />
                        )}
                        <span>
                          {creating2027Folder
                            ? 'Đang tạo...'
                            : `Tạo sẵn "${DRIVE_VNPT_2027_FOLDER_NAME}"`}
                        </span>
                      </button>
                    )}
                  </div>
                  <div className="font-mono text-[10.5px] text-slate-600 leading-relaxed space-y-0.5">
                    <div>
                      • Đến 31/12/2026: <strong className="text-slate-800">{DRIVE_VNPT_FOLDER_NAME}</strong> (giữ nguyên như cũ)
                    </div>
                    {organizeByMonthService ? (
                      <>
                        <div>
                          • Từ 01/01/2027:{' '}
                          <strong className="text-emerald-800">
                            {DRIVE_VNPT_2027_FOLDER_NAME} / Tháng 01-2027 / CA
                          </strong>
                        </div>
                        <div className="pl-3 text-slate-500">
                          {DRIVE_VNPT_2027_FOLDER_NAME} / Tháng 01-2027 / HDDT · BHXH · SmartCA …
                        </div>
                        <div className="pl-3 text-slate-500">
                          {DRIVE_VNPT_2027_FOLDER_NAME} / Tháng 02-2027 / … (tự tạo khi qua tháng mới)
                        </div>
                      </>
                    ) : (
                      <div>
                        • Từ 01/01/2027:{' '}
                        <strong className="text-emerald-800">{DRIVE_VNPT_2027_FOLDER_NAME}</strong> (lưu trực tiếp)
                      </div>
                    )}
                  </div>
                </div>

                <label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoBackupOnLogin}
                    onChange={(e) => handleToggleAutoBackupOnLogin(e.target.checked)}
                    className="mt-0.5 rounded border-emerald-400 text-emerald-600"
                  />
                  <span className="text-xs text-slate-800 leading-snug">
                    Tự động đồng bộ bản sao lưu dữ liệu (JSON) vào thư mục{' '}
                    <strong>{DRIVE_VNPT_FOLDER_NAME}</strong> khi đăng nhập trên trình duyệt đã cấp quyền.
                  </span>
                </label>
              </div>

              {confirmDisconnect ? (
                <div className="p-2.5 rounded-lg bg-white border border-rose-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-rose-700 font-medium">
                    Gỡ liên kết Google Drive khỏi toàn bộ tài khoản?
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
                      Xác nhận gỡ
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={connecting}
                    onClick={() => void handleGoogleSignIn()}
                    className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                  >
                    Đổi tài khoản Google khác
                  </button>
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
              disabled={!isLinkedConfigured || uploadingBackup}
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
