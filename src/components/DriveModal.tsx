import React, { useEffect, useState } from 'react';
import { CloudUpload, HardDrive, Info, X } from 'lucide-react';

interface DriveModalProps {
  open: boolean;
  googleClientId: string;
  onClose: () => void;
  onSaveClientId: (clientId: string) => Promise<void>;
  onDownloadBackup: () => void;
}

export const DriveModal: React.FC<DriveModalProps> = ({
  open,
  googleClientId,
  onClose,
  onSaveClientId,
  onDownloadBackup,
}) => {
  const [clientIdDraft, setClientIdDraft] = useState(googleClientId);

  useEffect(() => {
    if (open) {
      setClientIdDraft(googleClientId || '');
    }
  }, [open, googleClientId]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-6 border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <HardDrive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Đồng Bộ & Sao Lưu Google Drive
              </h3>
              <p className="text-xs text-slate-500">
                Lưu trữ file sao lưu JSON/Excel trực tiếp lên Google Drive cá nhân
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

        <div className="space-y-4 mt-4">
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-100 text-xs text-slate-700 space-y-1.5">
            <p className="font-semibold text-blue-900 flex items-center gap-1.5">
              <Info className="w-4 h-4 text-blue-600" />
              <span>Trạng thái lưu tự động:</span>
            </p>
            <p>
              Dữ liệu của bạn luôn được <strong>tự động lưu tức thì lên Đám mây (Cloud)</strong> mỗi khi nhập liệu hoặc trước khi đóng trình duyệt. Bạn có thể kết nối thêm Google Drive để xuất file dự phòng định kỳ.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Google OAuth Client ID (Tùy chọn cho API Drive)
            </label>
            <input
              type="text"
              value={clientIdDraft}
              onChange={(e) => setClientIdDraft(e.target.value)}
              placeholder="xxxxxxxxxxxx-xxxxxxxxxxxxxxxx.apps.googleusercontent.com"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => onSaveClientId(clientIdDraft.trim())}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold transition cursor-pointer"
            >
              Lưu cấu hình Client ID
            </button>
            <button
              type="button"
              onClick={onDownloadBackup}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm transition flex items-center gap-1.5 cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" />
              <span>Tải lên Google Drive ngay</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
