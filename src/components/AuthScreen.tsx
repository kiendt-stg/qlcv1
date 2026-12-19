import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Lock,
  LogIn,
  Phone,
  ShieldAlert,
  UserPlus,
  X,
} from 'lucide-react';
import {
  ADMIN_SUPPORT_PHONE,
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  DEFAULT_UNIT_HEADER,
  MAX_FAILED_LOGIN_ATTEMPTS,
  MAX_REGULAR_USERS,
} from '../constants';
import {
  appendAuditLog,
  countActiveRegularUsers,
  ensureAuthSignedIn,
  ensureDefaultAdminAccount,
  fetchUserByUsername,
  findActiveUsersByPhone,
  getOrCreateDemoAccount,
  saveFullUserData,
} from '../services/storage';
import { UserAccountData } from '../types';
import {
  createDefaultProfile,
  generateRandomNumericPassword,
  isValidPhoneVN,
  normalizePhoneVN,
} from '../utils/formatters';
import { VnptLogo } from './VnptLogo';
import { VNPT_LOGIN_BANNER_IMAGE } from './VisualEmblems';
import { VnptHeroAmbientIcons, VnptLoginBackdropEffects } from './VnptAmbientIcons';

interface AuthScreenProps {
  onLoginSuccess: (user: UserAccountData) => Promise<void> | void;
  idleLogoutMessage?: string;
  onClearIdleLogoutMessage?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onLoginSuccess,
  idleLogoutMessage = '',
  onClearIdleLogoutMessage,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [errorMsg, setErrorMsg] = useState('');
  const [registerLimitReached, setRegisterLimitReached] = useState(false);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [domainPopupOpen, setDomainPopupOpen] = useState(false);
  const [lockedPopupOpen, setLockedPopupOpen] = useState(false);
  const [lockedPopupUsername, setLockedPopupUsername] = useState('');

