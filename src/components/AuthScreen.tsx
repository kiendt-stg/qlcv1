import React, { useEffect, useState } from 'react';
import { AlertCircle, LogIn, ShieldAlert, Sparkles, UserPlus } from 'lucide-react';
import {
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  DEFAULT_UNIT_HEADER,
  MAX_REGULAR_USERS,
} from '../constants';
import {
  countActiveRegularUsers,
  ensureAuthSignedIn,
  ensureDefaultAdminAccount,
  fetchUserByUsername,
  getOrCreateDemoAccount,
  saveFullUserData,
} from '../services/storage';
import { UserAccountData } from '../types';
import { createDefaultProfile } from '../utils/formatters';
import { VnptLogo } from './VnptLogo';

interface AuthScreenProps {
  onLoginSuccess: (user: UserAccountData) => Promise<void> | void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({ onLoginSuccess }) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [errorMsg, setErrorMsg] = useState('');
  const [registerLimitReached, setRegisterLimitReached] = useState(false);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regLoading, setRegLoading] = useState(false);

  const [demoLoading, setDemoLoading] = useState(false);

  useEffect(() => {
    if (tab === 'register') {
      countActiveRegularUsers()
        .then((cnt) => setRegisterLimitReached(cnt >= MAX_REGULAR_USERS))
        .catch(() => setRegisterLimitReached(false));
    }
  }, [tab]);

  const switchTab = (next: 'login' | 'register') => {
    setErrorMsg('');
    setTab(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const uname = loginUsername.trim().toLowerCase();
    const pwd = loginPassword;
    if (!uname || !pwd) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setLoginLoading(true);
    try {
      await ensureDefaultAdminAccount();
      await ensureAuthSignedIn();

      const userData = await fetchUserByUsername(uname);
      if (!userData) {
        setErrorMsg(`Tài khoản "${uname}" chưa tồn tại. Vui lòng chuyển sang tab "Đăng ký tài khoản" để tạo mới.`);
        return;
      }
      if (userData.deletedAt) {
        setErrorMsg('Tài khoản này đã bị xóa tạm thời. Vui lòng liên hệ Admin để được khôi phục trong vòng 12 giờ.');
        return;
      }
      if (String(userData.password || '') !== String(pwd)) {
        setErrorMsg('Mật khẩu không chính xác. Vui lòng kiểm tra lại.');
        return;
      }

      await onLoginSuccess(userData);
    } finally {
      setLoginLoading(false);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const uname = regUsername.trim().toLowerCase();
    const dname = regDisplayName.trim();
    const pwd = regPassword;

    if (!uname || !dname || pwd.length < 4) {
      setErrorMsg('Vui lòng nhập Username hợp lệ, Họ tên và Mật khẩu tối thiểu 4 ký tự.');
      return;
    }

    setRegLoading(true);
    try {
      const activeCount = await countActiveRegularUsers();
      if (activeCount >= MAX_REGULAR_USERS) {
        setRegisterLimitReached(true);
        setErrorMsg('Số lượng user đã đủ, vui lòng liên hệ Admin Kiendtstg( 0886307040) để được cấp tài khoản');
        return;
      }

      await ensureAuthSignedIn();
      const existing = await fetchUserByUsername(uname);
      if (existing) {
        setErrorMsg(`Tên đăng nhập "${uname}" đã được sử dụng. Vui lòng chọn tên khác hoặc đăng nhập.`);
        return;
      }

      const defaultProf = createDefaultProfile({ unitHeader: DEFAULT_UNIT_HEADER });
      const newUser: UserAccountData = {
        username: uname,
        displayName: dname,
        password: pwd,
        role: 'member',
        ...defaultProf,
        records: [],
        services: [...DEFAULT_SERVICES],
        docStatuses: [...DEFAULT_DOC_STATUSES],
        lockedPeriods: {},
        googleClientId: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveFullUserData(uname, newUser);
      await onLoginSuccess(newUser);
    } finally {
      setRegLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setErrorMsg('');
    setDemoLoading(true);
    try {
      const demoUser = await getOrCreateDemoAccount();
      await onLoginSuccess(demoUser);
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 sm:p-8 border border-slate-200 my-auto">
        <div className="flex flex-col items-center justify-center mx-auto mb-3">
          <div className="w-16 h-16 rounded-2xl bg-white border border-blue-200/90 flex items-center justify-center shadow-md p-2">
            <VnptLogo />
          </div>
        </div>
        <h1 className="text-xl sm:text-2xl font-extrabold text-center text-slate-900 tracking-tight">
          Quản Lý Công Việc VNPT
        </h1>
        <p className="text-xs sm:text-sm text-center text-slate-500 mt-1 mb-5">
          Hệ thống theo dõi hợp đồng, công nợ & tính lương/hoa hồng tự động theo từng người dùng
        </p>

        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1.5 rounded-xl mb-5 border border-slate-200">
          <button
            type="button"
            onClick={() => switchTab('login')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'login' ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LogIn className="w-4 h-4" />
            <span>Đăng nhập</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('register')}
            className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition flex items-center justify-center gap-1.5 cursor-pointer ${
              tab === 'register' ? 'bg-white text-emerald-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Đăng ký tài khoản</span>
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {tab === 'login' ? (
          <form onSubmit={handleLoginSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Tên đăng nhập (Username)
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={loginUsername}
                onChange={(e) => setLoginUsername(e.target.value)}
                placeholder="Nhập tên đăng nhập (VD: nguyenvana)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1.5">
                Mật khẩu
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Nhập mật khẩu của bạn"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-70"
            >
              <LogIn className="w-4 h-4" />
              <span>{loginLoading ? 'Đang kiểm tra...' : 'Đăng Nhập & Vào Làm Việc'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
            {registerLimitReached && (
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>Số lượng user đã đủ, vui lòng liên hệ Admin Kiendtstg( 0886307040) để được cấp tài khoản</span>
              </div>
            )}
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Tên đăng nhập (Viết liền không dấu) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={regUsername}
                onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                placeholder="VD: nguyenvana"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-mono"
              />
              <p className="text-[11px] text-slate-400 mt-1">
                Dùng để phân biệt dữ liệu làm việc riêng của từng nhân viên.
              </p>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Tên hiển thị (Họ & Tên) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={regDisplayName}
                onChange={(e) => setRegDisplayName(e.target.value)}
                placeholder="VD: Nguyễn Văn A"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                Mật khẩu (Tối thiểu 4 ký tự) <span className="text-red-500">*</span>
              </label>
              <input
                type="password"
                required
                minLength={4}
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                placeholder="Nhập mật khẩu tự chọn"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={regLoading}
              className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition flex items-center justify-center gap-2 text-sm mt-2 cursor-pointer disabled:opacity-70"
            >
              <UserPlus className="w-4 h-4" />
              <span>{regLoading ? 'Đang khởi tạo...' : 'Tạo Tài Khoản Ngay'}</span>
            </button>
          </form>
        )}

        <div className="relative my-5">
          <div className="absolute inset-0 flex items-center" aria-hidden="true">
            <div className="w-full border-t border-slate-200" />
          </div>
          <div className="relative flex justify-center text-[11px] font-medium uppercase tracking-wide">
            <span className="bg-white px-3 text-slate-400">Hoặc trải nghiệm nhanh</span>
          </div>
        </div>

        <button
          type="button"
          disabled={demoLoading}
          onClick={handleDemoLogin}
          className="w-full py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-xl transition flex items-center justify-center gap-2 text-xs cursor-pointer disabled:opacity-70"
        >
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>{demoLoading ? 'Đang tải tài khoản mẫu...' : 'Vào nhanh tài khoản mẫu (kinhdoanh_vnpt)'}</span>
        </button>
      </div>
    </div>
  );
};
