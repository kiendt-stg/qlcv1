import React, { useEffect, useState } from 'react';
import { Check, KeyRound, ShieldAlert, X } from 'lucide-react';
import { appendAuditLog, fetchUserByUsername, saveFullUserData } from '../services/storage';

interface ChangePasswordModalProps {
  open: boolean;
  isForced: boolean;
  reason?: string;
  username: string;
  onClose: () => void;
  onSuccess: () => void;
}

export const ChangePasswordModal: React.FC<ChangePasswordModalProps> = ({
  open,
  isForced,
  reason = '',
  username,
  onClose,
  onSuccess,
}) => {
  const [currentPwd, setCurrentPwd] = useState('');
  const [newPwd, setNewPwd] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) {
      setCurrentPwd('');
      setNewPwd('');
      setConfirmPwd('');
      setError('');
    }
  }, [open]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (newPwd.length < 4) {
      setError('Mật khẩu mới phải có ít nhất 4 ký tự.');
      return;
    }
    if (newPwd !== confirmPwd) {
      setError('Mật khẩu xác nhận không khớp với mật khẩu mới.');
      return;
    }
    if (newPwd === currentPwd) {
      setError('Mật khẩu mới không được trùng với mật khẩu hiện tại.');
      return;
    }

    setSubmitting(true);
    try {
      const userData = await fetchUserByUsername(username);
      if (!userData || String(userData.password) !== String(currentPwd)) {
        setError('Mật khẩu hiện tại không chính xác.');
        return;
      }

      await saveFullUserData(username, {
        password: newPwd,
        mustChangePassword: false,
        passwordResetReason: '',
        passwordResetAt: '',
      });
      void appendAuditLog(username, {
        actorUsername: username,
        actorDisplayName: userData.displayName || username,
        targetUsername: username,
        targetDisplayName: userData.displayName || username,
        category: 'security',
        action: 'Đổi mật khẩu tài khoản',
        summary: isForced
          ? 'Đổi mật khẩu mới bắt buộc ngay sau khi đăng nhập'
          : 'Người dùng cập nhật mật khẩu mới',
      });
      onSuccess();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[95] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
              <KeyRound className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Đổi Mật Khẩu Tài Khoản</h3>
              <p className="text-xs text-slate-500">
                Cập nhật mật khẩu bảo mật cho tài khoản của bạn
              </p>
            </div>
          </div>
          {!isForced && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {isForced && (
          <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              {reason === 'admin_default' ? (
                <>
                  Đây là lần đầu đăng nhập tài khoản <strong>Admin</strong> bằng mật khẩu mặc định. Vui lòng đổi sang mật khẩu mới để bảo mật hệ thống.
                </>
              ) : (
                <>
                  Bạn đang đăng nhập bằng <strong>mật khẩu tạm thời (8 số)</strong>. Vui lòng nhập mã 8 số vào ô <em>Mật khẩu hiện tại</em> và đặt mật khẩu mới ngay để tiếp tục.
                </>
              )}
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mật khẩu hiện tại <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={currentPwd}
              onChange={(e) => setCurrentPwd(e.target.value)}
              placeholder="Nhập mật khẩu đang sử dụng"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Mật khẩu mới (Tối thiểu 4 ký tự) <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              required
              minLength={4}
              autoComplete="new-password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="Nhập mật khẩu mới"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Nhập lại mật khẩu mới <span className="text-red-500">*</span>
            </label>
            <input
              type="password"
              required
              minLength={4}
              autoComplete="new-password"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              placeholder="Xác nhận lại mật khẩu mới"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
            {!isForced && (
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Hủy bỏ
              </button>
            )}
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition flex items-center gap-1.5 cursor-pointer disabled:opacity-70"
            >
              <Check className="w-4 h-4" />
              <span>{submitting ? 'Đang lưu...' : 'Lưu Mật Khẩu Mới'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