  // Forgot Password flow (Phone lookup -> 8-digit temp password popup)
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotPhone, setForgotPhone] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotMatchedCandidates, setForgotMatchedCandidates] = useState<UserAccountData[]>([]);
  const [forgotMissCount, setForgotMissCount] = useState(0);
  const [forgotCooldownUntil, setForgotCooldownUntil] = useState(0);
  const [forgotIssuedResult, setForgotIssuedResult] = useState<{
    username: string;
    displayName: string;
    phoneNumber: string;
    tempPassword: string;
  } | null>(null);
  const [copiedIssuedPwd, setCopiedIssuedPwd] = useState(false);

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
    onClearIdleLogoutMessage?.();
    setTab(next);
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    onClearIdleLogoutMessage?.();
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
        setErrorMsg(
          `Tài khoản "${uname}" chưa tồn tại. Vui lòng chuyển sang tab "Đăng ký tài khoản" để tạo mới.`
        );
        return;
      }
      if (userData.deletedAt) {
        setErrorMsg(
          'Tài khoản này đã bị xóa tạm thời. Vui lòng liên hệ Admin để được khôi phục trong vòng 12 giờ.'
        );
        return;
      }

      const nowMs = Date.now();
      const adminCooldownUntilMs =
        uname === 'admin' && userData.lockedUntil ? new Date(userData.lockedUntil).getTime() : 0;
      const adminCooldownExpired =
        uname === 'admin' &&
        Boolean(userData.isLocked) &&
        Number.isFinite(adminCooldownUntilMs) &&
        adminCooldownUntilMs > 0 &&
        nowMs >= adminCooldownUntilMs;

      if (userData.isLocked && !adminCooldownExpired) {
        setLockedPopupUsername(uname);
        setLockedPopupOpen(true);
        setErrorMsg(
          `Tài khoản "${uname}" đã bị tạm khóa. Liên hệ quản trị viên (${ADMIN_SUPPORT_PHONE}) để reset mật khẩu.`
        );
        return;
      }

      if (String(userData.password || '') !== String(pwd)) {
        const currentAttempts = adminCooldownExpired
          ? 0
          : Math.max(0, Number(userData.failedLoginAttempts) || 0);
        const nextAttempts = currentAttempts + 1;

        if (nextAttempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
          const nowIso = new Date().toISOString();
          const adminCooldownIso =
            uname === 'admin' ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : '';

          await saveFullUserData(uname, {
            failedLoginAttempts: nextAttempts,
            isLocked: true,
            lockedAt: nowIso,
            lockedUntil: adminCooldownIso,
          });
          void appendAuditLog(uname, {
            actorUsername: uname,
            actorDisplayName: userData.displayName || uname,
            targetUsername: uname,
            targetDisplayName: userData.displayName || uname,
            category: 'security',
            action: `Tạm khóa tài khoản do sai MK ${MAX_FAILED_LOGIN_ATTEMPTS} lần`,
            summary: `Nhập sai mật khẩu liên tiếp ${nextAttempts} lần — tài khoản bị tạm khóa`,
          });
          setLockedPopupUsername(uname);
          setLockedPopupOpen(true);
          setErrorMsg(
            `Tài khoản "${uname}" đã bị tạm khóa do nhập sai mật khẩu ${MAX_FAILED_LOGIN_ATTEMPTS} lần.`
          );
        } else {
          await saveFullUserData(uname, {
            failedLoginAttempts: nextAttempts,
            ...(adminCooldownExpired ? { isLocked: false, lockedAt: '', lockedUntil: '' } : {}),
          });
          void appendAuditLog(uname, {
            actorUsername: uname,
            actorDisplayName: userData.displayName || uname,
            targetUsername: uname,
            targetDisplayName: userData.displayName || uname,
            category: 'security',
            action: `Đăng nhập sai mật khẩu (Lần ${nextAttempts}/${MAX_FAILED_LOGIN_ATTEMPTS})`,
            summary: `Còn ${MAX_FAILED_LOGIN_ATTEMPTS - nextAttempts} lần thử trước khi tạm khóa`,
          });
          const remaining = MAX_FAILED_LOGIN_ATTEMPTS - nextAttempts;
          setErrorMsg(
            `Mật khẩu không chính xác. Bạn còn ${remaining} lần thử trước khi tài khoản bị tạm khóa.`
          );
        }
        return;
      }

      let authenticatedUser = userData;
      if (
        (Number(userData.failedLoginAttempts) || 0) > 0 ||
        userData.isLocked ||
        userData.lockedAt ||
        userData.lockedUntil
      ) {
        const updatedUser = await saveFullUserData(uname, {
          failedLoginAttempts: 0,
          isLocked: false,
          lockedAt: '',
          lockedUntil: '',
        });
        authenticatedUser = {
          ...userData,
          ...(updatedUser || {}),
          failedLoginAttempts: 0,
          isLocked: false,
          lockedAt: '',
          lockedUntil: '',
        };
      }

      void appendAuditLog(uname, {
        actorUsername: uname,
        actorDisplayName: authenticatedUser.displayName || uname,
        targetUsername: uname,
        targetDisplayName: authenticatedUser.displayName || uname,
        category: 'security',
        action: 'Đăng nhập hệ thống',
        summary: `Đăng nhập thành công vào tài khoản @${uname}`,
      });
      await onLoginSuccess(authenticatedUser);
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
    const phone = normalizePhoneVN(regPhone);
    const pwd = regPassword;

    if (!uname || !dname || !email || !phone || pwd.length < 4) {
      setErrorMsg(
        'Vui lòng nhập đầy đủ Username, Họ tên, Email, Số điện thoại và Mật khẩu tối thiểu 4 ký tự.'
      );
      return;
    }

    if (!isValidPhoneVN(phone)) {
      setErrorMsg(
        'Số điện thoại không hợp lệ. Vui lòng nhập số điện thoại Việt Nam (10–11 chữ số, VD: 0912345678).'
      );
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
        setErrorMsg(
          'Số lượng user đã đủ, vui lòng liên hệ Admin Kiendtstg( 0886307040) để được cấp tài khoản'
        );
        return;
      }

      await ensureAuthSignedIn();
      const existing = await fetchUserByUsername(uname);
      if (existing) {
        setErrorMsg(
          `Tên đăng nhập "${uname}" đã được sử dụng. Vui lòng chọn tên khác hoặc đăng nhập.`
        );
        return;
      }

      const defaultProf = createDefaultProfile({
        unitHeader: DEFAULT_UNIT_HEADER,
        phoneNumber: phone,
      });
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
      void appendAuditLog(uname, {
        actorUsername: uname,
        actorDisplayName: dname,
        targetUsername: uname,
        targetDisplayName: dname,
        category: 'account',
        action: 'Đăng ký tài khoản mới',
        summary: `Tạo mới tài khoản nhân viên @${uname}`,
        details: `Email: ${email} · SĐT: ${phone}`,
      });
      await onLoginSuccess(newUser);
    } finally {
      setRegLoading(false);
    }
  };

  const handleOpenForgotModal = () => {
    setForgotPhone('');
    setForgotError('');
    setForgotMatchedCandidates([]);
    setForgotIssuedResult(null);
    setCopiedIssuedPwd(false);
    setForgotOpen(true);
  };

  const issueTempPasswordForAccount = async (userData: UserAccountData, phone: string) => {
    const uname = userData.username.trim().toLowerCase();
    const tempPassword = generateRandomNumericPassword(8);
    const nowIso = new Date().toISOString();

    await saveFullUserData(uname, {
      password: tempPassword,
      mustChangePassword: true,
      passwordResetReason: 'forgot_password',
      passwordResetAt: nowIso,
      failedLoginAttempts: 0,
      isLocked: false,
      lockedAt: '',
      lockedUntil: '',
    });

    void appendAuditLog(uname, {
      actorUsername: uname,
      actorDisplayName: userData.displayName || uname,
      targetUsername: uname,
      targetDisplayName: userData.displayName || uname,
      category: 'security',
      action: 'Quên mật khẩu — cấp MK ngẫu nhiên 8 số',
      summary: `Xác nhận đúng SĐT ${phone} · Cấp mật khẩu tạm 8 số và bắt buộc đổi MK khi đăng nhập`,
    });

    setLoginUsername(uname);
    setLoginPassword('');
    setForgotMissCount(0);
    setForgotCooldownUntil(0);
    setForgotMatchedCandidates([]);
    setForgotIssuedResult({
      username: uname,
      displayName: userData.displayName || uname,
      phoneNumber: phone,
      tempPassword,
    });
    setCopiedIssuedPwd(false);
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotMatchedCandidates([]);
    setForgotIssuedResult(null);

    const nowMs = Date.now();
    if (forgotCooldownUntil > nowMs) {
      const waitSec = Math.ceil((forgotCooldownUntil - nowMs) / 1000);
      setForgotError(`Bạn đã nhập sai SĐT quá nhiều lần. Vui lòng thử lại sau ${waitSec} giây.`);
      return;
    }

    const phone = normalizePhoneVN(forgotPhone);
    if (!isValidPhoneVN(phone)) {
      setForgotError('Vui lòng nhập số điện thoại hợp lệ (10–11 chữ số, VD: 0912345678).');
      return;
    }

    setForgotLoading(true);
    try {
      const matches = await findActiveUsersByPhone(phone);
      if (matches.length === 0) {
        const nextMiss = forgotMissCount + 1;
        setForgotMissCount(nextMiss);
        if (nextMiss >= 5) {
          setForgotCooldownUntil(Date.now() + 60_000);
          setForgotError(
            'Không tìm thấy tài khoản khớp số điện thoại này. Tạm dừng tra cứu 60 giây để bảo mật.'
          );
        } else {
          setForgotError(
            `Không tìm thấy nhân viên nào đăng ký số điện thoại ${phone}. Vui lòng kiểm tra lại hoặc liên hệ Admin (${ADMIN_SUPPORT_PHONE}).`
          );
        }
        return;
      }

      if (matches.length > 1) {
        const preferred = loginUsername.trim().toLowerCase();
        const preferredMatch = preferred
          ? matches.find((m) => m.username.toLowerCase() === preferred)
          : undefined;
        if (preferredMatch) {
          await issueTempPasswordForAccount(preferredMatch, phone);
        } else {
          setForgotMatchedCandidates(matches);
        }
        return;
      }

      await issueTempPasswordForAccount(matches[0], phone);
    } finally {
      setForgotLoading(false);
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
    <div className="fixed inset-0 z-50 bg-white sm:bg-slate-100 overflow-y-auto flex justify-center p-0 sm:p-4 lg:p-5">
      <VnptLoginBackdropEffects />
      <div className="relative z-10 w-full max-w-[860px] my-auto min-h-[100dvh] sm:min-h-0 sm:rounded-2xl sm:border sm:border-slate-200/90 sm:shadow-xl bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Clean VNPT Brand & Abstract Artwork Column (Desktop only — mobile has dedicated top hero) */}
        <div className="hidden lg:flex lg:col-span-6 bg-[#f6fafe] text-slate-900 flex-col justify-between gap-4 p-6 border-r border-slate-200">
          {/* Top Brand Identity */}
          <div className="flex items-center gap-2.5">
            <div className="vnpt-logo-light-box w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center p-1.5 shrink-0">
              <VnptLogo />
            </div>
            <div className="min-w-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-[#005aab] truncate">
                Viễn Thông Cần Thơ · VNPT Ngã Năm
              </div>
              <h1 className="text-base font-extrabold tracking-tight text-slate-900 leading-tight truncate">
                Quản Lý Công Việc VNPT
              </h1>
            </div>
          </div>

          {/* VNPT Digital Transformation Artwork Hero + Clean Unboxed Highlights */}
          <div className="space-y-3.5">
            <div className="vnpt-artwork-frame relative rounded-xl overflow-hidden border border-sky-200/90 bg-gradient-to-br from-[#f2f8ff] via-[#e6f2fe] to-[#d9ebfd] aspect-[16/9] w-full shadow-xs">
              <img
                src={VNPT_LOGIN_BANNER_IMAGE}
                alt="Hệ sinh thái chuyển đổi số VNPT: Chữ ký số, Hóa đơn điện tử, Hợp đồng số và Cloud"
                referrerPolicy="no-referrer"
                className="vnpt-artwork-img w-full h-full object-cover object-center select-none"
              />
              <VnptHeroAmbientIcons />
              <div
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[40%] bg-gradient-to-t from-[#002855]/82 via-[#003b7a]/28 to-transparent"
                aria-hidden="true"
              />
              <div className="absolute inset-x-0 bottom-0 z-10 px-4 py-2.5 flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-sky-200">
                    Chuyển đổi số VNPT
                  </div>
                  <h2 className="text-[13px] font-bold text-white leading-snug mt-0.5 drop-shadow-xs">
                    Chữ ký số · Hóa đơn điện tử · Hợp đồng &amp; Cloud
                  </h2>
                </div>
              </div>
            </div>

            <ul className="space-y-1.5 text-xs text-slate-600">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <span>Quản lý hợp đồng, hóa đơn nháp &amp; đối soát công nợ</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <span>Phiếu lương A4, tính hoa hồng &amp; ký điện tử nhanh</span>
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <span>Trợ lý AI bóc tách Zalo, XML/PDF &amp; theo dõi KPI</span>
              </li>
            </ul>
          </div>

          {/* Slim Bottom VNPT Services Line */}
          <div className="pt-2.5 border-t border-slate-200/80 text-[11px] text-slate-500 flex items-center justify-between gap-2">
            <span className="font-medium text-slate-600 truncate">
              VNPT-CA · VNPT-Invoice · FiberVNN &amp; Cloud
            </span>
            <span className="font-semibold text-[#005aab] shrink-0">Cổng nhân viên</span>
          </div>
        </div>

        {/* Right Authentication Panel (Full-width optimized on mobile, 6 cols on desktop) */}
        <div className="col-span-1 lg:col-span-6 bg-white flex flex-col min-h-[100dvh] sm:min-h-0">
          {/* Mobile & Tablet Dedicated VNPT Digital Transformation Hero */}
          <div className="lg:hidden vnpt-artwork-frame relative h-56 sm:h-60 w-full overflow-hidden bg-gradient-to-br from-[#f2f8ff] via-[#e6f2fe] to-[#d9ebfd] shrink-0">
            <img
              src={VNPT_LOGIN_BANNER_IMAGE}
              alt="Hệ sinh thái chuyển đổi số VNPT: Chữ ký số, Hóa đơn điện tử, Hợp đồng số và Cloud"
              referrerPolicy="no-referrer"
              className="vnpt-artwork-img w-full h-full object-cover object-center select-none"
            />
            <VnptHeroAmbientIcons />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-[56%] bg-gradient-to-t from-[#002247]/88 via-[#003a75]/42 to-transparent"
              aria-hidden="true"
            />

            {/* Top-left Official VNPT Brand Lockup */}
            <div className="absolute top-3.5 left-4 z-10 flex items-center gap-2">
              <div className="vnpt-logo-light-box w-8 h-8 rounded-lg bg-white/95 border border-white shadow-sm flex items-center justify-center p-1 shrink-0">
                <VnptLogo />
              </div>
              <span className="text-[11px] font-bold uppercase tracking-[0.07em] text-[#004687] bg-white/90 backdrop-blur-xs px-2.5 py-1 rounded-md shadow-2xs">
                VNPT Ngã Năm
              </span>
            </div>

            {/* Bottom-left Crisp Title Overlay (padded above overlapping sheet) */}
            <div className="absolute inset-x-0 bottom-0 z-10 px-5 pb-7 pt-4">
              <div className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-sky-200">
                Viễn Thông Cần Thơ · Cổng nhân viên
              </div>
              <h1 className="text-lg sm:text-xl font-extrabold text-white leading-tight mt-0.5 drop-shadow-xs">
                Quản Lý Công Việc VNPT
              </h1>
              <p className="text-xs text-sky-100/95 font-medium mt-0.5 truncate">
                Chữ ký số · Hóa đơn điện tử · Hợp đồng &amp; Cloud
              </p>
            </div>
          </div>

          {/* Main Form Body (Overlaps hero cleanly on mobile, vertically centered on desktop) */}
          <div className="relative z-10 -mt-4 lg:mt-0 rounded-t-2xl lg:rounded-none bg-white px-5 sm:px-7 pt-5 pb-5 lg:py-6 flex-1 flex flex-col lg:justify-center">
            {/* Segmented Login / Register Switcher */}
            <div className="grid grid-cols-2 p-1 rounded-xl lg:rounded-lg bg-slate-100 border border-slate-200/80 mb-3.5 sm:mb-4">
              <button
                type="button"
                onClick={() => switchTab('login')}
                className={`h-10 lg:h-8 rounded-lg lg:rounded-md text-xs font-bold transition cursor-pointer ${
                  tab === 'login'
                    ? 'bg-white text-[#005aab] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng nhập
              </button>
              <button
                type="button"
                onClick={() => switchTab('register')}
                className={`h-10 lg:h-8 rounded-lg lg:rounded-md text-xs font-bold transition cursor-pointer ${
                  tab === 'register'
                    ? 'bg-white text-[#005aab] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đăng ký tài khoản
              </button>
            </div>

            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              {tab === 'login'
                ? 'Đăng nhập bằng tài khoản nhân viên VNPT để tiếp tục làm việc.'
                : 'Tạo tài khoản nhân viên bằng email @vnpt.vn để sử dụng hệ thống.'}
            </p>

          {idleLogoutMessage && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>{idleLogoutMessage}</span>
              </div>
              {onClearIdleLogoutMessage && (
                <button
                  type="button"
                  onClick={onClearIdleLogoutMessage}
                  className="text-amber-700 hover:text-amber-900 p-0.5 shrink-0 cursor-pointer"
                  aria-label="Đóng thông báo"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {errorMsg && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {tab === 'login' ? (
            <>
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Tên đăng nhập (Username)
                  </label>
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="Nhập tên đăng nhập (VD: nguyenvana)"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      Mật khẩu
                    </label>
                    <button
                      type="button"
                      onClick={handleOpenForgotModal}
                      className="text-xs font-semibold text-[#005aab] hover:underline cursor-pointer"
                    >
                      Quên mật khẩu?
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    autoComplete="current-password"
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Nhập mật khẩu của bạn"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loginLoading}
                  className="w-full h-11 lg:h-10 px-4 btn-primary-vnpt font-semibold rounded-xl lg:rounded-lg transition flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-70"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{loginLoading ? 'Đang kiểm tra...' : 'Đăng nhập'}</span>
                </button>
              </form>

              <div className="flex items-center gap-3 my-4">
                <div className="h-px flex-1 bg-slate-200" />
                <span className="text-[11px] font-medium text-slate-400 whitespace-nowrap">
                  Trải nghiệm nhanh
                </span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>

              <button
                type="button"
                disabled={demoLoading}
                onClick={handleDemoLogin}
                className="w-full h-11 lg:h-9 px-3 bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold rounded-xl lg:rounded-lg transition flex items-center justify-center gap-2 text-xs cursor-pointer disabled:opacity-70"
              >
                <span>
                  {demoLoading ? 'Đang tải tài khoản mẫu...' : 'Vào nhanh tài khoản mẫu (kinhdoanh_vnpt)'}
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
              </button>
            </>
          ) : (
            <>
              <form onSubmit={handleRegisterSubmit} className="space-y-3">
                {registerLimitReached && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      Số lượng user đã đủ, vui lòng liên hệ Admin Kiendtstg( 0886307040) để được cấp tài khoản
                    </span>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên đăng nhập (viết liền không dấu) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={regUsername}
                    onChange={(e) =>
                      setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                    }
                    placeholder="VD: nguyenvana"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tên hiển thị (Họ &amp; Tên) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="VD: Nguyễn Văn A"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email nhân viên <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="Nhập email nhân viên (@vnpt.vn)"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Số điện thoại nhân viên <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    autoComplete="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="VD: 0912345678 (dùng khôi phục mật khẩu)"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mật khẩu (tối thiểu 4 ký tự) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Nhập mật khẩu tự chọn"
                    className="w-full h-11 lg:h-10 px-3.5 lg:px-3 rounded-xl lg:rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>

                <button
                  type="submit"
                  disabled={regLoading}
                  className="w-full h-11 lg:h-10 px-4 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-xl lg:rounded-lg transition flex items-center justify-center gap-2 text-sm mt-1 cursor-pointer disabled:opacity-70"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{regLoading ? 'Đang khởi tạo...' : 'Tạo Tài Khoản Ngay'}</span>
                </button>
              </form>
            </>
          )}

            {/* Mobile-only Concise VNPT Capabilities Block (eliminates empty vertical space on phones) */}
            <div className="lg:hidden mt-auto pt-6">
              <div className="pt-4 border-t border-slate-200/80 space-y-2.5">
                <div className="text-[11px] font-semibold text-slate-500">
                  Nghiệp vụ tích hợp trên hệ thống
                </div>
                <ul className="space-y-2 text-xs text-slate-600">
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span>Quản lý hợp đồng, hóa đơn nháp &amp; đối soát công nợ</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span>Phiếu lương A4, tính hoa hồng &amp; ký điện tử nhanh</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span>Trợ lý AI bóc tách Zalo, XML/PDF &amp; theo dõi KPI</span>
                  </li>
                </ul>
                <div className="pt-1 text-[11px] font-medium text-slate-500">
                  VNPT-CA · VNPT-Invoice · FiberVNN &amp; Cloud
                </div>
              </div>
            </div>
          </div>

          {/* Compact Footer inside Right Column */}
          <div className="border-t border-slate-200/80 bg-slate-50/80 px-5 sm:px-6 py-3 lg:py-2.5 text-center shrink-0">
            <p className="text-[11px] font-medium text-slate-600">
              © 2026 ·{' '}
              <span className="font-bold text-slate-800">Đoàn Trung Kiên (Kiendt.stg)</span> ·{' '}
              VNPT Ngã Năm
            </p>
          </div>
        </div>
      </div>

      {lockedPopupOpen && (
        <div
          className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[130] flex items-center justify-center p-4"
          onClick={() => setLockedPopupOpen(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="account-locked-title"
            className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-6 border border-rose-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-10 h-10 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 id="account-locked-title" className="text-base font-bold text-slate-900">
                  Tài khoản đã bị tạm khóa
                </h3>
                {lockedPopupUsername && (
                  <p className="text-xs font-mono font-semibold text-rose-700">
                    @{lockedPopupUsername}
                  </p>
                )}
              </div>
            </div>

            <p className="text-xs text-slate-600 mb-3 leading-relaxed">
              Bạn đã nhập sai mật khẩu quá {MAX_FAILED_LOGIN_ATTEMPTS} lần liên tiếp. Để đảm bảo an toàn dữ liệu, hệ thống đã tạm khóa tài khoản này.
            </p>

            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm font-bold text-center mb-4">
              Liên hệ quản trị viên ({ADMIN_SUPPORT_PHONE}) để reset mật khẩu
            </div>

            {lockedPopupUsername === 'admin' && (
              <p className="text-[11px] text-slate-500 mb-4 leading-relaxed">
                Lưu ý: Tài khoản quản trị viên sẽ tự mở khóa tạm sau 5 phút nếu cần thử đăng nhập lại.
              </p>
            )}

            <div className="flex items-center justify-end gap-2">
              <a
                href={`tel:${ADMIN_SUPPORT_PHONE}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Gọi {ADMIN_SUPPORT_PHONE}</span>
              </a>
              <button
                type="button"
                onClick={() => setLockedPopupOpen(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#005aab] hover:bg-[#004a8f] text-white transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {domainPopupOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 z-[120] flex items-center justify-center p-4"
          onClick={() => setDomainPopupOpen(false)}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="vnpt-email-error-title"
            className="bg-white rounded-xl shadow-xl max-w-sm w-full p-6 border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-200 text-red-600 flex items-center justify-center shrink-0">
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
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-[#005aab] hover:bg-[#004a8f] text-white transition cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {forgotOpen && (
        <div
          className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[125] flex items-center justify-center p-4"
          onClick={() => setForgotOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="forgot-password-title"
            className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6 border border-slate-200"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-[#005aab] flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div>
                  <h3 id="forgot-password-title" className="text-base font-bold text-slate-900">
                    Quên mật khẩu
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Nhập số điện thoại nhân viên để nhận mật khẩu mới ngẫu nhiên 8 số
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {forgotError && (
              <div className="mt-3 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{forgotError}</span>
              </div>
            )}

            {forgotIssuedResult ? (
              <div className="mt-4 space-y-3.5">
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>
                    Đã xác thực SĐT <strong className="font-mono">{forgotIssuedResult.phoneNumber}</strong> cho tài khoản{' '}
                    <strong>{forgotIssuedResult.displayName}</strong>{' '}
                    <span className="font-mono text-[#005aab]">(@{forgotIssuedResult.username})</span>
                  </span>
                </div>

                <div className="p-4 rounded-xl bg-blue-50/80 border border-blue-200 text-center space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                    Mật khẩu mới của bạn (8 chữ số)
                  </div>
                  <div className="text-3xl font-mono font-extrabold tracking-[0.22em] text-[#005aab] select-all">
                    {forgotIssuedResult.tempPassword}
                  </div>
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(forgotIssuedResult.tempPassword);
                        setCopiedIssuedPwd(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 border border-blue-200 text-[#005aab] text-xs font-semibold cursor-pointer"
                    >
                      {copiedIssuedPwd ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Đã sao chép mật khẩu</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép mật khẩu 8 số</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    Đây là mật khẩu tạm thời. Khi đăng nhập bằng mã 8 số này, hệ thống sẽ{' '}
                    <strong>bắt buộc bạn đổi sang mật khẩu mới ngay lần đầu</strong>.
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setLoginUsername(forgotIssuedResult.username);
                    setLoginPassword(forgotIssuedResult.tempPassword);
                    setForgotOpen(false);
                  }}
                  className="w-full h-10 px-4 rounded-lg btn-primary-vnpt text-xs font-bold cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <LogIn className="w-4 h-4" />
                  <span>Điền sẵn vào màn hình đăng nhập</span>
                </button>
              </div>
            ) : forgotMatchedCandidates.length > 1 ? (
              <div className="mt-4 space-y-3">
                <p className="text-xs text-slate-600">
                  Có {forgotMatchedCandidates.length} tài khoản cùng sử dụng SĐT{' '}
                  <strong className="font-mono">{normalizePhoneVN(forgotPhone)}</strong>. Vui lòng chọn tài khoản cần cấp mật khẩu mới:
                </p>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {forgotMatchedCandidates.map((acc) => (
                    <button
                      key={acc.username}
                      type="button"
                      disabled={forgotLoading}
                      onClick={() => {
                        setForgotLoading(true);
                        void issueTempPasswordForAccount(acc, normalizePhoneVN(forgotPhone)).finally(
                          () => setForgotLoading(false)
                        );
                      }}
                      className="w-full p-3 rounded-lg border border-slate-200 hover:border-[#005aab] hover:bg-blue-50/50 text-left transition flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-bold text-slate-900">
                          {acc.displayName || acc.username}
                        </div>
                        <div className="text-[11px] font-mono text-[#005aab]">@{acc.username}</div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setForgotMatchedCandidates([])}
                  className="w-full py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Nhập lại số điện thoại khác
                </button>
              </div>
            ) : (
              <form onSubmit={handleForgotSubmit} className="mt-4 space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Số điện thoại nhân viên đã đăng ký <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="tel"
                    required
                    autoFocus
                    value={forgotPhone}
                    onChange={(e) => setForgotPhone(e.target.value)}
                    placeholder="VD: 0912345678"
                    className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
                  />
                </div>
                <p className="text-[11px] text-slate-500 leading-relaxed bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                  Chỉ cần nhập đúng số điện thoại nhân viên đã đăng ký, hệ thống sẽ hiện popup cấp ngay mật khẩu mới gồm{' '}
                  <strong className="text-slate-800">8 số ngẫu nhiên</strong> và yêu cầu đổi lại ngay khi đăng nhập.
                </p>
                <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-4 py-2 rounded-lg btn-primary-vnpt text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    <span>{forgotLoading ? 'Đang kiểm tra...' : 'Lấy mật khẩu 8 số'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
