import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Moon,
  Phone,
  ShieldAlert,
  Sun,
  UserPlus,
  X,
} from 'lucide-react';
import vnptAbstractEcosystemImg from '../assets/images/vnpt_abstract_ecosystem_1797989148843.jpg';
import {
  ACCENT_THEME_OPTIONS,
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
  safeStorage,
  saveFullUserData,
} from '../services/storage';
import { AccentTheme, ThemeMode, UserAccountData } from '../types';
import {
  createDefaultProfile,
  generateRandomNumericPassword,
  isValidPhoneVN,
  normalizePhoneVN,
} from '../utils/formatters';
import { VnptLogo } from './VnptLogo';

const REMEMBERED_USERNAME_STORAGE_KEY = 'vnpt_remembered_username_v1';

const AUTH_FEATURE_HIGHLIGHTS: Array<{
  index: string;
  title: string;
  description: string;
}> = [
  {
    index: '01',
    title: 'Hợp đồng số & Công nợ',
    description:
      'Theo dõi trọn vòng đời VNPT-CA, Hóa đơn điện tử, Giáo dục số, Chính quyền số và nhắc gia hạn.',
  },
  {
    index: '02',
    title: 'Trợ lý AI & Telegram Bot',
    description:
      'Bóc tách đơn Zalo, đọc CCCD/GPKD, hóa đơn XML/PDF và đồng bộ cảnh báo qua Telegram.',
  },
  {
    index: '03',
    title: 'Mẫu Word & Google Drive',
    description:
      'Trộn biến hợp đồng Word, lập báo giá nhanh và lưu trữ trực tiếp lên Google Drive.',
  },
  {
    index: '04',
    title: 'VietQR & Phiếu lương A4',
    description:
      'Tạo mã VietQR thu cước tức thì, in phiếu lương A4 và tách biệt dữ liệu từng nhân viên.',
  },
];

