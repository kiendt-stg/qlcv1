import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Calculator,
  LogIn,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserPlus,
} from 'lucide-react';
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
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [domainPopupOpen, setDomainPopupOpen] = useState(false);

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
    const email = regEmail.trim().toLowerCase();
    const pwd = regPassword;

    if (!uname || !dname || !email || pwd.length < 4) {
      setErrorMsg('Vui lòng nhập Username hợp lệ, Họ tên, Email và Mật khẩu tối thiểu 4 ký tự.');
      return;
    }

    if (!/^[^\s@]+@vnpt\.vn$/.test(email)) {
      setDomainPopupOpen(true);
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
        email,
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
    <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-md z-50 flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full border border-slate-200/90 my-auto overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand Showcase Column */}
        <div className="lg:col-span-5 relative overflow-hidden bg-gradient-to-br from-slate-900 via-blue-950 to-indigo-950 text-white p-5 sm:p-7 lg:p-8 flex flex-col justify-between">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 w-60 h-60 rounded-full bg-sky-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-20 -left-16 w-56 h-56 rounded-full bg-indigo-500/20 blur-3xl"
          />

          <div className="relative z-10">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-white border border-white/80 flex items-center justify-center shadow-lg p-1.5 shrink-0">
                <VnptLogo />
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-widest text-sky-300">
                  VNPT Business Ops
                </div>
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white leading-tight mt-0.5">
                  Quản Lý Công Việc VNPT
                </h1>
              </div>
            </div>

            <p className="text-xs sm:text-[13px] text-white/80 mt-3 leading-relaxed">
              Không gian làm việc hợp đồng dịch vụ, đối soát công nợ & tính lương/hoa hồng tự động cho đội ngũ kinh doanh.
            </p>

            <div className="hidden lg:flex flex-col gap-3 mt-7">
              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-xl bg-sky-400/20 border border-sky-300/30 flex items-center justify-center shrink-0 mt-0.5">
                  <Calculator className="w-4 h-4 text-sky-300" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Tính lương ĐG & Hoa hồng theo kỳ</div>
                  <div className="text-[11px] text-white/70 mt-0.5">
                    Tự động đối chiếu ngày xuất hóa đơn, thanh toán và in phiếu lương A4.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-xl bg-emerald-400/20 border border-emerald-300/30 flex items-center justify-center shrink-0 mt-0.5">
                  <QrCode className="w-4 h-4 text-emerald-300" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">VietQR SHB & Chứng từ UNC</div>
                  <div className="text-[11px] text-white/70 mt-0.5">
                    Tạo mã QR thanh toán nhanh khi có số HĐ và đính kèm ảnh chuyển khoản.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3 p-3 rounded-2xl bg-white/10 border border-white/15 backdrop-blur-sm">
                <div className="w-8 h-8 rounded-xl bg-indigo-400/20 border border-indigo-300/30 flex items-center justify-center shrink-0 mt-0.5">
                  <ShieldCheck className="w-4 h-4 text-indigo-300" />
                </div>
                <div>
                  <div className="text-xs font-bold text-white">Đồng bộ Cloud & Phân quyền Admin</div>
                  <div className="text-[11px] text-white/70 mt-0.5">
                    Dữ liệu lưu tách biệt từng nhân viên, hỗ trợ báo cáo xếp hạng nhóm.
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="hidden lg:flex items-center justify-between pt-5 mt-6 border-t border-white/15 text-[11px] text-white/70 relative z-10">
            <span>Dữ liệu riêng tư theo tài khoản</span>
            <span className="font-semibold text-sky-300">Cloud Sync</span>
          </div>
        </div>

        {/* Right Authentication Form Column */}
        <div className="lg:col-span-7 p-5 sm:p-8 flex flex-col justify-center">
          <div className="mb-4">
            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900 tracking-tight">
              {tab === 'login' ? 'Đăng nhập hệ thống' : 'Tạo tài khoản làm việc'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {tab === 'login'
                ? 'Nhập thông tin tài khoản VNPT của bạn để truy cập dữ liệu công việc.'
                : 'Khởi tạo hồ sơ riêng để theo dõi hợp đồng và doanh thu cá nhân.'}
            </p>
          </div>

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
                  Email nhân viên <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="Nhập email nhân viên"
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

          <div className="flex items-center gap-3 my-5">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium uppercase tracking-wide text-slate-400 whitespace-nowrap">
              Hoặc trải nghiệm nhanh
            </span>
            <div className="h-px flex-1 bg-slate-200" />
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

        <div className="lg:col-span-12 border-t border-slate-200/80 bg-slate-50/80 px-5 sm:px-8 py-3 text-center">
          <p className="text-[11px] sm:text-xs font-medium text-slate-600 leading-relaxed">
            Toàn bộ ý tưởng và quy trình được phát triển bởi{' '}
            <span className="font-bold text-slate-800">Đoàn Trung Kiên( Kiendt.stg)</span>{' '}
            Viễn Thông Cần Thơ - VNPT Ngã Năm
          </p>
        </div>
      </div>

      {domainPopupOpen && (
        <div
          className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[120] flex items-center justify-center p-4"
          onClick={() => setDomainPopupOpen(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="vnpt-email-error-title"
            className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <h3 id="vnpt-email-error-title" className="text-base font-bold text-slate-900">
                Thông báo đăng ký
              </h3>
            </div>
            <p className="text-sm font-semibold text-red-700 mb-1.5">
              Bạn không phải là nhân viên VNPT
            </p>
            <p className="text-xs text-slate-600 mb-5 leading-relaxed">
              Bạn phải nhập mail VNPT mới được xác thực.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setDomainPopupOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
