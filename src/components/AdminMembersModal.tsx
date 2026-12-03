import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  ONLINE_ACTIVE_WINDOW_MS,
} from '../constants';
import { listAllAdminMembers, saveFullUserData } from '../services/storage';
import { ToastType, UserAccountData } from '../types';
import {
  createDefaultProfile,
  formatOnlineDuration,
  formatRemainingRestoreTime,
  formatVND,
} from '../utils/formatters';

interface AdminMembersModalProps {
  open: boolean;
  viewedMemberUsername: string;
  currentSessionStartedAt: string | null;
  onClose: () => void;
  onInspectMember: (member: UserAccountData) => Promise<void>;
  onExitMemberView: () => Promise<void>;
  onRequestConfirm: (title: string, message: string, onOk: () => Promise<void> | void) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AdminMembersModal: React.FC<AdminMembersModalProps> = ({
  open,
  viewedMemberUsername,
  currentSessionStartedAt,
  onClose,
  onInspectMember,
  onExitMemberView,
  onRequestConfirm,
  showToast,
}) => {
  const [members, setMembers] = useState<UserAccountData[]>([]);
  const [viewMode, setViewMode] = useState<'active' | 'deleted'>('active');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Add Member Form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Reset Password sub-modal
  const [resetTarget, setResetTarget] = useState<{ username: string; displayName: string } | null>(
    null
  );
  const [resetNewPwd, setResetNewPwd] = useState('');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listAllAdminMembers();
      setMembers(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setViewMode('active');
      loadMembers();
    }
  }, [open, loadMembers]);

  const { activeMembers, deletedMembers } = useMemo(() => {
    const kw = search.trim().toLowerCase();
    const active = members.filter(
      (m) =>
        !m.deletedAt &&
        (!kw || m.username.includes(kw) || (m.displayName || '').toLowerCase().includes(kw))
    );
    const deleted = members.filter(
      (m) =>
        Boolean(m.deletedAt) &&
        (!kw || m.username.includes(kw) || (m.displayName || '').toLowerCase().includes(kw))
    );
    return { activeMembers: active, deletedMembers: deleted };
  }, [members, search]);

  const totalDeletedCount = useMemo(
    () => members.filter((m) => Boolean(m.deletedAt)).length,
    [members]
  );

  if (!open) return null;

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = newUsername.trim().toLowerCase();
    const dname = newDisplayName.trim();
    const pwd = newPassword;

    if (!uname || !dname || pwd.length < 4) {
      showToast('Vui lòng nhập đầy đủ username, họ tên và mật khẩu (>= 4 ký tự).', 'error');
      return;
    }
    if (members.some((m) => m.username === uname)) {
      showToast(`Tên đăng nhập "@${uname}" đã tồn tại.`, 'error');
      return;
    }

    const newMember: UserAccountData = {
      username: uname,
      displayName: dname,
      password: pwd,
      role: 'member',
      ...createDefaultProfile(),
      records: [],
      services: [...DEFAULT_SERVICES],
      docStatuses: [...DEFAULT_DOC_STATUSES],
      lockedPeriods: {},
      googleClientId: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveFullUserData(uname, newMember);
    setNewUsername('');
    setNewDisplayName('');
    setNewPassword('');
    showToast(`Đã thêm thành viên "${dname}" (@${uname}).`, 'success');
    await loadMembers();
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetNewPwd.length < 4) {
      showToast('Mật khẩu mới tối thiểu 4 ký tự.', 'error');
      return;
    }
    await saveFullUserData(resetTarget.username, { password: resetNewPwd });
    showToast(`Đã cập nhật mật khẩu mới cho @${resetTarget.username}.`, 'success');
    setResetTarget(null);
    setResetNewPwd('');
  };

  const handleSoftDelete = (m: UserAccountData) => {
    if (m.username === 'admin') return;
    onRequestConfirm(
      'Xóa tài khoản thành viên',
      `Tài khoản "${m.displayName}" (@${m.username}) sẽ được chuyển vào danh sách khôi phục trong 12 giờ trước khi xóa vĩnh viễn. Bạn có chắc chắn muốn xóa?`,
      async () => {
        await saveFullUserData(m.username, { deletedAt: new Date().toISOString() });
        if (viewedMemberUsername === m.username) {
          await onExitMemberView();
        }
        showToast(
          `Đã xóa thành viên @${m.username}. Có thể khôi phục trong vòng 12 giờ.`,
          'warning'
        );
        await loadMembers();
      }
    );
  };

  const handleRestore = async (m: UserAccountData) => {
    await saveFullUserData(m.username, { deletedAt: null });
    showToast(`Đã khôi phục tài khoản "${m.displayName}" (@${m.username}).`, 'success');
    await loadMembers();
  };

  const now = Date.now();

  return (
    <>
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[92] flex items-center justify-center p-4 overflow-y-auto">
        <div className="bg-white rounded-2xl shadow-2xl max-w-5xl w-full p-6 border border-slate-200 my-auto">
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Quản Trị Thành Viên & Xem Bảng Số Liệu
                </h3>
                <p className="text-xs text-slate-500">
                  Thêm thành viên mới, cấp lại mật khẩu khi quên, xóa thành viên hoặc xem bảng công việc của từng người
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

          <form
            onSubmit={handleAddMember}
            className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tên đăng nhập (Username) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) =>
                  setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                }
                placeholder="VD: nguyenvanb"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Họ và tên thành viên <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="VD: Nguyễn Văn B"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Mật khẩu khởi tạo <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 4 ký tự"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full h-9 py-1.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Thêm thành viên</span>
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm thành viên theo tên đăng nhập hoặc họ tên..."
                className="w-full h-9 pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('active')}
                className={`h-9 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  viewMode === 'active'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Đang hoạt động</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('deleted')}
                className={`h-9 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  viewMode === 'deleted'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Khôi phục tài khoản (12h)</span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px]">
                  {totalDeletedCount}
                </span>
              </button>
              <button
                type="button"
                onClick={loadMembers}
                className="h-9 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          {viewMode === 'active' ? (
            <div className="mt-3 rounded-2xl border border-slate-200 overflow-x-auto max-h-[50vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-800 text-white sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-3 font-bold w-12 text-center whitespace-nowrap">STT</th>
                    <th className="px-3 py-3 font-bold min-w-[180px] whitespace-nowrap">
                      Thành viên
                    </th>
                    <th className="px-3 py-3 font-bold whitespace-nowrap">Username</th>
                    <th className="px-3 py-3 font-bold text-center whitespace-nowrap">
                      Trạng thái
                    </th>
                    <th className="px-3 py-3 font-bold text-center whitespace-nowrap">Online</th>
                    <th className="px-3 py-3 font-bold text-center whitespace-nowrap">Số HĐ</th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                      Doanh thu trước thuế
                    </th>
                    <th className="px-3 py-3 font-bold text-center min-w-[230px] whitespace-nowrap">
                      Thao tác quản trị
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {activeMembers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Không tìm thấy thành viên nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    activeMembers.map((m, idx) => {
                      const totalPreTax = m.records.reduce(
                        (s, r) => s + (Number(r.feePreTax) || 0),
                        0
                      );
                      const isSelfAdmin = m.username === 'admin';
                      const isViewingThis =
                        viewedMemberUsername === m.username ||
                        (!viewedMemberUsername && isSelfAdmin);
                      const isOnline =
                        isSelfAdmin ||
                        Boolean(
                          m.lastActiveAt &&
                            now - new Date(m.lastActiveAt).getTime() <= ONLINE_ACTIVE_WINDOW_MS
                        );
                      const onlineDuration = isOnline
                        ? formatOnlineDuration(
                            isSelfAdmin ? currentSessionStartedAt || undefined : m.sessionStartedAt
                          )
                        : '';

                      return (
                        <tr key={m.username} className="hover:bg-slate-50 transition">
                          <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900">{m.displayName}</div>
                            {isSelfAdmin ? (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                                Quản trị viên
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Nhân viên KD</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700 whitespace-nowrap">
                            @{m.username}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            {isOnline ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-semibold">
                                <span className="w-2 h-2 rounded-full bg-slate-400" />
                                Offline
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-center text-[11px] font-semibold whitespace-nowrap ${
                              isOnline ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {isOnline ? onlineDuration || 'Vừa truy cập' : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800 whitespace-nowrap">
                            {m.records.length}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-blue-700 whitespace-nowrap">
                            {formatVND(totalPreTax)}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5 flex-nowrap">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isSelfAdmin) {
                                    await onExitMemberView();
                                    onClose();
                                  } else {
                                    await onInspectMember(m);
                                    onClose();
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                                  isViewingThis
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white'
                                }`}
                              >
                                {isViewingThis ? 'Đang xem' : 'Xem bảng số liệu'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({
                                    username: m.username,
                                    displayName: m.displayName,
                                  });
                                  setResetNewPwd('');
                                }}
                                className="px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white text-[11px] font-bold transition whitespace-nowrap cursor-pointer"
                              >
                                Cấp lại MK
                              </button>
                              {!isSelfAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleSoftDelete(m)}
                                  className="p-1.5 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white transition shrink-0 cursor-pointer"
                                  title="Xóa thành viên (Lưu khôi phục 12h)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Các tài khoản bị xóa sẽ được lưu tạm tại đây trong vòng <strong>12 giờ</strong> để khôi phục nguyên vẹn dữ liệu. Sau 12 giờ, tài khoản sẽ tự động xóa vĩnh viễn.
                </span>
              </div>
              <div className="rounded-2xl border border-slate-200 overflow-x-auto max-h-[45vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-800 text-white sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-3 font-bold w-12 text-center whitespace-nowrap">
                        STT
                      </th>
                      <th className="px-3 py-3 font-bold min-w-[180px] whitespace-nowrap">
                        Thành viên
                      </th>
                      <th className="px-3 py-3 font-bold whitespace-nowrap">Username</th>
                      <th className="px-3 py-3 font-bold text-center whitespace-nowrap">Số HĐ</th>
                      <th className="px-3 py-3 font-bold text-center whitespace-nowrap">
                        Thời gian còn lại
                      </th>
                      <th className="px-3 py-3 font-bold text-center whitespace-nowrap">
                        Khôi phục
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {deletedMembers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Không có tài khoản nào đang chờ khôi phục trong 12 giờ qua.
                        </td>
                      </tr>
                    ) : (
                      deletedMembers.map((m, idx) => (
                        <tr key={m.username} className="hover:bg-amber-50/50 transition">
                          <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-bold text-slate-900">{m.displayName}</td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700 whitespace-nowrap">
                            @{m.username}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">
                            {m.records.length}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                              {formatRemainingRestoreTime(m.deletedAt)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleRestore(m)}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Khôi phục ngay</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-4 mt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>

      {/* Sub-modal: Admin Reset Password */}
      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[105] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Đặt Lại Mật Khẩu Thành Viên
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPasswordSubmit} className="mt-4 space-y-3">
              <p className="text-xs text-slate-600">
                Nhập mật khẩu mới cho thành viên{' '}
                <strong className="text-slate-900">
                  {resetTarget.displayName} (@{resetTarget.username})
                </strong>
                :
              </p>
              <input
                type="text"
                required
                minLength={4}
                autoFocus
                value={resetNewPwd}
                onChange={(e) => setResetNewPwd(e.target.value)}
                placeholder="Nhập mật khẩu mới (tối thiểu 4 ký tự)"
                className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Cập nhật mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