interface AuthScreenProps {
  onLoginSuccess: (user: UserAccountData) => Promise<void> | void;
  idleLogoutMessage?: string;
  onClearIdleLogoutMessage?: () => void;
  themeMode?: ThemeMode;
  onToggleThemeMode?: () => void;
  accentTheme?: AccentTheme;
  onChangeAccentTheme?: (accent: AccentTheme) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onLoginSuccess,
  idleLogoutMessage = '',
  onClearIdleLogoutMessage,
  themeMode = 'light',
  onToggleThemeMode,
  accentTheme = 'vnpt',
  onChangeAccentTheme,
}) => {
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [errorMsg, setErrorMsg] = useState('');
  const [registerLimitReached, setRegisterLimitReached] = useState(false);

  const [loginUsername, setLoginUsername] = useState(() => {
    try {
      return String(safeStorage.getItem(REMEMBERED_USERNAME_STORAGE_KEY) || '').trim();
    } catch {
      return '';
    }
  });
  const [rememberUsername, setRememberUsername] = useState(() => {
    try {
      return Boolean(safeStorage.getItem(REMEMBERED_USERNAME_STORAGE_KEY));
    } catch {
      return true;
    }
  });
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);

  const [regUsername, setRegUsername] = useState('');
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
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
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [copiedSupportPhone, setCopiedSupportPhone] = useState(false);

  const isDark = themeMode === 'dark';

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

  const isCoarsePointer =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loginLoading) return;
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

      if (rememberUsername) {
        safeStorage.setItem(REMEMBERED_USERNAME_STORAGE_KEY, uname);
      } else {
        safeStorage.removeItem(REMEMBERED_USERNAME_STORAGE_KEY);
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
      await ensureDefaultAdminAccount();
      await ensureAuthSignedIn();

      const matchedUsers = await findActiveUsersByPhone(phone);
      if (matchedUsers.length === 0) {
        const nextMiss = forgotMissCount + 1;
        setForgotMissCount(nextMiss);
        if (nextMiss >= 3) {
          setForgotCooldownUntil(Date.now() + 30 * 1000);
          setForgotError(
            'Không tìm thấy tài khoản khớp số điện thoại này. Vui lòng đợi 30 giây trước khi thử lại hoặc liên hệ Admin Kiendtstg (0886307040).'
          );
        } else {
          setForgotError(
            'Không tìm thấy tài khoản nào đăng ký bằng số điện thoại này. Vui lòng kiểm tra lại hoặc liên hệ Admin Kiendtstg (0886307040).'
          );
        }
        return;
      }

      if (matchedUsers.length > 1) {
        setForgotMatchedCandidates(matchedUsers);
        return;
      }

      await issueTempPasswordForAccount(matchedUsers[0], phone);
    } catch {
      setForgotError('Không thể tra cứu số điện thoại lúc này. Vui lòng thử lại sau.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handlePickForgotCandidate = async (candidate: UserAccountData) => {
    setForgotError('');
    setForgotLoading(true);
    try {
      await issueTempPasswordForAccount(candidate, normalizePhoneVN(forgotPhone));
    } catch {
      setForgotError('Không thể cấp mật khẩu tạm lúc này. Vui lòng thử lại.');
    } finally {
      setForgotLoading(false);
    }
  };

  const handleCopyIssuedPassword = async () => {
    if (!forgotIssuedResult) return;
    try {
      await navigator.clipboard.writeText(forgotIssuedResult.tempPassword);
      setCopiedIssuedPwd(true);
      setTimeout(() => setCopiedIssuedPwd(false), 2000);
    } catch {
      setCopiedIssuedPwd(false);
    }
  };

  const handleUseIssuedPasswordToLogin = () => {
    if (!forgotIssuedResult) return;
    setLoginUsername(forgotIssuedResult.username);
    setLoginPassword(forgotIssuedResult.tempPassword);
    setTab('login');
    setErrorMsg('');
    setForgotOpen(false);
  };

  const handleDemoLogin = async () => {
    setDemoLoading(true);
    setErrorMsg('');
    onClearIdleLogoutMessage?.();
    try {
      const demo = await getOrCreateDemoAccount();
      await onLoginSuccess(demo);
    } finally {
      setDemoLoading(false);
    }
  };

  const handleCopySupportPhone = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_SUPPORT_PHONE);
      setCopiedSupportPhone(true);
      window.setTimeout(() => setCopiedSupportPhone(false), 2000);
    } catch {
      setCopiedSupportPhone(false);
    }
  };

  const inputClass = isDark
    ? 'w-full h-10 px-3 rounded-lg bg-[#0d1422] border border-[#2a3850] text-slate-100 placeholder:text-slate-500 text-sm outline-none transition-colors focus:border-[var(--accent-text)]'
    : 'w-full h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-slate-900 placeholder:text-slate-400 text-sm outline-none transition-colors focus:bg-white focus:border-[var(--accent-primary)]';

  const labelClass = isDark
    ? 'block text-xs font-semibold text-slate-300 mb-1.5'
    : 'block text-xs font-semibold text-slate-700 mb-1.5';

  return (
    <div
      className={`fixed inset-0 z-50 overflow-y-auto transition-colors duration-200 ${
        isDark ? 'bg-[#0b111d] text-slate-100' : 'bg-[#f4f6f9] text-slate-900'
      }`}
    >
      {/* Subtle Top Accent Bar */}
      <div
        className="h-1 w-full fixed top-0 left-0 right-0 z-20"
        style={{
          background:
            'linear-gradient(90deg, var(--accent-header-start) 0%, var(--accent-header-end) 100%)',
        }}
      />

      {/* Top Bar: Clean 2-Edge Utility Header */}
      <header
        className={`relative z-10 border-b ${
          isDark ? 'bg-[#0e1525] border-[#1f2b3f]' : 'bg-white border-slate-200/85'
        }`}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className={`w-8 h-8 rounded-lg border flex items-center justify-center p-1 shrink-0 ${
                isDark ? 'bg-white border-slate-700' : 'bg-white border-slate-200'
              }`}
            >
              <VnptLogo />
            </div>
            <span className="text-sm font-bold tracking-tight whitespace-nowrap truncate">
              Quản Lý Công Việc VNPT
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {onChangeAccentTheme && (
              <div
                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border ${
                  isDark
                    ? 'bg-[#111827] border-[#243044]'
                    : 'bg-slate-50 border-slate-200'
                }`}
                role="group"
                aria-label="Chọn tông màu chủ đạo"
              >
                {ACCENT_THEME_OPTIONS.map((opt) => {
                  const active = accentTheme === opt.id;
                  const dotColor = isDark ? opt.swatchDark : opt.swatch;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onChangeAccentTheme(opt.id)}
                      title={`${opt.label} — ${opt.description}`}
                      aria-label={`Tông màu ${opt.label}`}
                      aria-pressed={active}
                      className={`w-5 h-5 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                        active
                          ? 'scale-110 ring-2 ring-offset-1 ring-slate-400'
                          : 'opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: dotColor }}
                    >
                      {active && <Check className="w-3 h-3 text-white stroke-[3]" />}
                    </button>
                  );
                })}
              </div>
            )}

            {onToggleThemeMode && (
              <button
                type="button"
                onClick={onToggleThemeMode}
                title={isDark ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
                aria-label="Chuyển đổi giao diện Sáng hoặc Tối"
                className={`h-8 px-3 rounded-lg border inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                  isDark
                    ? 'bg-[#111827] border-[#243044] text-amber-300 hover:bg-[#192336]'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span className="hidden sm:inline">{isDark ? 'Giao diện Sáng' : 'Giao diện Tối'}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Executive 2-Column Workspace Portal */}
      <main className="max-w-[1160px] mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* LEFT COLUMN (Desktop) / SECONDARY (Mobile): VNPT Abstract Ecosystem + Core Capabilities */}
          <section className="order-2 lg:order-1 lg:col-span-7 flex flex-col gap-4 min-w-0">
            {/* VNPT Abstract Digital Transformation Hero Banner */}
            <div
              className={`relative rounded-2xl overflow-hidden border min-h-[245px] sm:min-h-[285px] lg:min-h-[305px] flex flex-col justify-between ${
                isDark ? 'border-[#243044] bg-[#041836]' : 'border-slate-200/90 bg-[#041c42]'
              }`}
            >
              {!heroImgFailed ? (
                <img
                  src={vnptAbstractEcosystemImg}
                  alt="Minh họa trừu tượng hệ sinh thái số VNPT gồm Hóa đơn điện tử, Chữ ký số, Giáo dục số và Chính quyền số"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    background:
                      'linear-gradient(135deg, #031938 0%, #005aab 55%, #0284c7 100%)',
                  }}
                />
              )}

              {/* Measured Scrim: keeps upper/center abstract glass icons vivid while ensuring bottom text legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background: isDark
                    ? 'linear-gradient(180deg, rgba(3, 14, 34, 0.36) 0%, rgba(3, 14, 34, 0.08) 44%, rgba(3, 13, 30, 0.92) 84%, rgba(3, 12, 28, 0.97) 100%)'
                    : 'linear-gradient(180deg, rgba(3, 16, 40, 0.32) 0%, rgba(3, 16, 40, 0.05) 46%, rgba(3, 16, 40, 0.9) 85%, rgba(2, 14, 34, 0.96) 100%)',
                }}
              />

              {/* Top Row: Official Unit Identity */}
              <div className="relative z-10 px-4 sm:px-5 pt-3.5 sm:pt-4 flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
                  <VnptLogo />
                </div>
                <div className="min-w-0 text-white">
                  <div className="text-xs font-bold leading-tight truncate">
                    Viễn Thông Cần Thơ · VNPT Ngã Năm
                  </div>
                </div>
              </div>

              {/* Bottom Row: Concise Headline + Abstract Pillars */}
              <div className="relative z-10 px-4 sm:px-5 pb-4 pt-24 sm:pt-28 text-white">
                <h1 className="text-lg sm:text-xl font-extrabold tracking-tight leading-snug max-w-xl [text-wrap:balance]">
                  Nền tảng Quản lý Công việc &amp; Dịch vụ số VNPT
                </h1>
                <div className="mt-2.5 pt-2.5 border-t border-white/15 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-sky-100/90 font-medium">
                  <span>Hóa đơn điện tử</span>
                  <span aria-hidden="true">·</span>
                  <span>Chữ ký số VNPT-CA</span>
                  <span aria-hidden="true">·</span>
                  <span>Giáo dục số vnEdu</span>
                  <span aria-hidden="true">·</span>
                  <span>Chính quyền số</span>
                  <span aria-hidden="true">·</span>
                  <span>VNPT Cloud</span>
                </div>
              </div>
            </div>

            {/* Structured Feature Highlights Panel */}
            <div
              className={`flex-1 rounded-2xl border overflow-hidden flex flex-col ${
                isDark
                  ? 'bg-[#111827] border-[#243044]'
                  : 'bg-white border-slate-200/90'
              }`}
            >
              <div>
                <div
                  className={`px-4 sm:px-5 py-3 border-b ${
                    isDark ? 'border-[#1f2b3f]' : 'border-slate-200/80'
                  }`}
                >
                  <h2 className="text-sm font-bold tracking-tight">
                    Tính năng nổi bật
                  </h2>
                </div>

                <div
                  className={`grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 ${
                    isDark ? 'divide-[#1f2b3f]' : 'divide-slate-200/80'
                  }`}
                >
                  {AUTH_FEATURE_HIGHLIGHTS.map((feat, idx) => {
                    const isRightCol = idx % 2 === 1;
                    const isBottomRow = idx >= 2;
                    return (
                      <div
                        key={feat.index}
                        className={`px-4 py-3.5 sm:px-5 ${
                          isRightCol
                            ? isDark
                              ? 'sm:border-l sm:border-[#1f2b3f]'
                              : 'sm:border-l sm:border-slate-200/80'
                            : ''
                        } ${
                          isBottomRow
                            ? isDark
                              ? 'sm:border-t sm:border-[#1f2b3f]'
                              : 'sm:border-t sm:border-slate-200/80'
                            : ''
                        }`}
                      >
                        <div className="flex items-baseline gap-2">
                          <span className="text-[11px] font-mono font-bold tabular-nums accent-text shrink-0">
                            {feat.index}.
                          </span>
                          <h3 className="text-[13px] font-bold leading-snug">
                            {feat.title}
                          </h3>
                        </div>
                        <p
                          className={`mt-1 text-[11.5px] leading-relaxed ${
                            isDark ? 'text-slate-400' : 'text-slate-600'
                          }`}
                        >
                          {feat.description}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* RIGHT COLUMN (Desktop) / PRIMARY ABOVE-THE-FOLD (Mobile): Login + Compact Author Card */}
          <aside className="order-1 lg:order-2 lg:col-span-5 flex flex-col gap-4 min-w-0">
            {/* Primary Auth Card */}
            <div
              className={`rounded-2xl border overflow-hidden flex-1 flex flex-col ${
                isDark
                  ? 'bg-[#111827] border-[#243044]'
                  : 'bg-white border-slate-200/90'
              }`}
            >
              {/* Accent Header */}
              <div
                className="px-5 py-3.5 text-white"
                style={{
                  background:
                    'linear-gradient(110deg, var(--accent-header-start) 0%, var(--accent-header-end) 100%)',
                }}
              >
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-[15px] font-bold tracking-tight leading-snug">
                    {tab === 'login' ? 'Đăng nhập hệ thống' : 'Đăng ký tài khoản nhân viên'}
                  </h2>
                  <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
                    <VnptLogo />
                  </div>
                </div>
              </div>

              {/* Card Body */}
              <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                <div>
                  {/* Segmented Tab Switch */}
                  <div
                    className={`grid grid-cols-2 p-1 rounded-xl border mb-4 ${
                      isDark
                        ? 'bg-[#0d1422] border-[#243044]'
                        : 'bg-slate-100 border-slate-200/80'
                    }`}
                    role="tablist"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'login'}
                      onClick={() => switchTab('login')}
                      className={`h-9 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        tab === 'login'
                          ? isDark
                            ? 'bg-[#1c283d] text-white'
                            : 'bg-white text-slate-900 shadow-2xs'
                          : isDark
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <LogIn className="w-3.5 h-3.5 shrink-0" />
                      <span>Đăng nhập</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'register'}
                      onClick={() => switchTab('register')}
                      className={`h-9 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                        tab === 'register'
                          ? isDark
                            ? 'bg-[#1c283d] text-white'
                            : 'bg-white text-slate-900 shadow-2xs'
                          : isDark
                            ? 'text-slate-400 hover:text-slate-200'
                            : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      <span>Đăng ký tài khoản</span>
                    </button>
                  </div>

                  {/* Idle Auto-Logout Banner */}
                  {idleLogoutMessage && (
                    <div
                      className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                        isDark
                          ? 'bg-amber-950/40 border-amber-500/35 text-amber-200'
                          : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      <Clock className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                      <div className="flex-1 leading-relaxed">{idleLogoutMessage}</div>
                      {onClearIdleLogoutMessage && (
                        <button
                          type="button"
                          onClick={onClearIdleLogoutMessage}
                          aria-label="Đóng thông báo"
                          className="opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Error Alert */}
                  {errorMsg && (
                    <div
                      className={`mb-4 rounded-xl border px-3.5 py-2.5 text-xs flex items-start gap-2.5 ${
                        isDark
                          ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
                      <span className="leading-relaxed">{errorMsg}</span>
                    </div>
                  )}

                  {/* LOGIN FORM */}
                  {tab === 'login' ? (
                    <form onSubmit={handleLoginSubmit} className="space-y-4">
                      <div>
                        <label htmlFor="auth-login-username" className={labelClass}>
                          Tên đăng nhập (Username)
                        </label>
                        <input
                          id="auth-login-username"
                          type="text"
                          required
                          autoFocus={!isCoarsePointer && !loginUsername}
                          autoComplete="username"
                          autoCapitalize="none"
                          autoCorrect="off"
                          spellCheck={false}
                          enterKeyHint="next"
                          value={loginUsername}
                          onChange={(e) => {
                            if (errorMsg) setErrorMsg('');
                            setLoginUsername(e.target.value);
                          }}
                          onBlur={() =>
                            setLoginUsername((v) => {
                              const trimmed = v.trim();
                              return trimmed === v ? v : trimmed;
                            })
                          }
                          placeholder="VD: nguyenvana"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label
                            htmlFor="auth-login-password"
                            className={`text-xs font-semibold ${
                              isDark ? 'text-slate-300' : 'text-slate-700'
                            }`}
                          >
                            Mật khẩu
                          </label>
                          <button
                            type="button"
                            onClick={handleOpenForgotModal}
                            className="text-xs font-semibold accent-text hover:underline cursor-pointer"
                          >
                            Quên mật khẩu?
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            id="auth-login-password"
                            type={showLoginPassword ? 'text' : 'password'}
                            required
                            autoFocus={!isCoarsePointer && Boolean(loginUsername)}
                            autoComplete="current-password"
                            autoCapitalize="none"
                            autoCorrect="off"
                            spellCheck={false}
                            enterKeyHint="go"
                            value={loginPassword}
                            onChange={(e) => {
                              if (errorMsg) setErrorMsg('');
                              setLoginPassword(e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (!isCoarsePointer && typeof e.getModifierState === 'function') {
                                setCapsLockOn(e.getModifierState('CapsLock'));
                              }
                            }}
                            onKeyUp={(e) => {
                              if (!isCoarsePointer && typeof e.getModifierState === 'function') {
                                setCapsLockOn(e.getModifierState('CapsLock'));
                              }
                            }}
                            onBlur={() => {
                              if (!isCoarsePointer) setCapsLockOn(false);
                            }}
                            placeholder="Nhập mật khẩu của bạn"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowLoginPassword((v) => !v)}
                            title={showLoginPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            aria-label={showLoginPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            className={`absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center cursor-pointer ${
                              isDark
                                ? 'text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                                : 'text-slate-500 hover:text-slate-800 hover:bg-slate-200/70'
                            }`}
                          >
                            {showLoginPassword ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {!isCoarsePointer && capsLockOn && (
                          <p className="mt-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                            Đang bật Caps Lock — kiểm tra chữ hoa/thường trước khi đăng nhập.
                          </p>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="auth-remember-username"
                          className={`inline-flex items-center gap-2 text-xs select-none cursor-pointer ${
                            isDark ? 'text-slate-300' : 'text-slate-600'
                          }`}
                        >
                          <input
                            id="auth-remember-username"
                            type="checkbox"
                            checked={rememberUsername}
                            onChange={(e) => setRememberUsername(e.target.checked)}
                            className="w-4 h-4 rounded border-slate-300 accent-[#005aab] cursor-pointer"
                          />
                          <span>Ghi nhớ tên đăng nhập</span>
                        </label>
                      </div>

                      <button
                        type="submit"
                        disabled={loginLoading}
                        className="w-full h-10 rounded-lg accent-btn-primary text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer touch-manipulation"
                      >
                        <span>{loginLoading ? 'Đang xác thực...' : 'Đăng nhập hệ thống'}</span>
                        {!loginLoading && <ArrowRight className="w-4 h-4" />}
                      </button>

                      <div
                        className={`pt-3 border-t flex items-center justify-center text-xs ${
                          isDark ? 'border-[#1f2b3f]' : 'border-slate-200'
                        }`}
                      >
                        <button
                          type="button"
                          disabled={demoLoading}
                          onClick={handleDemoLogin}
                          className="font-semibold accent-text hover:underline disabled:opacity-60 cursor-pointer"
                        >
                          {demoLoading ? 'Đang vào Demo...' : 'Dùng thử tài khoản Demo'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    /* REGISTER FORM */
                    <form onSubmit={handleRegisterSubmit} className="space-y-3.5">
                      {registerLimitReached && (
                        <div
                          className={`rounded-xl border px-3 py-2 text-xs ${
                            isDark
                              ? 'bg-amber-950/40 border-amber-500/40 text-amber-200'
                              : 'bg-amber-50 border-amber-200 text-amber-800'
                          }`}
                        >
                          Hệ thống đã đạt giới hạn {MAX_REGULAR_USERS} tài khoản. Vui lòng liên hệ
                          Admin Kiendt.stg ({ADMIN_SUPPORT_PHONE}) để được cấp tài khoản.
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="auth-reg-username" className={labelClass}>
                            Tên đăng nhập <span className="text-rose-500">*</span>
                          </label>
                          <input
                            id="auth-reg-username"
                            type="text"
                            required
                            value={regUsername}
                            onChange={(e) => setRegUsername(e.target.value)}
                            placeholder="VD: nguyenvana"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-reg-displayname" className={labelClass}>
                            Họ và tên <span className="text-rose-500">*</span>
                          </label>
                          <input
                            id="auth-reg-displayname"
                            type="text"
                            required
                            value={regDisplayName}
                            onChange={(e) => setRegDisplayName(e.target.value)}
                            placeholder="VD: Nguyễn Văn A"
                            className={inputClass}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="auth-reg-email" className={labelClass}>
                          Email nội bộ VNPT <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="auth-reg-email"
                          type="email"
                          required
                          value={regEmail}
                          onChange={(e) => setRegEmail(e.target.value)}
                          placeholder="tenban@vnpt.vn"
                          className={inputClass}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label htmlFor="auth-reg-phone" className={labelClass}>
                            Số điện thoại <span className="text-rose-500">*</span>
                          </label>
                          <input
                            id="auth-reg-phone"
                            type="tel"
                            required
                            value={regPhone}
                            onChange={(e) => setRegPhone(e.target.value)}
                            placeholder="0912345678"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label htmlFor="auth-reg-password" className={labelClass}>
                            Mật khẩu <span className="text-rose-500">*</span>
                          </label>
                          <div className="relative">
                            <input
                              id="auth-reg-password"
                              type={showRegPassword ? 'text' : 'password'}
                              required
                              minLength={4}
                              value={regPassword}
                              onChange={(e) => setRegPassword(e.target.value)}
                              placeholder="Tối thiểu 4 ký tự"
                              className={`${inputClass} pr-9`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowRegPassword((v) => !v)}
                              aria-label={showRegPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                              className={`absolute right-1.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-md inline-flex items-center justify-center cursor-pointer ${
                                isDark
                                  ? 'text-slate-400 hover:text-slate-200'
                                  : 'text-slate-500 hover:text-slate-800'
                              }`}
                            >
                              {showRegPassword ? (
                                <EyeOff className="w-3.5 h-3.5" />
                              ) : (
                                <Eye className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={regLoading || registerLimitReached}
                        className="w-full h-10 rounded-lg accent-btn-primary text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                      >
                        <UserPlus className="w-4 h-4" />
                        <span>{regLoading ? 'Đang khởi tạo...' : 'Tạo tài khoản nhân viên'}</span>
                      </button>
                    </form>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Author & Technical Support Card */}
            <div
              className={`rounded-2xl border px-4 py-3.5 sm:px-5 ${
                isDark
                  ? 'bg-[#111827] border-[#243044]'
                  : 'bg-white border-slate-200/90'
              }`}
            >
              <div className="min-w-0">
                <div className="text-[13px] font-bold tracking-tight truncate">
                  Đoàn Trung Kiên{' '}
                  <span
                    className={`text-xs font-mono font-semibold ${
                      isDark ? 'text-sky-300' : 'text-[#005aab]'
                    }`}
                  >
                    (Kiendt.stg)
                  </span>
                </div>
                <div
                  className={`text-[11px] mt-0.5 truncate ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Tác giả · VNPT Ngã Năm — Viễn Thông Cần Thơ
                </div>
              </div>

              <div
                className={`mt-2.5 pt-2.5 border-t flex items-center justify-between gap-2 ${
                  isDark ? 'border-[#1f2b3f]' : 'border-slate-200/80'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <span className={isDark ? 'text-slate-400' : 'text-slate-500'}>
                    Hỗ trợ kỹ thuật:
                  </span>
                  <a
                    href={`tel:${ADMIN_SUPPORT_PHONE}`}
                    className="inline-flex items-center gap-1 font-mono font-bold tabular-nums accent-text hover:underline whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>{ADMIN_SUPPORT_PHONE}</span>
                  </a>
                </div>

                <button
                  type="button"
                  onClick={handleCopySupportPhone}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer ${
                    isDark
                      ? 'bg-[#0d1422] border-[#2b3b54] text-slate-200 hover:bg-[#192336]'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {copiedSupportPhone ? (
                    <>
                      <Check className="w-3 h-3 text-emerald-500 shrink-0" />
                      <span>Đã chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 shrink-0" />
                      <span>Sao chép</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </aside>
        </div>
      </main>

      {/* POPUP 1: ACCOUNT LOCKED */}
      {lockedPopupOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setLockedPopupOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl ${
              isDark
                ? 'bg-[#111827] border-[#243044] text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold">Tài khoản đang bị tạm khóa</h3>
                <p
                  className={`text-xs mt-1 leading-relaxed ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Tài khoản <strong className="font-mono">@{lockedPopupUsername}</strong> đã nhập
                  sai mật khẩu {MAX_FAILED_LOGIN_ATTEMPTS} lần liên tiếp.
                </p>
                <p
                  className={`text-xs mt-2 leading-relaxed ${
                    isDark ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  {lockedPopupUsername === 'admin'
                    ? 'Tài khoản quản trị sẽ tự động mở khóa sau 5 phút, hoặc bạn có thể dùng chức năng Quên mật khẩu bằng SĐT đã đăng ký.'
                    : `Vui lòng dùng chức năng Quên mật khẩu bằng SĐT đã đăng ký hoặc liên hệ Admin Kiendtstg (${ADMIN_SUPPORT_PHONE}) để mở khóa.`}
                </p>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setLockedPopupOpen(false);
                  handleOpenForgotModal();
                }}
                className={`h-9 px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                  isDark
                    ? 'border-[#2b3b54] text-slate-200 hover:bg-[#192336]'
                    : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Quên mật khẩu
              </button>
              <button
                type="button"
                onClick={() => setLockedPopupOpen(false)}
                className="h-9 px-4 rounded-lg accent-btn-primary text-xs font-bold cursor-pointer"
              >
                Đã hiểu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP 2: INVALID @vnpt.vn DOMAIN */}
      {domainPopupOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setDomainPopupOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-6 shadow-2xl ${
              isDark
                ? 'bg-[#111827] border-[#243044] text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-bold">Yêu cầu Email nội bộ VNPT</h3>
                <p
                  className={`text-xs mt-1.5 leading-relaxed ${
                    isDark ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  Hệ thống chỉ chấp nhận đăng ký mới bằng địa chỉ email có đuôi{' '}
                  <strong className="font-mono">@vnpt.vn</strong> (VD: tenban@vnpt.vn).
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setDomainPopupOpen(false)}
                className="h-9 px-4 rounded-lg accent-btn-primary text-xs font-bold cursor-pointer"
              >
                Kiểm tra lại Email
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP 3: FORGOT PASSWORD */}
      {forgotOpen && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setForgotOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border overflow-hidden shadow-2xl ${
              isDark
                ? 'bg-[#111827] border-[#243044] text-slate-100'
                : 'bg-white border-slate-200 text-slate-900'
            }`}
          >
            <div
              className={`px-5 py-4 border-b flex items-center justify-between gap-2 ${
                isDark ? 'border-[#243044]' : 'border-slate-200'
              }`}
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 accent-text" />
                <h3 className="text-sm font-bold">Cấp lại mật khẩu qua SĐT</h3>
              </div>
              <button
                type="button"
                onClick={() => setForgotOpen(false)}
                className="p-1 rounded-md opacity-70 hover:opacity-100 cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5">
              {forgotIssuedResult ? (
                <div className="space-y-4">
                  <div
                    className={`rounded-xl border p-3.5 text-xs ${
                      isDark
                        ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      <span>Đã cấp mật khẩu tạm 8 chữ số</span>
                    </div>
                    <p className="mt-1 opacity-90">
                      Tài khoản: <strong className="font-mono">@{forgotIssuedResult.username}</strong>{' '}
                      ({forgotIssuedResult.displayName}). Bạn sẽ được yêu cầu đổi mật khẩu mới ngay
                      sau khi đăng nhập.
                    </p>
                  </div>

                  <div
                    className={`rounded-xl border p-4 flex items-center justify-between gap-3 ${
                      isDark
                        ? 'bg-[#0d1422] border-[#243044]'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    <div>
                      <div className="text-[11px] opacity-70">Mật khẩu tạm thời</div>
                      <div className="text-xl font-bold font-mono tracking-widest mt-0.5 tabular-nums">
                        {forgotIssuedResult.tempPassword}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyIssuedPassword}
                      className={`h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        isDark
                          ? 'bg-[#192336] border-[#2e3e58] text-slate-100 hover:bg-[#22304a]'
                          : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {copiedIssuedPwd ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleUseIssuedPasswordToLogin}
                    className="w-full h-10 rounded-lg accent-btn-primary text-xs font-bold cursor-pointer"
                  >
                    Điền sẵn vào form đăng nhập
                  </button>
                </div>
              ) : forgotMatchedCandidates.length > 1 ? (
                <div className="space-y-3">
                  <p className="text-xs opacity-85">
                    Số điện thoại này khớp với {forgotMatchedCandidates.length} tài khoản. Chọn tài
                    khoản cần cấp mật khẩu tạm:
                  </p>
                  <div className="space-y-2">
                    {forgotMatchedCandidates.map((cand) => (
                      <button
                        key={cand.username}
                        type="button"
                        disabled={forgotLoading}
                        onClick={() => handlePickForgotCandidate(cand)}
                        className={`w-full p-3 rounded-xl border text-left flex items-center justify-between gap-2 cursor-pointer ${
                          isDark
                            ? 'bg-[#0d1422] border-[#243044] hover:border-[var(--accent-text)]'
                            : 'bg-slate-50 border-slate-200 hover:border-[var(--accent-primary)]'
                        }`}
                      >
                        <div>
                          <div className="text-xs font-bold">{cand.displayName || cand.username}</div>
                          <div className="text-[11px] font-mono opacity-70">@{cand.username}</div>
                        </div>
                        <ArrowRight className="w-4 h-4 accent-text shrink-0" />
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    Nhập số điện thoại bạn đã dùng khi đăng ký tài khoản. Hệ thống sẽ xác minh và
                    cấp mật khẩu tạm thời 8 chữ số ngay lập tức.
                  </p>

                  {forgotError && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-xs ${
                        isDark
                          ? 'bg-rose-950/40 border-rose-500/40 text-rose-200'
                          : 'bg-rose-50 border-rose-200 text-rose-800'
                      }`}
                    >
                      {forgotError}
                    </div>
                  )}

                  <div>
                    <label htmlFor="forgot-phone-input" className={labelClass}>
                      Số điện thoại đăng ký
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 opacity-50 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        id="forgot-phone-input"
                        type="tel"
                        required
                        autoFocus
                        value={forgotPhone}
                        onChange={(e) => setForgotPhone(e.target.value)}
                        placeholder="VD: 0912345678"
                        className={`${inputClass} pl-9`}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setForgotOpen(false)}
                      className={`h-9 px-3.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        isDark
                          ? 'border-[#2b3b54] text-slate-300 hover:bg-[#192336]'
                          : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      disabled={forgotLoading}
                      className="h-9 px-4 rounded-lg accent-btn-primary text-xs font-bold disabled:opacity-60 cursor-pointer"
                    >
                      {forgotLoading ? 'Đang kiểm tra...' : 'Cấp mật khẩu tạm'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
