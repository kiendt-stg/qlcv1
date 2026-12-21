import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  Moon,
  Phone,
  ShieldAlert,
  Sun,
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
import {
  AuthFlashlightToggle,
  AuthMountainScene,
  AuthPeekingOwl,
  FullPageFlashlightOverlay,
} from './AuthSceneVisuals';
import {
  AuthFlashlightHiddenItemsLayer,
  AuthFlashlightHuntHud,
  FLASHLIGHT_TREASURES,
  SCATTERED_TREASURES,
  computeBeamIllumination,
  playTreasureDiscoverySound,
} from './AuthFlashlightItems';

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

  // Interactive Reference Scene State (Night <-> Day, Full-Page Flashlight, Hidden Owls)
  const [isNightScene, setIsNightScene] = useState(true);
  const [flashlightOn, setFlashlightOn] = useState(false);
  const [showDayPassword, setShowDayPassword] = useState(false);
  const [isShiningOnPassword, setIsShiningOnPassword] = useState(false);
  const [topOwlLit, setTopOwlLit] = useState(0);
  const [bottomOwlLit, setBottomOwlLit] = useState(0);
  const [flashlightOrigin, setFlashlightOrigin] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [beamTarget, setBeamTarget] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [usernameFocused, setUsernameFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [owlHover, setOwlHover] = useState(false);
  const [owlLook, setOwlLook] = useState<{ x: number; y: number }>({ x: 0, y: 0.3 });
  const [discoveredIds, setDiscoveredIds] = useState<string[]>([]);
  const [lastFoundName, setLastFoundName] = useState<string | null>(null);
  const [hintItemId, setHintItemId] = useState<string | null>(null);

  const flashlightBtnRef = useRef<HTMLButtonElement>(null);
  const passwordWrapRef = useRef<HTMLDivElement>(null);
  const topOwlRef = useRef<HTMLDivElement>(null);
  const bottomOwlRef = useRef<HTMLDivElement>(null);
  const discoveredIdsRef = useRef<Set<string>>(new Set());
  const hintTimerRef = useRef<number | null>(null);

  const measureFlashlightOrigin = useCallback(() => {
    const rect = flashlightBtnRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const next = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    setFlashlightOrigin(next);
    return next;
  }, []);

  const markTreasureFound = useCallback((id: string) => {
    if (discoveredIdsRef.current.has(id)) return;
    const meta = FLASHLIGHT_TREASURES.find((t) => t.id === id);
    if (!meta) return;
    discoveredIdsRef.current.add(id);
    const nextList = Array.from(discoveredIdsRef.current);
    setDiscoveredIds(nextList);
    setLastFoundName(meta.name);
    setHintItemId((prev) => (prev === id ? null : prev));
    playTreasureDiscoverySound(nextList.length, nextList.length >= FLASHLIGHT_TREASURES.length);
  }, []);

  const evaluateBeamHits = useCallback(
    (tx: number, ty: number, originOverride?: { x: number; y: number }) => {
      // 1. Check if beam spotlight is shining onto the Password box
      const pwdRect = passwordWrapRef.current?.getBoundingClientRect();
      if (pwdRect) {
        const pad = 30;
        const hitPwd =
          tx >= pwdRect.left - pad &&
          tx <= pwdRect.right + pad &&
          ty >= pwdRect.top - pad &&
          ty <= pwdRect.bottom + pad;
        setIsShiningOnPassword(hitPwd);
      } else {
        setIsShiningOnPassword(false);
      }

      // 2. Compute illumination intensity (0..1) for Top Owl & Bottom Owl
      const calcLit = (el: HTMLDivElement | null) => {
        if (!el) return 0;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(tx - cx, ty - cy);
        return Math.max(0, Math.min(1, 1 - (d - 45) / 145));
      };

      const nextTopLit = calcLit(topOwlRef.current);
      const nextBottomLit = calcLit(bottomOwlRef.current);
      setTopOwlLit(nextTopLit);
      setBottomOwlLit(nextBottomLit);

      if (nextTopLit >= 0.56) markTreasureFound('owl-top');
      if (nextBottomLit >= 0.56) markTreasureFound('owl-bottom');

      // 3. Check all scattered full-screen hidden collectibles
      const activeOrigin = originOverride ?? flashlightOrigin;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      for (const item of SCATTERED_TREASURES) {
        if (discoveredIdsRef.current.has(item.id)) continue;
        const ix = ((item.xPct ?? 50) / 100) * vw;
        const iy = ((item.yPct ?? 50) / 100) * vh;
        const lit = computeBeamIllumination(ix, iy, activeOrigin, { x: tx, y: ty });
        if (lit >= 0.56) {
          markTreasureFound(item.id);
        }
      }
    },
    [flashlightOrigin, markTreasureFound]
  );

  const handleTriggerHint = useCallback(() => {
    const remaining = FLASHLIGHT_TREASURES.filter((t) => !discoveredIdsRef.current.has(t.id));
    if (remaining.length === 0) return;
    const pick = remaining[Math.floor(Math.random() * remaining.length)];
    setHintItemId(pick.id);
    if (hintTimerRef.current) {
      window.clearTimeout(hintTimerRef.current);
    }
    hintTimerRef.current = window.setTimeout(() => {
      setHintItemId(null);
      hintTimerRef.current = null;
    }, 2800);
  }, []);

  const handleResetHunt = useCallback(() => {
    discoveredIdsRef.current = new Set();
    setDiscoveredIds([]);
    setLastFoundName(null);
    setHintItemId(null);
  }, []);

  const handleTurnOffFlashlight = useCallback(() => {
    setFlashlightOn(false);
    setIsShiningOnPassword(false);
    setTopOwlLit(0);
    setBottomOwlLit(0);
    setHintItemId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!flashlightOn || !isNightScene) return;
    const onResizeOrScroll = () => {
      measureFlashlightOrigin();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleTurnOffFlashlight();
      }
    };
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [flashlightOn, isNightScene, measureFlashlightOrigin, handleTurnOffFlashlight]);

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

  const handleToggleDayNight = () => {
    setIsNightScene((prev) => {
      const nextNight = !prev;
      if (!nextNight) {
        setFlashlightOn(false);
        setIsShiningOnPassword(false);
        setTopOwlLit(0);
        setBottomOwlLit(0);
      }
      return nextNight;
    });
  };

  const handleToggleFlashlightOrEye = () => {
    if (!isNightScene) {
      setShowDayPassword((prev) => !prev);
      return;
    }

    if (flashlightOn) {
      setFlashlightOn(false);
      setIsShiningOnPassword(false);
      setTopOwlLit(0);
      setBottomOwlLit(0);
      return;
    }

    // Turn full-page flashlight ON and initially aim straight onto the Password box
    const origin = measureFlashlightOrigin();
    const pwdRect = passwordWrapRef.current?.getBoundingClientRect();
    const initTarget = pwdRect
      ? { x: pwdRect.left + pwdRect.width * 0.42, y: pwdRect.top + pwdRect.height / 2 }
      : origin
        ? { x: origin.x - 160, y: origin.y }
        : { x: 240, y: 320 };

    setBeamTarget(initTarget);
    setFlashlightOn(true);
    evaluateBeamHits(initTarget.x, initTarget.y, origin ?? undefined);
  };

  const updatePointerAim = (cx: number, cy: number) => {
    // Update Owl eye tracking across the entire screen
    const nx = (cx / Math.max(1, window.innerWidth)) * 2 - 1;
    const ny = (cy / Math.max(1, window.innerHeight)) * 2 - 1;
    setOwlLook({ x: nx, y: ny });

    if (isNightScene && flashlightOn) {
      const origin = measureFlashlightOrigin();
      setBeamTarget({ x: cx, y: cy });
      evaluateBeamHits(cx, cy, origin ?? undefined);
    }
  };

  const handleShellPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    updatePointerAim(e.clientX, e.clientY);
  };

  const handleShellTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!isNightScene || !flashlightOn) return;
    const touch = e.touches[0];
    if (!touch) return;
    updatePointerAim(touch.clientX, touch.clientY);
  };

  const handleUsernameTyping = (val: string) => {
    setLoginUsername(val);
    const ratio = Math.min(1, val.length / 22);
    setOwlLook({ x: ratio * 1.6 - 0.8, y: 0.55 });
  };

  const isPasswordPlaintext = isNightScene ? flashlightOn && isShiningOnPassword : showDayPassword;
  const aimAngleDeg =
    isNightScene && flashlightOn
      ? (Math.atan2(beamTarget.y - flashlightOrigin.y, beamTarget.x - flashlightOrigin.x) * 180) /
        Math.PI
      : 180;
  const inputThemeClass = isNightScene ? 'vnpt-auth-input--night' : 'vnpt-auth-input--day';

  return (
    <div
      onPointerMove={handleShellPointerMove}
      onTouchMove={handleShellTouchMove}
      className={`vnpt-auth-shell fixed inset-0 z-50 overflow-y-auto flex justify-center p-0 sm:p-4 lg:p-6 ${
        isNightScene ? 'vnpt-auth-shell--night' : 'vnpt-auth-shell--day'
      }`}
    >
      {/* Hidden Scattered Collectibles Layer (emerges when swept by the golden flashlight beam) */}
      <AuthFlashlightHiddenItemsLayer
        active={isNightScene && flashlightOn}
        origin={flashlightOrigin}
        target={beamTarget}
        discoveredIds={discoveredIds}
        hintItemId={hintItemId}
      />

      {/* Full-Viewport Aimable Golden Flashlight Beam (Night Mode) */}
      <FullPageFlashlightOverlay
        active={isNightScene && flashlightOn}
        origin={flashlightOrigin}
        target={beamTarget}
      />

      {/* Unobtrusive Top-Center Treasure Discovery Progress HUD (only shown while flashlight is ON) */}
      <AuthFlashlightHuntHud
        active={isNightScene && flashlightOn}
        discoveredIds={discoveredIds}
        lastFoundName={lastFoundName}
        onTriggerHint={handleTriggerHint}
        onResetHunt={handleResetHunt}
        onTurnOffFlashlight={handleTurnOffFlashlight}
      />

      <div
        className={`vnpt-auth-card relative z-10 w-full max-w-[920px] my-auto min-h-[100dvh] sm:min-h-0 sm:rounded-[28px] sm:border overflow-hidden grid grid-cols-1 lg:grid-cols-12 ${
          isNightScene ? 'vnpt-auth-card--night' : 'vnpt-auth-card--day'
        }`}
      >
        {/* Left Interactive Night / Day VNPT Digital Transformation Panel (Desktop) */}
        <div className="hidden lg:block lg:col-span-5 p-3">
          <AuthMountainScene
            isNight={isNightScene}
            onToggleTheme={handleToggleDayNight}
          />
        </div>

        {/* Right Interactive Auth Form Column */}
        <div className="col-span-1 lg:col-span-7 flex flex-col min-h-[100dvh] sm:min-h-0 relative">
          {/* Mobile & Tablet Interactive Night / Day VNPT Hero */}
          <div className="lg:hidden shrink-0">
            <AuthMountainScene
              isNight={isNightScene}
              onToggleTheme={handleToggleDayNight}
              compactMobile
            />
          </div>

          {/* Desktop Top-Right Subtle Night / Day Quick Switch */}
          <div className="hidden lg:flex items-center justify-end px-7 pt-5">
            <button
              type="button"
              onClick={handleToggleDayNight}
              title={isNightScene ? 'Chuyển sang giao diện Ban ngày' : 'Chuyển sang giao diện Ban đêm'}
              className={`h-8 px-2.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                isNightScene
                  ? 'bg-slate-800/75 border-slate-700/80 text-slate-300 hover:text-white hover:border-sky-400/50'
                  : 'bg-white/85 border-slate-300/80 text-slate-700 hover:text-[#005aab] hover:border-sky-400'
              }`}
            >
              {isNightScene ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                  <span>Ban ngày</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Ban đêm</span>
                </>
              )}
            </button>
          </div>

          {/* Main Form Body */}
          <div
            className={`relative z-10 -mt-3 lg:mt-0 rounded-t-2xl lg:rounded-none px-5 sm:px-9 pt-6 pb-5 lg:py-4 flex-1 flex flex-col lg:justify-center transition-colors duration-500 ${
              isNightScene
                ? 'bg-[#0d1424] lg:bg-transparent text-slate-100'
                : 'bg-[#f4f9fe] lg:bg-transparent text-slate-900'
            }`}
          >
            {/* Centered Heading */}
            <div className="text-center mb-7 lg:mb-8">
              <h2
                className={`text-2xl sm:text-[28px] font-extrabold tracking-tight transition-colors duration-500 ${
                  isNightScene ? 'text-white' : 'text-slate-900'
                }`}
              >
                {tab === 'login' ? 'Đăng nhập' : 'Đăng ký tài khoản'}
              </h2>
              <p
                className={`text-xs mt-1.5 transition-colors duration-500 ${
                  isNightScene ? 'text-slate-400' : 'text-slate-500'
                }`}
              >
                {tab === 'login'
                  ? isNightScene
                    ? flashlightOn
                      ? `Rê đèn pin vào mật khẩu để xem, hoặc soi khắp trang để tìm ${FLASHLIGHT_TREASURES.length} vật phẩm ẩn`
                      : `Bấm đèn pin ở ô mật khẩu để soi toàn trang & tìm ${FLASHLIGHT_TREASURES.length} vật phẩm ẩn`
                    : 'Đăng nhập bằng tài khoản nhân viên VNPT để làm việc'
                  : 'Tạo tài khoản nhân viên bằng email @vnpt.vn'}
              </p>
            </div>

            {idleLogoutMessage && (
              <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-200 text-xs font-medium flex items-start justify-between gap-2">
                <div className="flex items-start gap-2">
                  <Clock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span className={isNightScene ? 'text-amber-200' : 'text-amber-900'}>
                    {idleLogoutMessage}
                  </span>
                </div>
                {onClearIdleLogoutMessage && (
                  <button
                    type="button"
                    onClick={onClearIdleLogoutMessage}
                    className="opacity-80 hover:opacity-100 p-0.5 shrink-0 cursor-pointer"
                    aria-label="Đóng thông báo"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}

            {errorMsg && (
              <div
                className={`mb-4 p-3 rounded-xl border text-xs font-medium flex items-start gap-2 ${
                  isNightScene
                    ? 'bg-rose-500/15 border-rose-400/40 text-rose-200'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {tab === 'login' ? (
              <div className="w-full max-w-[400px] mx-auto relative">
                <form onSubmit={handleLoginSubmit} className="space-y-4">
                  {/* Username Field with Hidden Top Owl perched above (revealed by shining UP!) */}
                  <div
                    className="relative pt-1"
                    onMouseEnter={() => setOwlHover(true)}
                    onMouseLeave={() => setOwlHover(false)}
                  >
                    <div
                      ref={topOwlRef}
                      className="pointer-events-none absolute -top-[44px] left-5 z-10"
                    >
                      {hintItemId === 'owl-top' && (
                        <span className="absolute -inset-2 rounded-full border-2 border-amber-300/80 animate-ping" />
                      )}
                      <AuthPeekingOwl
                        litAmount={
                          flashlightOn
                            ? Math.max(topOwlLit, hintItemId === 'owl-top' ? 0.45 : 0)
                            : usernameFocused || owlHover
                              ? 0.22
                              : 0
                        }
                        dayVisible={usernameFocused || owlHover || loginUsername.length > 0}
                        coveringEyes={passwordFocused && !isPasswordPlaintext}
                        lookX={owlLook.x}
                        lookY={owlLook.y}
                        isNight={isNightScene}
                        variant="top"
                      />
                    </div>
                    <label className="sr-only" htmlFor="vnpt-login-username">
                      Tên đăng nhập (Username)
                    </label>
                    <input
                      id="vnpt-login-username"
                      type="text"
                      required
                      autoComplete="username"
                      value={loginUsername}
                      onFocus={() => {
                        setUsernameFocused(true);
                        setPasswordFocused(false);
                      }}
                      onBlur={() => setUsernameFocused(false)}
                      onChange={(e) => handleUsernameTyping(e.target.value)}
                      placeholder="Tên đăng nhập (VD: nguyenvana)"
                      className={`relative z-10 w-full h-12 px-4 rounded-2xl border text-sm focus:outline-none transition ${inputThemeClass}`}
                    />
                  </div>

                  {/* Password Field with Full-Page Swiveling Flashlight Toggle */}
                  <div>
                    <div ref={passwordWrapRef} className="relative rounded-2xl">
                      <label className="sr-only" htmlFor="vnpt-login-password">
                        Mật khẩu
                      </label>
                      <input
                        id="vnpt-login-password"
                        type={isPasswordPlaintext ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={loginPassword}
                        onFocus={() => {
                          setPasswordFocused(true);
                          setUsernameFocused(false);
                        }}
                        onBlur={() => setPasswordFocused(false)}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="Nhập mật khẩu của bạn"
                        className={`relative z-10 w-full h-12 pl-4 pr-14 rounded-2xl border text-sm focus:outline-none transition ${inputThemeClass} ${
                          isNightScene && isPasswordPlaintext
                            ? 'text-amber-50 font-mono tracking-wide border-amber-300/75 shadow-[0_0_24px_rgba(253,224,71,0.22)]'
                            : ''
                        }`}
                      />

                      <div className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20">
                        <AuthFlashlightToggle
                          buttonRef={flashlightBtnRef}
                          isNight={isNightScene}
                          active={isNightScene ? flashlightOn : showDayPassword}
                          aimAngleDeg={aimAngleDeg}
                          onToggle={handleToggleFlashlightOrEye}
                        />
                      </div>
                    </div>

                    <div className="flex justify-end mt-2 pr-1">
                      <button
                        type="button"
                        onClick={handleOpenForgotModal}
                        className={`text-xs font-semibold hover:underline cursor-pointer transition-colors ${
                          isNightScene
                            ? 'text-slate-300 hover:text-sky-300'
                            : 'text-slate-600 hover:text-[#005aab]'
                        }`}
                      >
                        Quên mật khẩu?
                      </button>
                    </div>
                  </div>

                  {/* Primary Gradient Submit CTA */}
                  <button
                    type="submit"
                    disabled={loginLoading}
                    className="vnpt-auth-submit-btn w-full h-12 px-5 font-bold rounded-2xl flex items-center justify-center gap-2 text-sm cursor-pointer disabled:opacity-70"
                  >
                    <span>{loginLoading ? 'Đang kiểm tra...' : 'Đăng nhập'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>

                {/* Switch to Register link */}
                <div
                  className={`mt-5 text-center text-xs ${
                    isNightScene ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  Bạn chưa có tài khoản?{' '}
                  <button
                    type="button"
                    onClick={() => switchTab('register')}
                    className={`font-bold hover:underline cursor-pointer ${
                      isNightScene ? 'text-white hover:text-sky-300' : 'text-[#005aab]'
                    }`}
                  >
                    Đăng ký
                  </button>
                </div>

                {/* Understated Demo Account Quick Entry + Hidden Bottom Baby Owl (shine DOWN to find!) */}
                <div className="relative mt-5 pt-4 border-t border-slate-500/20">
                  <button
                    type="button"
                    disabled={demoLoading}
                    onClick={handleDemoLogin}
                    className={`w-full h-10 px-3 rounded-xl border text-xs font-semibold transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-70 ${
                      isNightScene
                        ? 'bg-slate-800/60 hover:bg-slate-800 text-slate-300 border-slate-700/80'
                        : 'bg-white/80 hover:bg-white text-slate-700 border-slate-200/90'
                    }`}
                  >
                    <span>
                      {demoLoading
                        ? 'Đang tải tài khoản mẫu...'
                        : 'Trải nghiệm nhanh tài khoản mẫu (kinhdoanh_vnpt)'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-70" />
                  </button>

                  {/* Hidden Bottom Baby Owl — shine the flashlight DOWN below the form to discover it! */}
                  {isNightScene && (
                    <div
                      ref={bottomOwlRef}
                      className="pointer-events-none relative flex justify-end pr-6 mt-2 h-11 items-end"
                    >
                      <div className="relative">
                        {hintItemId === 'owl-bottom' && (
                          <span className="absolute -inset-2 rounded-full border-2 border-amber-300/80 animate-ping" />
                        )}
                        <AuthPeekingOwl
                          litAmount={
                            flashlightOn
                              ? Math.max(bottomOwlLit, hintItemId === 'owl-bottom' ? 0.45 : 0)
                              : 0
                          }
                          coveringEyes={false}
                          lookX={owlLook.x}
                          lookY={owlLook.y}
                          isNight={isNightScene}
                          variant="bottom"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="w-full max-w-[400px] mx-auto">
                <form onSubmit={handleRegisterSubmit} className="space-y-3">
                  {registerLimitReached && (
                    <div className="p-3 rounded-xl bg-amber-500/15 border border-amber-400/40 text-xs font-semibold flex items-start gap-2">
                      <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span className={isNightScene ? 'text-amber-200' : 'text-amber-900'}>
                        Số lượng user đã đủ, vui lòng liên hệ Admin Kiendtstg( 0886307040) để được cấp tài khoản
                      </span>
                    </div>
                  )}
                  <div>
                    <label
                      className={`block text-[11px] font-semibold mb-1 ${
                        isNightScene ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Tên đăng nhập (viết liền không dấu) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={regUsername}
                      onChange={(e) =>
                        setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                      }
                      placeholder="VD: nguyenvana"
                      className={`w-full h-10 px-3.5 rounded-xl border text-sm font-mono focus:outline-none ${inputThemeClass}`}
                    />
                  </div>
                  <div>
                    <label
                      className={`block text-[11px] font-semibold mb-1 ${
                        isNightScene ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Tên hiển thị (Họ &amp; Tên) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={regDisplayName}
                      onChange={(e) => setRegDisplayName(e.target.value)}
                      placeholder="VD: Nguyễn Văn A"
                      className={`w-full h-10 px-3.5 rounded-xl border text-sm focus:outline-none ${inputThemeClass}`}
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        className={`block text-[11px] font-semibold mb-1 ${
                          isNightScene ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        Email VNPT <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={regEmail}
                        onChange={(e) => setRegEmail(e.target.value)}
                        placeholder="ten@vnpt.vn"
                        className={`w-full h-10 px-3.5 rounded-xl border text-sm focus:outline-none ${inputThemeClass}`}
                      />
                    </div>
                    <div>
                      <label
                        className={`block text-[11px] font-semibold mb-1 ${
                          isNightScene ? 'text-slate-300' : 'text-slate-700'
                        }`}
                      >
                        Số điện thoại <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="tel"
                        required
                        autoComplete="tel"
                        value={regPhone}
                        onChange={(e) => setRegPhone(e.target.value)}
                        placeholder="0912345678"
                        className={`w-full h-10 px-3.5 rounded-xl border text-sm font-mono focus:outline-none ${inputThemeClass}`}
                      />
                    </div>
                  </div>
                  <div>
                    <label
                      className={`block text-[11px] font-semibold mb-1 ${
                        isNightScene ? 'text-slate-300' : 'text-slate-700'
                      }`}
                    >
                      Mật khẩu (tối thiểu 4 ký tự) <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Nhập mật khẩu tự chọn"
                      className={`w-full h-10 px-3.5 rounded-xl border text-sm focus:outline-none ${inputThemeClass}`}
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={regLoading}
                    className="w-full h-11 px-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl transition flex items-center justify-center gap-2 text-sm mt-1 cursor-pointer disabled:opacity-70"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>{regLoading ? 'Đang khởi tạo...' : 'Tạo Tài Khoản Ngay'}</span>
                  </button>
                </form>

                <div
                  className={`mt-4 text-center text-xs ${
                    isNightScene ? 'text-slate-400' : 'text-slate-600'
                  }`}
                >
                  Đã có tài khoản nhân viên?{' '}
                  <button
                    type="button"
                    onClick={() => switchTab('login')}
                    className={`font-bold hover:underline cursor-pointer ${
                      isNightScene ? 'text-white hover:text-sky-300' : 'text-[#005aab]'
                    }`}
                  >
                    Đăng nhập ngay
                  </button>
                </div>
              </div>
            )}

            {/* Mobile-only Concise VNPT Capabilities Summary (balances tall phone screens) */}
            <div className="lg:hidden mt-auto pt-6 w-full max-w-[400px] mx-auto">
              <div className="pt-4 border-t border-slate-500/20 space-y-2">
                <div
                  className={`text-[11px] font-semibold ${
                    isNightScene ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  Nghiệp vụ tích hợp VNPT Ngã Năm
                </div>
                <ul
                  className={`space-y-1.5 text-xs ${
                    isNightScene ? 'text-slate-300' : 'text-slate-600'
                  }`}
                >
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>Hợp đồng, hóa đơn điện tử &amp; đối soát công nợ</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>Phiếu lương A4, tính hoa hồng &amp; ký điện tử nhanh</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                    <span>Trợ lý AI bóc tách Zalo, XML/PDF &amp; theo dõi KPI</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Quiet Footer */}
          <div
            className={`px-5 sm:px-6 py-3 text-center shrink-0 border-t transition-colors duration-500 ${
              isNightScene
                ? 'border-slate-800/80 bg-[#0a101d]/60 text-slate-400'
                : 'border-slate-200/80 bg-white/60 text-slate-600'
            }`}
          >
            <p className="text-[11px] font-medium">
              © 2026 ·{' '}
              <span className={`font-bold ${isNightScene ? 'text-slate-200' : 'text-slate-800'}`}>
                Đoàn Trung Kiên (Kiendt.stg)
              </span>{' '}
              · VNPT Ngã Năm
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
