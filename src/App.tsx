import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  Calculator,
  CalendarCheck,
  CalendarRange,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  FileCheck2,
  FileDown,
  FileSpreadsheet,
  HardDrive,
  IdCard,
  Inbox,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  LogOut,
  Moon,
  Pencil,
  PieChart,
  PlusCircle,
  Printer,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sun,
  Table as TableIcon,
  Trash2,
  Upload,
  UserCog,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { AdminMembersModal } from './components/AdminMembersModal';
import { AuthScreen } from './components/AuthScreen';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { ConfirmModal } from './components/ConfirmModal';
import { CustomOptionModal } from './components/CustomOptionModal';
import { DebtStatusModal } from './components/DebtStatusModal';
import { DriveModal } from './components/DriveModal';
import { PayslipModal } from './components/PayslipModal';
import { ProfileInfoModal } from './components/ProfileInfoModal';
import { RecordModal } from './components/RecordModal';
import { RenewalCenterModal } from './components/RenewalCenterModal';
import { ToastContainer } from './components/ToastContainer';
import { TrashModal } from './components/TrashModal';
import { VnptLogo } from './components/VnptLogo';
import {
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  DEFAULT_UNIT_HEADER,
  DISPLAY_MODE_STORAGE_KEY,
  KPI_COLLAPSED_STORAGE_KEY,
  KPI_METRICS_CONFIG,
  KPI_VISIBLE_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  THEME_STORAGE_KEY,
  TRASH_RECORD_TTL_MS,
} from './constants';
import {
  ensureAuthSignedIn,
  ensureDefaultAdminAccount,
  fetchUserByUsername,
  getLocalUsersStore,
  safeStorage,
  saveFullUserData,
  setLocalUsersStore,
  subscribeUserAccount,
} from './services/storage';
import {
  ContractRecord,
  DisplayMode,
  KpiMetricId,
  KpiTotals,
  ThemeMode,
  ToastItem,
  ToastType,
  TrashedContractRecord,
  UserAccountData,
  UserProfile,
} from './types';
import {
  compareRecordsByContractDateAsc,
  computeRecordMetrics,
  computeRenewalInfo,
  createDefaultProfile,
  formatDateVN,
  formatPeriodLabel,
  formatVND,
  getTodayISODate,
  getYearMonth,
  isPeriodLocked,
  isRecordLocked,
  normalizeUnitHeader,
  parseRecordServices,
  parseVNDateInputToISO,
} from './utils/formatters';

function pruneExpiredTrashItems(
  items: TrashedContractRecord[] | undefined,
  nowMs = Date.now()
): TrashedContractRecord[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => {
    if (!item || !item.record || !item.deletedAt) return false;
    const ms = new Date(item.deletedAt).getTime();
    return Number.isFinite(ms) && nowMs - ms < TRASH_RECORD_TTL_MS;
  });
}

interface InlineTextCellProps {
  value: string;
  placeholder: string;
  maxLength?: number;
  disabled?: boolean;
  className?: string;
  onCommit: (nextVal: string) => void;
}

const InlineTextCell: React.FC<InlineTextCellProps> = ({
  value,
  placeholder,
  maxLength,
  disabled,
  className = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  const handleBlur = () => {
    if (draft !== value) {
      onCommit(draft);
    }
  };

  return (
    <input
      type="text"
      value={draft}
      placeholder={placeholder}
      maxLength={maxLength}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};

interface InlineNumberCellProps {
  value: number;
  disabled?: boolean;
  className?: string;
  onCommit: (nextVal: string) => void;
}

const InlineNumberCell: React.FC<InlineNumberCellProps> = ({
  value,
  disabled,
  className = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  return (
    <input
      type="number"
      step="0.5"
      min={0}
      max={100}
      value={draft}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== String(value)) {
          onCommit(draft);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};

export default function App() {
  // Auth & Workspace Owner State
  const [activeUsername, setActiveUsername] = useState('');
  const [activeProfileName, setActiveProfileName] = useState('');
  const [activeUserProfile, setActiveUserProfile] = useState<UserProfile>(() =>
    createDefaultProfile()
  );
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(false);
  const [currentSessionStartedAt, setCurrentSessionStartedAt] = useState<string | null>(null);

  // Admin Member Inspection State
  const [viewedMemberUsername, setViewedMemberUsername] = useState('');
  const [viewedMemberDisplayName, setViewedMemberDisplayName] = useState('');
  const [viewedMemberProfile, setViewedMemberProfile] = useState<UserProfile>(() =>
    createDefaultProfile()
  );

  // Workspace Data
  const [records, setRecords] = useState<ContractRecord[]>([]);
  const [trashedRecords, setTrashedRecords] = useState<TrashedContractRecord[]>([]);
  const [services, setServices] = useState<string[]>([...DEFAULT_SERVICES]);
  const [docStatuses, setDocStatuses] = useState<string[]>([...DEFAULT_DOC_STATUSES]);
  const [lockedPeriods, setLockedPeriods] = useState<Record<string, boolean>>({});
  const [googleClientId, setGoogleClientId] = useState('');
  const [autoSaveStatus, setAutoSaveStatus] = useState<'saved' | 'saving' | 'local-only'>('saved');

  // UI Preferences
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    safeStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  );
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    const saved = safeStorage.getItem(DISPLAY_MODE_STORAGE_KEY);
    if (saved === 'card' || saved === 'table') return saved;
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table';
  });
  const [kpiVisibleIds, setKpiVisibleIds] = useState<KpiMetricId[]>(() => {
    try {
      const raw = JSON.parse(safeStorage.getItem(KPI_VISIBLE_STORAGE_KEY) || 'null');
      if (Array.isArray(raw) && raw.length) return raw as KpiMetricId[];
    } catch {
      // fallback to defaults
    }
    return KPI_METRICS_CONFIG.filter((m) => m.defaultVisible).map((m) => m.id);
  });
  const [isKpiCollapsed, setIsKpiCollapsed] = useState<boolean>(
    () => safeStorage.getItem(KPI_COLLAPSED_STORAGE_KEY) === 'true'
  );

  // Filters
  const [selectedPeriod, setSelectedPeriod] = useState('ALL');
  const [filterKeyword, setFilterKeyword] = useState('');
  const [filterService, setFilterService] = useState('ALL');
  const [filterDocStatus, setFilterDocStatus] = useState('ALL');
  const [filterInvoiceStatus, setFilterInvoiceStatus] = useState('ALL');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('ALL');
  const [filterRenewalStatus, setFilterRenewalStatus] = useState('ALL');

  // Popovers & Dropdowns
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [excelImportMenuOpen, setExcelImportMenuOpen] = useState(false);
  const [kpiCustomizeOpen, setKpiCustomizeOpen] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);

  // Modals
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<ContractRecord | null>(null);
  const [customOptionModalType, setCustomOptionModalType] = useState<'service' | 'docStatus' | null>(
    null
  );
  const [renewalModalOpen, setRenewalModalOpen] = useState(false);
  const [debtModalOpen, setDebtModalOpen] = useState(false);
  const [payslipModalOpen, setPayslipModalOpen] = useState(false);
  const [profileModalState, setProfileModalState] = useState<{
    open: boolean;
    focus: 'personal' | 'approver';
  }>({ open: false, focus: 'personal' });
  const [changePwdModalState, setChangePwdModalState] = useState<{
    open: boolean;
    forced: boolean;
  }>({ open: false, forced: false });
  const [adminMembersModalOpen, setAdminMembersModalOpen] = useState(false);
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);

  // Confirm Dialog & Toasts
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    onConfirm: (() => Promise<void> | void) | null;
  }>({ open: false, title: '', message: '', onConfirm: null });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Refs for outside click & file input
  const userMenuWrapperRef = useRef<HTMLDivElement>(null);
  const excelImportWrapperRef = useRef<HTMLDivElement>(null);
  const kpiCustomizeWrapperRef = useRef<HTMLDivElement>(null);
  const filterWrapperRef = useRef<HTMLDivElement>(null);
  const excelImportInputRef = useRef<HTMLInputElement>(null);
  const isCloudWriteInFlightRef = useRef(false);
  const lastCloudWarnAtRef = useRef(0);
  const lastSttTapRef = useRef<{ id: string; time: number } | null>(null);

  // Latest state ref for unload & persistence
  const latestWorkspaceRef = useRef({
    activeUsername,
    activeProfileName,
    isAdminUser,
    viewedMemberUsername,
    viewedMemberDisplayName,
    records,
    trashedRecords,
    services,
    docStatuses,
    lockedPeriods,
    googleClientId,
  });

  useEffect(() => {
    latestWorkspaceRef.current = {
      activeUsername,
      activeProfileName,
      isAdminUser,
      viewedMemberUsername,
      viewedMemberDisplayName,
      records,
      trashedRecords,
      services,
      docStatuses,
      lockedPeriods,
      googleClientId,
    };
  }, [
    activeUsername,
    activeProfileName,
    isAdminUser,
    viewedMemberUsername,
    viewedMemberDisplayName,
    records,
    trashedRecords,
    services,
    docStatuses,
    lockedPeriods,
    googleClientId,
  ]);

  const showToast = useCallback((message: string, type: ToastType = 'info') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const requestConfirm = useCallback(
    (title: string, message: string, onOk: () => Promise<void> | void) => {
      setConfirmState({ open: true, title, message, onConfirm: onOk });
    },
    []
  );

  // Sync theme class on html and body
  useEffect(() => {
    const isDark = themeMode === 'dark';
    document.documentElement.classList.toggle('dark-theme', isDark);
    document.body.classList.toggle('dark-theme', isDark);
    safeStorage.setItem(THEME_STORAGE_KEY, themeMode);
  }, [themeMode]);

  // Outside click handler for popovers
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (userMenuWrapperRef.current && !userMenuWrapperRef.current.contains(target)) {
        setUserMenuOpen(false);
      }
      if (excelImportWrapperRef.current && !excelImportWrapperRef.current.contains(target)) {
        setExcelImportMenuOpen(false);
      }
      if (kpiCustomizeWrapperRef.current && !kpiCustomizeWrapperRef.current.contains(target)) {
        setKpiCustomizeOpen(false);
      }
      if (filterWrapperRef.current && !filterWrapperRef.current.contains(target)) {
        setFilterPopoverOpen(false);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    return () => document.removeEventListener('click', handleOutsideClick);
  }, []);

  const persistLocalSnapshot = useCallback(() => {
    const cur = latestWorkspaceRef.current;
    const targetUser =
      cur.isAdminUser && cur.viewedMemberUsername ? cur.viewedMemberUsername : cur.activeUsername;
    if (!targetUser) return;
    const store = getLocalUsersStore();
    const existing = store[targetUser] || ({
      username: targetUser,
      displayName:
        cur.isAdminUser && cur.viewedMemberUsername
          ? cur.viewedMemberDisplayName
          : cur.activeProfileName || targetUser,
    } as UserAccountData);

    store[targetUser] = {
      ...existing,
      records: cur.records,
      trashedRecords: pruneExpiredTrashItems(cur.trashedRecords),
      services: cur.services,
      docStatuses: cur.docStatuses,
      lockedPeriods: cur.lockedPeriods,
      googleClientId: cur.googleClientId,
      updatedAt: new Date().toISOString(),
    };
    setLocalUsersStore(store);
  }, []);

  useEffect(() => {
    const onBeforeUnload = () => persistLocalSnapshot();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') persistLocalSnapshot();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [persistLocalSnapshot]);

  const persistWorkspaceData = useCallback(
    async (
      nextOverrides: Partial<{
        records: ContractRecord[];
        trashedRecords: TrashedContractRecord[];
        services: string[];
        docStatuses: string[];
        lockedPeriods: Record<string, boolean>;
        googleClientId: string;
      }> = {}
    ) => {
      const cur = latestWorkspaceRef.current;
      const targetUser =
        cur.isAdminUser && cur.viewedMemberUsername
          ? cur.viewedMemberUsername
          : cur.activeUsername;
      if (!targetUser) return;

      const sortedRecords = (nextOverrides.records ?? cur.records)
        .slice()
        .sort(compareRecordsByContractDateAsc);
      const validTrash = pruneExpiredTrashItems(
        nextOverrides.trashedRecords ?? cur.trashedRecords
      );

      const payload: Partial<UserAccountData> = {
        username: targetUser,
        displayName:
          cur.isAdminUser && cur.viewedMemberUsername
            ? cur.viewedMemberDisplayName
            : cur.activeProfileName || targetUser,
        records: sortedRecords,
        trashedRecords: validTrash,
        services: nextOverrides.services ?? cur.services,
        docStatuses: nextOverrides.docStatuses ?? cur.docStatuses,
        lockedPeriods: nextOverrides.lockedPeriods ?? cur.lockedPeriods,
        googleClientId: nextOverrides.googleClientId ?? cur.googleClientId,
      };

      setAutoSaveStatus('saving');
      isCloudWriteInFlightRef.current = true;
      try {
        const res = await saveFullUserData(targetUser, payload);
        if (res.cloudSynced) {
          setAutoSaveStatus('saved');
        } else {
          setAutoSaveStatus('local-only');
          const now = Date.now();
          if (now - lastCloudWarnAtRef.current > 15000) {
            lastCloudWarnAtRef.current = now;
            showToast(
              'Chưa đồng bộ được lên Firebase (tạm lưu trên máy). Kiểm tra mạng hoặc tên miền Authorized domains trên Firebase.',
              'warning'
            );
          }
        }
      } finally {
        isCloudWriteInFlightRef.current = false;
      }
    },
    [showToast]
  );

  // Presence heartbeat every 45 seconds
  useEffect(() => {
    if (!activeUsername) return;
    const sendBeat = async () => {
      try {
        await saveFullUserData(activeUsername, {
          lastActiveAt: new Date().toISOString(),
          sessionStartedAt: currentSessionStartedAt || new Date().toISOString(),
        });
      } catch {
        // ignore heartbeat failures
      }
    };
    const timer = setInterval(sendBeat, 45000);
    return () => clearInterval(timer);
  }, [activeUsername, currentSessionStartedAt]);

  const enterWorkspace = useCallback(
    async (userData: UserAccountData) => {
      const uname = userData.username.trim().toLowerCase();
      const adminFlag = uname === 'admin' || userData.role === 'admin';
      const nowIso = new Date().toISOString();
      const prof = createDefaultProfile({
        displayName: userData.displayName || uname,
        employeeCode: userData.employeeCode || '',
        jobTitle: userData.jobTitle || '',
        workplace: userData.workplace || '',
        unitHeader: userData.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: userData.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: userData.approverJobTitle || '',
        approverName: userData.approverName || '',
      });

      const sortedRecs = (Array.isArray(userData.records) ? userData.records : [])
        .slice()
        .sort(compareRecordsByContractDateAsc);
      const rawTrash = Array.isArray(userData.trashedRecords) ? userData.trashedRecords : [];
      const validTrash = pruneExpiredTrashItems(rawTrash);

      setActiveUsername(uname);
      setActiveProfileName(userData.displayName || uname);
      setActiveUserProfile(prof);
      setIsAdminUser(adminFlag);
      setViewedMemberUsername('');
      setViewedMemberDisplayName('');
      setViewedMemberProfile(createDefaultProfile());
      setCurrentSessionStartedAt(nowIso);

      const forcePwd =
        uname === 'admin' &&
        (String(userData.password || '') === 'admin123' || Boolean(userData.mustChangePassword));
      setMustChangePassword(forcePwd);

      setRecords(sortedRecs);
      setTrashedRecords(validTrash);
      setServices(
        Array.isArray(userData.services) && userData.services.length
          ? [...userData.services]
          : [...DEFAULT_SERVICES]
      );
      setDocStatuses(
        Array.isArray(userData.docStatuses) && userData.docStatuses.length
          ? [...userData.docStatuses]
          : [...DEFAULT_DOC_STATUSES]
      );
      setLockedPeriods(
        userData.lockedPeriods && typeof userData.lockedPeriods === 'object'
          ? { ...userData.lockedPeriods }
          : {}
      );
      setGoogleClientId(userData.googleClientId || '');
      setSelectedPeriod('ALL');

      safeStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ username: uname, displayName: userData.displayName || uname })
      );

      await saveFullUserData(uname, {
        lastActiveAt: nowIso,
        sessionStartedAt: nowIso,
        ...(rawTrash.length !== validTrash.length ? { trashedRecords: validTrash } : {}),
      });

      if (forcePwd) {
        setChangePwdModalState({ open: true, forced: true });
      }
    },
    []
  );

  // Restore session on startup
  useEffect(() => {
    const restoreSession = async () => {
      await ensureDefaultAdminAccount();
      await ensureAuthSignedIn();
      const rawSession = safeStorage.getItem(SESSION_STORAGE_KEY);
      if (!rawSession) return;
      try {
        const session = JSON.parse(rawSession) as { username?: string };
        const uname = String(session?.username || '')
          .trim()
          .toLowerCase();
        if (!uname) return;
        const userData = await fetchUserByUsername(uname);
        if (userData && !userData.deletedAt) {
          await enterWorkspace(userData);
        } else {
          safeStorage.removeItem(SESSION_STORAGE_KEY);
        }
      } catch {
        safeStorage.removeItem(SESSION_STORAGE_KEY);
      }
    };
    restoreSession();
  }, [enterWorkspace]);

  const handleLogout = useCallback(() => {
    setUserMenuOpen(false);
    setTrashModalOpen(false);
    setActiveUsername('');
    setActiveProfileName('');
    setActiveUserProfile(createDefaultProfile());
    setViewedMemberUsername('');
    setViewedMemberDisplayName('');
    setViewedMemberProfile(createDefaultProfile());
    setTrashedRecords([]);
    setIsAdminUser(false);
    setCurrentSessionStartedAt(null);
    safeStorage.removeItem(SESSION_STORAGE_KEY);
  }, []);

  // Current target user/profile (either self or inspected member by Admin)
  const isViewingMember = Boolean(isAdminUser && viewedMemberUsername);
  const targetUsername = isViewingMember ? viewedMemberUsername : activeUsername;
  const targetProfile: UserProfile = isViewingMember
    ? { ...viewedMemberProfile, displayName: viewedMemberDisplayName || viewedMemberUsername }
    : { ...activeUserProfile, displayName: activeProfileName || activeUsername };

  // Real-time Firestore listener so updates from other web/tabs sync automatically
  useEffect(() => {
    if (!targetUsername) return;
    let active = true;

    const unsubscribe = subscribeUserAccount(
      targetUsername,
      (remoteData, meta) => {
        if (!active || meta.hasPendingWrites || isCloudWriteInFlightRef.current) return;

        const cur = latestWorkspaceRef.current;
        const currentlyViewingMember = Boolean(cur.isAdminUser && cur.viewedMemberUsername);
        if (!currentlyViewingMember && remoteData.deletedAt) {
          showToast('Tài khoản này đã bị xóa trên hệ thống.', 'error');
          handleLogout();
          return;
        }

        const nextRecords = (Array.isArray(remoteData.records) ? remoteData.records : [])
          .slice()
          .sort(compareRecordsByContractDateAsc);
        const nextTrashedRecords = pruneExpiredTrashItems(remoteData.trashedRecords);
        const nextServices =
          Array.isArray(remoteData.services) && remoteData.services.length
            ? [...remoteData.services]
            : [...DEFAULT_SERVICES];
        const nextDocStatuses =
          Array.isArray(remoteData.docStatuses) && remoteData.docStatuses.length
            ? [...remoteData.docStatuses]
            : [...DEFAULT_DOC_STATUSES];
        const nextLockedPeriods =
          remoteData.lockedPeriods && typeof remoteData.lockedPeriods === 'object'
            ? { ...remoteData.lockedPeriods }
            : {};
        const nextGoogleClientId = remoteData.googleClientId || '';

        const curSnapshot = JSON.stringify({
          records: cur.records,
          trashedRecords: cur.trashedRecords,
          services: cur.services,
          docStatuses: cur.docStatuses,
          lockedPeriods: cur.lockedPeriods,
          googleClientId: cur.googleClientId,
        });
        const nextSnapshot = JSON.stringify({
          records: nextRecords,
          trashedRecords: nextTrashedRecords,
          services: nextServices,
          docStatuses: nextDocStatuses,
          lockedPeriods: nextLockedPeriods,
          googleClientId: nextGoogleClientId,
        });

        if (curSnapshot !== nextSnapshot) {
          setRecords(nextRecords);
          setTrashedRecords(nextTrashedRecords);
          setServices(nextServices);
          setDocStatuses(nextDocStatuses);
          setLockedPeriods(nextLockedPeriods);
          setGoogleClientId(nextGoogleClientId);
          setAutoSaveStatus('saved');
        }

        const nextProfile = createDefaultProfile({
          displayName: remoteData.displayName || targetUsername,
          employeeCode: remoteData.employeeCode || '',
          jobTitle: remoteData.jobTitle || '',
          workplace: remoteData.workplace || '',
          unitHeader: remoteData.unitHeader || DEFAULT_UNIT_HEADER,
          approverTitle: remoteData.approverTitle || 'Xác nhận của Quản lý / Kế toán',
          approverJobTitle: remoteData.approverJobTitle || '',
          approverName: remoteData.approverName || '',
        });

        if (currentlyViewingMember) {
          setViewedMemberDisplayName(remoteData.displayName || targetUsername);
          setViewedMemberProfile(nextProfile);
        } else {
          setActiveProfileName(remoteData.displayName || targetUsername);
          setActiveUserProfile(nextProfile);
        }
      },
      () => {
        setAutoSaveStatus('local-only');
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [targetUsername, handleLogout, showToast]);

  // Available payroll periods
  const availablePeriods = useMemo(() => {
    const periodsSet = new Set<string>([getTodayISODate().slice(0, 7)]);
    records.forEach((r) => {
      const cm = getYearMonth(r.contractDate);
      const im = getYearMonth(r.invoiceDate);
      const pm = getYearMonth(r.paymentDate);
      if (cm) periodsSet.add(cm);
      if (im) periodsSet.add(im);
      if (pm) periodsSet.add(pm);
    });
    Object.keys(lockedPeriods || {}).forEach((ym) => {
      if (ym && lockedPeriods[ym]) periodsSet.add(ym);
    });
    return Array.from(periodsSet).sort().reverse();
  }, [records, lockedPeriods]);

  // Filtered records & totals
  const filteredRecords = useMemo(() => {
    const kw = filterKeyword.trim().toLowerCase();
    return records
      .filter((rec) => {
        const m = computeRecordMetrics(rec, selectedPeriod);
        const recServices = parseRecordServices(rec);

        if (selectedPeriod !== 'ALL') {
          const matchContract = m.contractMonth === selectedPeriod;
          const matchInvoice = m.hasInvoiceDate && m.invoiceMonth === selectedPeriod;
          const matchPaid = m.isPaid && m.paymentMonth === selectedPeriod;
          if (!matchContract && !matchInvoice && !matchPaid) return false;
        }

        if (filterService !== 'ALL' && !recServices.includes(filterService)) return false;
        if (filterDocStatus !== 'ALL' && (rec.docStatus || 'Đủ hồ sơ') !== filterDocStatus)
          return false;

        if (filterInvoiceStatus === 'UNBILLED' && m.hasInvoiceDate) return false;
        if (filterInvoiceStatus === 'BILLED' && !m.hasInvoiceDate) return false;

        if (filterPaymentStatus === 'UNPAID' && m.isPaid) return false;
        if (filterPaymentStatus === 'PAID' && !m.isPaid) return false;

        if (filterRenewalStatus !== 'ALL') {
          const rInfo = computeRenewalInfo(rec);
          if (filterRenewalStatus === 'EXPIRED' && rInfo.status !== 'EXPIRED') return false;
          if (filterRenewalStatus === 'EXPIRING_60' && rInfo.status !== 'EXPIRING_60') return false;
          if (filterRenewalStatus === 'ACTIVE' && rInfo.status !== 'ACTIVE') return false;
        }

        if (kw) {
          const haystack = [
            rec.paymentCode,
            rec.subscriberCode,
            rec.taxId,
            rec.customerName,
            recServices.join(' '),
            rec.packageName,
            rec.invoiceNo,
            rec.note,
          ]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(kw)) return false;
        }

        return true;
      })
      .sort(compareRecordsByContractDateAsc);
  }, [
    records,
    selectedPeriod,
    filterKeyword,
    filterService,
    filterDocStatus,
    filterInvoiceStatus,
    filterPaymentStatus,
    filterRenewalStatus,
  ]);

  const totals: KpiTotals = useMemo(() => {
    const t: KpiTotals = {
      count: filteredRecords.length,
      totalFeePreTax: 0,
      totalFeeAfterTax: 0,
      totalEquipFeePreTax: 0,
      totalEquipQty: 0,
      unbilledAmount: 0,
      unpaidAmount: 0,
      paidAmount: 0,
      unitSalaryTotal: 0,
      commissionTotal: 0,
      netSalaryTotal: 0,
    };

    filteredRecords.forEach((rec) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      t.totalFeePreTax += m.feePreTax;
      t.totalFeeAfterTax += m.serviceAfterTax;
      t.totalEquipFeePreTax += m.equipFeePreTax;
      t.totalEquipQty += m.equipQty;

      if (!m.hasInvoiceDate) t.unbilledAmount += m.feeAfterTax;
      if (!m.isPaid) t.unpaidAmount += m.feeAfterTax;
      else t.paidAmount += m.feeAfterTax;

      t.unitSalaryTotal += m.unitSalaryAmount;
      t.commissionTotal += m.commissionAmount;
      t.netSalaryTotal += m.netIncomeAmount;
    });

    return t;
  }, [filteredRecords, selectedPeriod]);

  const renewalNeedActionCount = useMemo(
    () =>
      records.filter((r) => {
        const info = computeRenewalInfo(r);
        return info.status === 'EXPIRED' || info.status === 'EXPIRING_60';
      }).length,
    [records]
  );

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filterKeyword.trim()) count++;
    if (filterService !== 'ALL') count++;
    if (filterDocStatus !== 'ALL') count++;
    if (filterInvoiceStatus !== 'ALL') count++;
    if (filterPaymentStatus !== 'ALL') count++;
    if (filterRenewalStatus !== 'ALL') count++;
    if (selectedPeriod !== 'ALL') count++;
    return count;
  }, [
    filterKeyword,
    filterService,
    filterDocStatus,
    filterInvoiceStatus,
    filterPaymentStatus,
    filterRenewalStatus,
    selectedPeriod,
  ]);

  // Actions: Records CRUD
  const handleSaveRecord = async (payload: ContractRecord, isEdit: boolean) => {
    const nextRecords = (
      isEdit
        ? records.map((r) => (r.id === payload.id ? payload : r))
        : [...records, payload]
    ).sort(compareRecordsByContractDateAsc);

    setRecords(nextRecords);
    setRecordModalOpen(false);
    setEditingRecord(null);
    showToast(
      isEdit ? 'Đã cập nhật hợp đồng & tự động lưu.' : 'Đã thêm hợp đồng mới & tự động lưu.',
      'success'
    );
    await persistWorkspaceData({ records: nextRecords });
  };

  const handleInlineFieldUpdate = async (
    recordId: string,
    field: keyof ContractRecord,
    rawValue: string
  ) => {
    const rec = records.find((r) => r.id === recordId);
    if (!rec) return;

    if (isRecordLocked(rec, lockedPeriods)) {
      showToast('Kỳ lương của hợp đồng này đã Chốt sổ. Không thể chỉnh sửa trực tiếp.', 'warning');
      return;
    }

    const updated = { ...rec };
    if (field === 'invoiceDate' || field === 'paymentDate') {
      const trimmed = rawValue.trim();
      let nextIso = '';
      if (trimmed !== '') {
        const parsed = parseVNDateInputToISO(trimmed);
        if (!parsed) {
          showToast('Ngày không hợp lệ. Vui lòng nhập dd/mm/yyyy hoặc ddmmyyyy.', 'error');
          return;
        }
        nextIso = parsed;
      }

      if (field === 'invoiceDate' && isPeriodLocked(getYearMonth(nextIso), lockedPeriods)) {
        showToast(
          `Ngày xuất hóa đơn thuộc kỳ lương tháng ${formatPeriodLabel(getYearMonth(nextIso))} đã Chốt sổ.`,
          'error'
        );
        return;
      }

      if (field === 'paymentDate' && isPeriodLocked(getYearMonth(nextIso), lockedPeriods)) {
        showToast(
          `Kỳ lương tháng ${formatPeriodLabel(getYearMonth(nextIso))} đã Chốt sổ.`,
          'error'
        );
        return;
      }

      updated[field] = nextIso;
      if (field === 'invoiceDate' && !nextIso) {
        updated.invoiceNo = '';
      }
    } else if (
      field === 'unitSalaryPct' ||
      field === 'commissionPct' ||
      field === 'feePreTax' ||
      field === 'equipmentFee' ||
      field === 'equipmentQty'
    ) {
      const numVal = Number(rawValue);
      if (field === 'feePreTax' && (!Number.isFinite(numVal) || numVal <= 0)) {
        showToast('Phí DV trước thuế phải lớn hơn 0.', 'error');
        return;
      }
      updated[field] = Math.max(0, Number.isFinite(numVal) ? numVal : 0);
    } else if (field === 'docStatus' || field === 'invoiceNo') {
      updated[field] = rawValue.trim();
    }

    const nextRecords = records
      .map((r) => (r.id === recordId ? updated : r))
      .sort(compareRecordsByContractDateAsc);
    setRecords(nextRecords);
    await persistWorkspaceData({ records: nextRecords });
  };

  const handleOpenEditModal = (rec: ContractRecord) => {
    if (isRecordLocked(rec, lockedPeriods)) {
      showToast(
        'Hợp đồng này thuộc kỳ lương đã Chốt sổ. Hãy mở khóa kỳ lương nếu cần chỉnh sửa.',
        'warning'
      );
      return;
    }
    setEditingRecord(rec);
    setRecordModalOpen(true);
  };

  const handleSttTouchEnd = (e: React.TouchEvent, rec: ContractRecord) => {
    const now = Date.now();
    const prev = lastSttTapRef.current;
    if (prev && prev.id === rec.id && now - prev.time < 350) {
      lastSttTapRef.current = null;
      e.preventDefault();
      handleOpenEditModal(rec);
    } else {
      lastSttTapRef.current = { id: rec.id, time: now };
    }
  };

  const handleToggleQuickPayment = async (recordId: string) => {
    const rec = records.find((r) => r.id === recordId);
    if (!rec) return;

    if (isRecordLocked(rec, lockedPeriods)) {
      showToast(
        'Kỳ lương của hợp đồng này đã Chốt sổ. Không thể đổi trạng thái thanh toán.',
        'warning'
      );
      return;
    }

    const currentlyPaid = Boolean(rec.paymentDate && rec.paymentDate.trim());
    const hasInvoiceDate = Boolean(rec.invoiceDate && rec.invoiceDate.trim());
    if (!currentlyPaid && !hasInvoiceDate) {
      showToast('Chưa có ngày hóa đơn — không thể xác nhận thanh toán.', 'warning');
      return;
    }

    let nextPayDate = '';
    if (!currentlyPaid) {
      const todayISO = getTodayISODate();
      const todayPeriod = getYearMonth(todayISO);
      if (isPeriodLocked(todayPeriod, lockedPeriods)) {
        showToast(
          `Kỳ lương tháng ${formatPeriodLabel(todayPeriod)} đã Chốt sổ, không thể ghi nhận thanh toán mới.`,
          'error'
        );
        return;
      }
      nextPayDate = todayISO;
      showToast(`Đã chuyển sang Đã TT • Ngày thanh toán: ${formatDateVN(todayISO)}`, 'success');
    } else {
      showToast('Đã chuyển trạng thái về Chưa TT và xóa ngày thanh toán.', 'info');
    }

    const nextRecords = records
      .map((r) => (r.id === recordId ? { ...r, paymentDate: nextPayDate } : r))
      .sort(compareRecordsByContractDateAsc);
    setRecords(nextRecords);
    await persistWorkspaceData({ records: nextRecords });
  };

  const handlePruneExpiredTrash = useCallback(async () => {
    const validTrash = pruneExpiredTrashItems(latestWorkspaceRef.current.trashedRecords);
    if (validTrash.length !== latestWorkspaceRef.current.trashedRecords.length) {
      setTrashedRecords(validTrash);
      await persistWorkspaceData({ trashedRecords: validTrash });
    }
  }, [persistWorkspaceData]);

  // Periodically auto-purge expired (>24h) trash items while workspace is open
  useEffect(() => {
    if (!activeUsername) return;
    const timer = setInterval(() => {
      void handlePruneExpiredTrash();
    }, 60000);
    return () => clearInterval(timer);
  }, [activeUsername, handlePruneExpiredTrash]);

  const handleDeleteRecord = (rec: ContractRecord) => {
    if (isRecordLocked(rec, lockedPeriods)) {
      showToast('Hợp đồng thuộc kỳ lương đã Chốt sổ, không thể xóa.', 'warning');
      return;
    }
    requestConfirm(
      'Chuyển hợp đồng vào Thùng rác',
      `Hợp đồng của khách hàng "${rec.customerName}" (Mã TB: ${rec.subscriberCode}) sẽ được chuyển vào Thùng rác và lưu giữ 24 giờ để bạn có thể khôi phục.`,
      async () => {
        const nextRecords = records.filter((r) => r.id !== rec.id);
        const nowIso = new Date().toISOString();
        const validExistingTrash = pruneExpiredTrashItems(trashedRecords).filter(
          (t) => t.record.id !== rec.id
        );
        const nextTrash: TrashedContractRecord[] = [
          { record: rec, deletedAt: nowIso },
          ...validExistingTrash,
        ];
        setRecords(nextRecords);
        setTrashedRecords(nextTrash);
        await persistWorkspaceData({ records: nextRecords, trashedRecords: nextTrash });
        showToast('Đã chuyển vào Thùng rác (lưu giữ 24 giờ để khôi phục).', 'info');
      }
    );
  };

  const handleRestoreTrashRecord = async (recordId: string) => {
    const nowMs = Date.now();
    const validTrash = pruneExpiredTrashItems(trashedRecords, nowMs);
    const targetItem = validTrash.find((t) => t.record.id === recordId);

    if (!targetItem) {
      setTrashedRecords(validTrash);
      await persistWorkspaceData({ trashedRecords: validTrash });
      showToast('Hợp đồng đã quá hạn 24 giờ hoặc không còn trong Thùng rác.', 'warning');
      return;
    }

    if (isRecordLocked(targetItem.record, lockedPeriods)) {
      showToast(
        'Hợp đồng này thuộc kỳ lương đã Chốt sổ. Vui lòng mở khóa kỳ lương trước khi khôi phục.',
        'warning'
      );
      return;
    }

    const exists = records.some((r) => r.id === targetItem.record.id);
    const nextRecords = (exists ? records : [...records, targetItem.record]).sort(
      compareRecordsByContractDateAsc
    );
    const nextTrash = validTrash.filter((t) => t.record.id !== recordId);

    setRecords(nextRecords);
    setTrashedRecords(nextTrash);
    await persistWorkspaceData({ records: nextRecords, trashedRecords: nextTrash });
    showToast(`Đã khôi phục hợp đồng "${targetItem.record.customerName}".`, 'success');
  };

  const handleRestoreAllTrash = async () => {
    const nowMs = Date.now();
    const validTrash = pruneExpiredTrashItems(trashedRecords, nowMs);
    if (validTrash.length === 0) {
      setTrashedRecords([]);
      await persistWorkspaceData({ trashedRecords: [] });
      showToast('Không có hợp đồng hợp lệ để khôi phục.', 'info');
      return;
    }

    const lockedRemaining: TrashedContractRecord[] = [];
    const toRestore: ContractRecord[] = [];
    const existingIds = new Set(records.map((r) => r.id));

    validTrash.forEach((item) => {
      if (isRecordLocked(item.record, lockedPeriods)) {
        lockedRemaining.push(item);
      } else if (!existingIds.has(item.record.id)) {
        existingIds.add(item.record.id);
        toRestore.push(item.record);
      }
    });

    const nextRecords = [...records, ...toRestore].sort(compareRecordsByContractDateAsc);
    setRecords(nextRecords);
    setTrashedRecords(lockedRemaining);
    await persistWorkspaceData({ records: nextRecords, trashedRecords: lockedRemaining });

    if (lockedRemaining.length > 0) {
      showToast(
        `Đã khôi phục ${toRestore.length} hợp đồng. Còn ${lockedRemaining.length} hợp đồng thuộc kỳ đã Chốt sổ chưa thể khôi phục.`,
        'warning'
      );
    } else {
      showToast(`Đã khôi phục toàn bộ ${toRestore.length} hợp đồng từ Thùng rác!`, 'success');
    }
  };

  const handlePermanentDeleteTrash = (recordId: string) => {
    const targetItem = trashedRecords.find((t) => t.record.id === recordId);
    if (!targetItem) return;
    requestConfirm(
      'Xóa vĩnh viễn hợp đồng',
      `Hợp đồng của khách hàng "${targetItem.record.customerName}" sẽ bị xóa vĩnh viễn và không thể khôi phục lại. Bạn chắc chắn chứ?`,
      async () => {
        const nextTrash = pruneExpiredTrashItems(trashedRecords).filter(
          (t) => t.record.id !== recordId
        );
        setTrashedRecords(nextTrash);
        await persistWorkspaceData({ trashedRecords: nextTrash });
        showToast('Đã xóa vĩnh viễn hợp đồng khỏi Thùng rác.', 'info');
      }
    );
  };

  const handleEmptyTrash = () => {
    const validTrash = pruneExpiredTrashItems(trashedRecords);
    if (validTrash.length === 0) return;
    requestConfirm(
      'Dọn sạch Thùng rác',
      `Xóa vĩnh viễn toàn bộ ${validTrash.length} hợp đồng trong Thùng rác? Sau khi xóa sẽ không thể khôi phục.`,
      async () => {
        setTrashedRecords([]);
        await persistWorkspaceData({ trashedRecords: [] });
        showToast('Đã dọn sạch toàn bộ Thùng rác.', 'info');
      }
    );
  };

  // Custom Options (services / docStatuses)
  const handleQuickAddService = async (serviceName: string): Promise<string> => {
    const existing = services.find((s) => s.toLowerCase() === serviceName.toLowerCase());
    if (existing) return existing;
    const nextServices = [...services, serviceName];
    setServices(nextServices);
    await persistWorkspaceData({ services: nextServices });
    return serviceName;
  };

  const handleAddCustomOption = async (val: string) => {
    if (customOptionModalType === 'service') {
      const exists = services.some((s) => s.toLowerCase() === val.toLowerCase());
      if (!exists) {
        const nextServices = [...services, val];
        setServices(nextServices);
        await persistWorkspaceData({ services: nextServices });
      }
      showToast(`Đã thêm dịch vụ "${val}" vào danh sách.`, 'success');
    } else if (customOptionModalType === 'docStatus') {
      const exists = docStatuses.some((st) => st.toLowerCase() === val.toLowerCase());
      if (!exists) {
        const nextDocs = [...docStatuses, val];
        setDocStatuses(nextDocs);
        await persistWorkspaceData({ docStatuses: nextDocs });
      }
      showToast(`Đã thêm trạng thái "${val}" vào danh sách.`, 'success');
    }
  };

  const handleRenameCustomOption = async (index: number, rawNewVal: string): Promise<boolean> => {
    const newVal = rawNewVal.trim();
    if (!newVal) {
      showToast('Tên danh mục không được để trống.', 'error');
      return false;
    }

    if (customOptionModalType === 'service') {
      const oldVal = services[index];
      if (!oldVal) return false;
      if (newVal !== oldVal && services.some((s) => s.toLowerCase() === newVal.toLowerCase())) {
        showToast(`"${newVal}" đã tồn tại trong danh sách.`, 'warning');
        return false;
      }
      const nextServices = services.slice();
      nextServices[index] = newVal;
      const nextRecords = records.map((r) => {
        const svcs = parseRecordServices(r);
        if (svcs.includes(oldVal)) {
          const updated = svcs.map((s) => (s === oldVal ? newVal : s));
          return { ...r, services: updated, service: updated.join(', ') };
        }
        return r;
      });
      setServices(nextServices);
      setRecords(nextRecords);
      await persistWorkspaceData({ services: nextServices, records: nextRecords });
      showToast(`Đã đổi "${oldVal}" thành "${newVal}".`, 'success');
      return true;
    }

    if (customOptionModalType === 'docStatus') {
      const oldVal = docStatuses[index];
      if (!oldVal) return false;
      if (newVal !== oldVal && docStatuses.some((s) => s.toLowerCase() === newVal.toLowerCase())) {
        showToast(`"${newVal}" đã tồn tại trong danh sách.`, 'warning');
        return false;
      }
      const nextDocs = docStatuses.slice();
      nextDocs[index] = newVal;
      const nextRecords = records.map((r) =>
        r.docStatus === oldVal ? { ...r, docStatus: newVal } : r
      );
      setDocStatuses(nextDocs);
      setRecords(nextRecords);
      await persistWorkspaceData({ docStatuses: nextDocs, records: nextRecords });
      showToast(`Đã đổi "${oldVal}" thành "${newVal}".`, 'success');
      return true;
    }

    return false;
  };

  const handleDeleteCustomOption = async (index: number) => {
    if (customOptionModalType === 'service') {
      if (services.length <= 1) {
        showToast('Cần giữ lại ít nhất 1 mục trong danh mục.', 'warning');
        return;
      }
      const removed = services[index];
      const nextServices = services.filter((_, idx) => idx !== index);
      setServices(nextServices);
      await persistWorkspaceData({ services: nextServices });
      showToast(`Đã xóa mục "${removed}" khỏi danh sách.`, 'info');
    } else if (customOptionModalType === 'docStatus') {
      if (docStatuses.length <= 1) {
        showToast('Cần giữ lại ít nhất 1 mục trong danh mục.', 'warning');
        return;
      }
      const removed = docStatuses[index];
      const nextDocs = docStatuses.filter((_, idx) => idx !== index);
      setDocStatuses(nextDocs);
      await persistWorkspaceData({ docStatuses: nextDocs });
      showToast(`Đã xóa mục "${removed}" khỏi danh sách.`, 'info');
    }
  };

  // KPI toggles
  const toggleSingleKpiMetric = (metricId: KpiMetricId) => {
    if (kpiVisibleIds.includes(metricId)) {
      if (kpiVisibleIds.length <= 1) {
        showToast('Cần hiển thị ít nhất 1 chỉ số tổng quan.', 'warning');
        return;
      }
      const next = kpiVisibleIds.filter((id) => id !== metricId);
      setKpiVisibleIds(next);
      safeStorage.setItem(KPI_VISIBLE_STORAGE_KEY, JSON.stringify(next));
    } else {
      const next = [...kpiVisibleIds, metricId];
      setKpiVisibleIds(next);
      safeStorage.setItem(KPI_VISIBLE_STORAGE_KEY, JSON.stringify(next));
    }
  };

  const resetKpiPreferences = () => {
    const def = KPI_METRICS_CONFIG.filter((m) => m.defaultVisible).map((m) => m.id);
    setKpiVisibleIds(def);
    safeStorage.setItem(KPI_VISIBLE_STORAGE_KEY, JSON.stringify(def));
    showToast('Đã khôi phục 4 thẻ tổng quan mặc định.', 'info');
  };

  const resetAllFilters = () => {
    setFilterKeyword('');
    setFilterService('ALL');
    setFilterDocStatus('ALL');
    setFilterInvoiceStatus('ALL');
    setFilterPaymentStatus('ALL');
    setFilterRenewalStatus('ALL');
    setSelectedPeriod('ALL');
    showToast('Đã đặt lại toàn bộ bộ lọc về mặc định.', 'info');
  };

  // Payslip Lock / Inline Unit Header / Profile Save
  const handleToggleLockPeriod = async (ym: string) => {
    const currentlyLocked = isPeriodLocked(ym, lockedPeriods);
    const nextLocked = { ...lockedPeriods, [ym]: !currentlyLocked };
    setLockedPeriods(nextLocked);
    await persistWorkspaceData({ lockedPeriods: nextLocked });
    showToast(
      !currentlyLocked
        ? `Đã Chốt sổ kỳ tháng ${formatPeriodLabel(ym)}!`
        : `Đã mở khóa kỳ tháng ${formatPeriodLabel(ym)}.`,
      !currentlyLocked ? 'success' : 'info'
    );
  };

  const handleSaveInlineUnitHeader = async (unitHeader: string) => {
    const clean = normalizeUnitHeader(unitHeader);
    if (isViewingMember) {
      setViewedMemberProfile((prev) => ({ ...prev, unitHeader: clean }));
    } else {
      setActiveUserProfile((prev) => ({ ...prev, unitHeader: clean }));
    }
    await saveFullUserData(targetUsername, { unitHeader: clean });
    showToast('Đã cập nhật tên đơn vị trên phiếu lương!', 'success');
  };

  const handleSaveProfile = async (updated: UserProfile) => {
    const cleanProfile = createDefaultProfile(updated);
    const displayName = updated.displayName || targetUsername;

    if (isViewingMember) {
      setViewedMemberDisplayName(displayName);
      setViewedMemberProfile(cleanProfile);
    } else {
      setActiveProfileName(displayName);
      setActiveUserProfile(cleanProfile);
      safeStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ username: activeUsername, displayName })
      );
    }

    await saveFullUserData(targetUsername, {
      displayName,
      employeeCode: cleanProfile.employeeCode,
      jobTitle: cleanProfile.jobTitle,
      workplace: cleanProfile.workplace,
      unitHeader: cleanProfile.unitHeader,
      approverTitle: cleanProfile.approverTitle,
      approverJobTitle: cleanProfile.approverJobTitle,
      approverName: cleanProfile.approverName,
    });

    setProfileModalState({ open: false, focus: 'personal' });
    showToast('Đã lưu thông tin cá nhân, đơn vị & người ký duyệt!', 'success');
  };

  // Admin inspect / exit member view
  const handleInspectMember = async (member: UserAccountData) => {
    setViewedMemberUsername(member.username);
    setViewedMemberDisplayName(member.displayName || member.username);
    setViewedMemberProfile(
      createDefaultProfile({
        employeeCode: member.employeeCode || '',
        jobTitle: member.jobTitle || '',
        workplace: member.workplace || '',
        unitHeader: member.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: member.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: member.approverJobTitle || '',
        approverName: member.approverName || '',
      })
    );

    const sortedRecs = (Array.isArray(member.records) ? member.records : [])
      .slice()
      .sort(compareRecordsByContractDateAsc);
    setRecords(sortedRecs);
    setTrashedRecords(pruneExpiredTrashItems(member.trashedRecords));
    setServices(
      Array.isArray(member.services) && member.services.length
        ? [...member.services]
        : [...DEFAULT_SERVICES]
    );
    setDocStatuses(
      Array.isArray(member.docStatuses) && member.docStatuses.length
        ? [...member.docStatuses]
        : [...DEFAULT_DOC_STATUSES]
    );
    setLockedPeriods(
      member.lockedPeriods && typeof member.lockedPeriods === 'object'
        ? { ...member.lockedPeriods }
        : {}
    );
    setSelectedPeriod('ALL');
    showToast(
      `Đang xem bảng số liệu của ${member.displayName || member.username} (@${member.username}).`,
      'info'
    );
  };

  const handleExitMemberView = async () => {
    setViewedMemberUsername('');
    setViewedMemberDisplayName('');
    setViewedMemberProfile(createDefaultProfile());
    const adminData = await fetchUserByUsername('admin');
    if (adminData) {
      setRecords(
        (Array.isArray(adminData.records) ? adminData.records : [])
          .slice()
          .sort(compareRecordsByContractDateAsc)
      );
      setTrashedRecords(pruneExpiredTrashItems(adminData.trashedRecords));
      setServices(
        Array.isArray(adminData.services) && adminData.services.length
          ? [...adminData.services]
          : [...DEFAULT_SERVICES]
      );
      setDocStatuses(
        Array.isArray(adminData.docStatuses) && adminData.docStatuses.length
          ? [...adminData.docStatuses]
          : [...DEFAULT_DOC_STATUSES]
      );
      setLockedPeriods(
        adminData.lockedPeriods && typeof adminData.lockedPeriods === 'object'
          ? { ...adminData.lockedPeriods }
          : {}
      );
    } else {
      setRecords([]);
      setTrashedRecords([]);
      setServices([...DEFAULT_SERVICES]);
      setDocStatuses([...DEFAULT_DOC_STATUSES]);
      setLockedPeriods({});
    }
    setSelectedPeriod('ALL');
    showToast('Đã quay về bảng số liệu của Admin.', 'info');
  };

  // Excel Template, Import & Export
  const downloadExcelTemplate = () => {
    setExcelImportMenuOpen(false);
    const sample = [
      {
        NgayTaoHD: formatDateVN(getTodayISODate()),
        TrangThaiHoSo: 'Đủ hồ sơ',
        MaThanhToan: 'STG-LD/00290001',
        MaThueBao: 'ca009vnpt',
        LoaiDichVu: 'VNPT-CA (Chữ ký số)',
        MST_CCCD: '1801122334',
        TenKhachHang: 'Công ty TNHH Mẫu VNPT',
        ChuKyThang: 12,
        GoiCuoc: 'CA-1 năm',
        PhiDV_TruocThue: 1200000,
        PhiThietBi: 0,
        SoLuongThietBi: 0,
        NgayXuatHD: '',
        SoHoaDon: '',
        NgayThanhToan: '',
        PhanTramLuongDG: 10,
        PhanTramHoaHong: 15,
        GhiChu: 'Dữ liệu mẫu import',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sample);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'MauNhapVNPT');
    XLSX.writeFile(wb, 'Mau_Nhap_Cong_Viec_VNPT.xlsx');
    showToast('Đã tải file mẫu Excel chuẩn!', 'success');
  };

  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const buffer = ev.target?.result;
        if (!buffer) return;
        const data = new Uint8Array(buffer as ArrayBuffer);
        const wb = XLSX.read(data, { type: 'array' });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
        let importedCount = 0;
        const additions: ContractRecord[] = [];

        jsonRows.forEach((row, idx) => {
          const customerName = String(
            row['TenKhachHang'] || row['Tên khách hàng'] || ''
          ).trim();
          const feePreTax = Number(row['PhiDV_TruocThue'] || row['Phí DV trước thuế'] || 0);
          if (!customerName || feePreTax <= 0) return;

          const rawContractDate = String(row['NgayTaoHD'] || row['Ngày tạo HĐ'] || '').trim();
          const contractDate = parseVNDateInputToISO(rawContractDate) || getTodayISODate();
          const rawInvDate = String(row['NgayXuatHD'] || row['Ngày xuất HĐ'] || '').trim();
          const invoiceDate = parseVNDateInputToISO(rawInvDate) || '';
          const rawPayDate = String(row['NgayThanhToan'] || row['Ngày thanh toán'] || '').trim();
          const paymentDate = parseVNDateInputToISO(rawPayDate) || '';
          const svcRaw = String(
            row['LoaiDichVu'] || row['Loại dịch vụ'] || 'VNPT-CA (Chữ ký số)'
          ).trim();
          const svcs = svcRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);

          additions.push({
            id: `rec_imp_${Date.now()}_${idx}`,
            contractDate,
            docStatus: String(
              row['TrangThaiHoSo'] || row['Trạng thái hồ sơ'] || 'Đủ hồ sơ'
            ).trim(),
            paymentCode: String(row['MaThanhToan'] || row['Mã thanh toán'] || '').trim(),
            subscriberCode: String(row['MaThueBao'] || row['Mã thuê bao'] || '').trim(),
            services: svcs,
            service: svcs.join(', '),
            taxId: String(row['MST_CCCD'] || row['MST / CCCD'] || '').trim(),
            customerName,
            cycleMonths: Math.max(
              0,
              Number(row['ChuKyThang'] || row['Chu kỳ'] || 12) || 0
            ),
            packageName: String(row['GoiCuoc'] || row['Gói cước'] || '').trim(),
            feePreTax,
            equipmentFee: Math.max(
              0,
              Number(row['PhiThietBi'] || row['Phí thiết bị'] || 0) || 0
            ),
            equipmentQty: Math.max(
              0,
              Number(row['SoLuongThietBi'] || row['SL thiết bị'] || 0) || 0
            ),
            invoiceDate,
            invoiceNo: invoiceDate
              ? String(row['SoHoaDon'] || row['Số hóa đơn'] || '').trim()
              : '',
            paymentDate,
            unitSalaryPct: Math.max(
              0,
              Number(row['PhanTramLuongDG'] || row['% Lương ĐG'] || 10) || 0
            ),
            commissionPct: Math.max(
              0,
              Number(row['PhanTramHoaHong'] || row['% Hoa hồng'] || 0) || 0
            ),
            note: String(row['GhiChu'] || row['Ghi chú'] || '').trim(),
          });
          importedCount++;
        });

        e.target.value = '';
        if (importedCount > 0) {
          const nextRecords = [...records, ...additions].sort(compareRecordsByContractDateAsc);
          setRecords(nextRecords);
          await persistWorkspaceData({ records: nextRecords });
          showToast(`Đã nhập thành công ${importedCount} hợp đồng từ Excel!`, 'success');
        } else {
          showToast(
            'Không có dòng hợp lệ nào trong file Excel (Cần Tên KH và Phí DV > 0).',
            'warning'
          );
        }
      } catch (err) {
        console.error('Excel import error:', err);
        showToast('Lỗi đọc file Excel. Vui lòng kiểm tra lại định dạng.', 'error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleExportToExcel = () => {
    const rows = filteredRecords.map((rec, i) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      return {
        STT: i + 1,
        'Ngày tạo HĐ': formatDateVN(rec.contractDate),
        'Trạng thái hồ sơ': rec.docStatus || '',
        'Mã thanh toán': rec.paymentCode,
        'Mã thuê bao': rec.subscriberCode,
        'Loại dịch vụ': parseRecordServices(rec).join(', '),
        'MST / CCCD': rec.taxId || '',
        'Tên khách hàng': rec.customerName,
        'Gói cước': rec.packageName || '',
        'Phí DV trước thuế': m.feePreTax,
        'Phí thiết bị': m.equipFeePreTax,
        'SL thiết bị': m.equipQty,
        'Ngày xuất HĐ': rec.invoiceDate ? formatDateVN(rec.invoiceDate) : '',
        'Số hóa đơn': rec.invoiceNo || '',
        'Ngày thanh toán': rec.paymentDate ? formatDateVN(rec.paymentDate) : '',
        '% Lương ĐG': m.unitSalaryPct,
        'Lương đơn giá': m.unitSalaryAmount,
        '% Hoa hồng': m.commissionPct,
        'Hoa hồng': m.commissionAmount,
        'Ghi chú': rec.note || '',
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'CongViecVNPT');
    XLSX.writeFile(
      wb,
      `VNPT_CongViec_${selectedPeriod === 'ALL' ? 'TatCa' : selectedPeriod}.xlsx`
    );
    showToast('Đã xuất danh sách hợp đồng ra file Excel!', 'success');
  };

  const handleSaveGoogleClientId = async (clientId: string) => {
    setGoogleClientId(clientId);
    await persistWorkspaceData({ googleClientId: clientId });
    showToast('Đã lưu cấu hình Google Client ID.', 'success');
  };

  const handleDownloadBackupJson = () => {
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      username: targetUsername,
      profile: targetProfile,
      records,
      trashedRecords: pruneExpiredTrashItems(trashedRecords),
      services,
      docStatuses,
      lockedPeriods,
    };
    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VNPT_Backup_${targetUsername}_${getTodayISODate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tạo file sao lưu dữ liệu thành công!', 'success');
  };

  // KPI formatting helpers
  const kpiValueFormatters: Record<KpiMetricId, () => string> = {
    totalFeePreTax: () => formatVND(totals.totalFeePreTax),
    totalFeeAfterTax: () => formatVND(totals.totalFeeAfterTax),
    unbilledAmount: () => formatVND(totals.unbilledAmount),
    unpaidAmount: () => formatVND(totals.unpaidAmount),
    paidAmount: () => formatVND(totals.paidAmount),
    totalEquipFeePreTax: () => formatVND(totals.totalEquipFeePreTax),
    totalEquipQty: () => `${totals.totalEquipQty.toLocaleString('vi-VN')} thiết bị`,
    unitSalaryTotal: () => formatVND(totals.unitSalaryTotal),
    commissionTotal: () => formatVND(totals.commissionTotal),
    netSalaryTotal: () => formatVND(totals.netSalaryTotal),
  };

  const kpiColorClasses: Record<
    string,
    { card: string; title: string; val: string }
  > = {
    blue: {
      card: 'bg-blue-50/70 border-blue-200',
      title: 'text-blue-700',
      val: 'text-slate-900',
    },
    indigo: {
      card: 'bg-indigo-50/70 border-indigo-200',
      title: 'text-indigo-700',
      val: 'text-indigo-700',
    },
    red: {
      card: 'bg-red-50 border-red-200',
      title: 'text-red-700',
      val: 'text-red-700',
    },
    amber: {
      card: 'bg-amber-50/70 border-amber-200',
      title: 'text-amber-800',
      val: 'text-amber-700',
    },
    emerald: {
      card: 'bg-emerald-50/70 border-emerald-200',
      title: 'text-emerald-700',
      val: 'text-emerald-700',
    },
    purple: {
      card: 'bg-purple-50 border-purple-200',
      title: 'text-purple-700',
      val: 'text-purple-700',
    },
    slate: {
      card: 'bg-slate-50 border-slate-200',
      title: 'text-slate-700',
      val: 'text-slate-900',
    },
  };

  const visibleKpiConfigs = KPI_METRICS_CONFIG.filter((c) => kpiVisibleIds.includes(c.id));
  const kpiColsClass =
    visibleKpiConfigs.length <= 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : visibleKpiConfigs.length === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const userMetaText = [activeUserProfile.employeeCode, activeUserProfile.jobTitle]
    .filter(Boolean)
    .join(' • ');

  const isSelectedPeriodLocked =
    selectedPeriod !== 'ALL' && isPeriodLocked(selectedPeriod, lockedPeriods);
  const activeTrashCount = useMemo(
    () => pruneExpiredTrashItems(trashedRecords).length,
    [trashedRecords]
  );

  return (
    <div className="min-h-screen flex flex-col">
      <ToastContainer toasts={toasts} />

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        message={confirmState.message}
        onCancel={() =>
          setConfirmState({ open: false, title: '', message: '', onConfirm: null })
        }
        onConfirm={async () => {
          const cb = confirmState.onConfirm;
          setConfirmState({ open: false, title: '', message: '', onConfirm: null });
          if (cb) await cb();
        }}
      />

      {!activeUsername && <AuthScreen onLoginSuccess={enterWorkspace} />}

      {/* MAIN WORKSPACE HEADER */}
      <header className="bg-white border-b border-slate-200/90 sticky top-0 z-30 shadow-2xs">
        <div className="max-w-[1600px] mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="relative" ref={userMenuWrapperRef}>
              <button
                type="button"
                onClick={() => setUserMenuOpen((v) => !v)}
                title="Nhấn vào logo VNPT để xem & chỉnh sửa thông tin tài khoản"
                className="group relative w-11 h-11 rounded-xl bg-white hover:bg-blue-50 border border-blue-200/90 hover:border-blue-400 flex items-center justify-center shadow-xs shrink-0 p-1.5 transition cursor-pointer"
              >
                <VnptLogo />
                <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-blue-600 text-white border-2 border-white flex items-center justify-center shadow-2xs">
                  <UserCog className="w-2.5 h-2.5" />
                </span>
              </button>

              {userMenuOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 p-2 z-50 space-y-1">
                  <div className="px-3 py-2.5 rounded-xl bg-slate-50 border border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-extrabold text-slate-900 truncate">
                        {activeProfileName || 'Nhân viên KD'}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setUserMenuOpen(false);
                          setProfileModalState({ open: true, focus: 'personal' });
                        }}
                        title="Chỉnh sửa nhanh thông tin cá nhân"
                        className="p-1 rounded-lg bg-white hover:bg-emerald-50 text-emerald-700 border border-slate-200 transition cursor-pointer shrink-0"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    </div>
                    <div className="text-[11px] text-blue-700 font-mono font-semibold truncate mt-0.5">
                      @{activeUsername || 'user'}
                    </div>
                    {userMetaText && (
                      <div className="text-[10px] font-medium text-slate-500 mt-1 truncate">
                        {userMetaText}
                      </div>
                    )}
                  </div>

                  {isAdminUser && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserMenuOpen(false);
                        setAdminMembersModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50/70 hover:bg-indigo-100 transition cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-indigo-600" />
                      <span>Quản lý thành viên (Admin)</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setProfileModalState({ open: true, focus: 'personal' });
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 transition cursor-pointer"
                  >
                    <IdCard className="w-4 h-4 text-emerald-600" />
                    <span>Chỉnh sửa thông tin cá nhân</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false);
                      setChangePwdModalState({ open: true, forced: false });
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4 text-blue-600" />
                    <span>Đổi mật khẩu</span>
                  </button>

                  <div className="border-t border-slate-100 my-1" />

                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-red-600 hover:bg-red-50 transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-red-600" />
                    <span>Đổi user / Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-sm sm:text-base font-extrabold text-slate-900 tracking-tight">
                  Quản Lý Công Việc VNPT
                </h1>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    autoSaveStatus === 'saving'
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : autoSaveStatus === 'local-only'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      autoSaveStatus === 'saving'
                        ? 'bg-amber-500 animate-pulse'
                        : autoSaveStatus === 'local-only'
                        ? 'bg-rose-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span>
                    {autoSaveStatus === 'saving'
                      ? 'Đang lưu...'
                      : autoSaveStatus === 'local-only'
                      ? 'Chỉ lưu trên máy'
                      : 'Đã đồng bộ'}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block">
                Nhấn vào logo VNPT để chỉnh sửa tài khoản • Theo dõi Hợp đồng, Công nợ, Gia hạn & Lương
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setRenewalModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-xs font-bold transition cursor-pointer"
            >
              <BellRing className="w-3.5 h-3.5 text-blue-600" />
              <span>Nhắc gia hạn</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-white text-[10px] font-extrabold ${
                  renewalNeedActionCount > 0 ? 'bg-red-600' : 'bg-emerald-600'
                }`}
              >
                {renewalNeedActionCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setDebtModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-xs font-bold transition cursor-pointer"
            >
              <PieChart className="w-3.5 h-3.5 text-amber-600" />
              <span>Tình hình công nợ</span>
            </button>

            <div className="relative" ref={excelImportWrapperRef}>
              <button
                type="button"
                onClick={() => setExcelImportMenuOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer transition"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                <span>Nhập Excel</span>
                <ChevronDown className="w-3 h-3 text-slate-500" />
              </button>
              <input
                ref={excelImportInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={handleExcelImport}
              />

              {excelImportMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-64 bg-white rounded-2xl shadow-2xl border border-slate-200 p-1.5 z-50 space-y-1">
                  <div className="px-3 py-1.5 border-b border-slate-100">
                    <div className="text-[11px] font-extrabold text-slate-800 uppercase tracking-wider">
                      Nhập dữ liệu từ Excel
                    </div>
                    <div className="text-[10px] text-slate-500">
                      Tải file mẫu chuẩn cột trước khi upload
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={downloadExcelTemplate}
                    className="w-full flex items-start gap-2.5 px-3 py-2 rounded-xl text-left hover:bg-emerald-50 text-slate-800 transition cursor-pointer"
                  >
                    <FileDown className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold text-emerald-800">
                        Tải file mẫu Excel (.xlsx)
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Gồm 18 cột chuẩn dễ nhập liệu
                      </div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setExcelImportMenuOpen(false);
                      excelImportInputRef.current?.click();
                    }}
                    className="w-full flex items-start gap-2.5 px-3 py-2 rounded-xl text-left hover:bg-blue-50 text-slate-800 transition cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-bold text-blue-800">
                        Upload file Excel từ máy
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Chọn file .xlsx, .xls hoặc .csv
                      </div>
                    </div>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleExportToExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold transition cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-blue-600" />
              <span>Xuất Excel</span>
            </button>

            <button
              type="button"
              onClick={() => setDriveModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold transition cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5" />
              <span>Google Drive</span>
            </button>

            <button
              type="button"
              onClick={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title="Chuyển đổi giao diện Sáng / Tối"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-semibold transition cursor-pointer"
            >
              {themeMode === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  <span>Sáng</span>
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Tối</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* ADMIN VIEWING MEMBER BANNER */}
      {isViewingMember && (
        <div className="bg-indigo-900 text-white border-b border-indigo-700">
          <div className="max-w-[1600px] mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-extrabold text-[11px]">
                CHẾ ĐỘ ADMIN
              </span>
              <span>
                Đang xem bảng số liệu của thành viên:{' '}
                <strong className="text-amber-300">
                  {viewedMemberDisplayName} (@{viewedMemberUsername})
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAdminMembersModalOpen(true)}
                className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-semibold transition cursor-pointer"
              >
                Chọn thành viên khác
              </button>
              <button
                type="button"
                onClick={handleExitMemberView}
                className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition cursor-pointer"
              >
                Quay về bảng của Admin
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN DASHBOARD & TABLE CONTENT */}
      <main className="flex-1 flex flex-col max-w-[1600px] w-full mx-auto px-4 py-3 gap-3">
        {/* 1. KPI SUMMARY CARDS */}
        <section className="bg-white rounded-2xl border border-slate-200/80 shadow-2xs shrink-0">
          <div className="px-3.5 py-2 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <LayoutDashboard className="w-3.5 h-3.5 text-blue-600" />
                <span>Tổng quan chỉ số</span>
              </span>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                {selectedPeriod === 'ALL'
                  ? 'Tất cả các kỳ'
                  : `Kỳ tháng ${formatPeriodLabel(selectedPeriod)}`}
              </span>
              {isKpiCollapsed && (
                <span className="text-xs font-semibold text-slate-600">
                  {visibleKpiConfigs.slice(0, 3).map((cfg, idx) => (
                    <React.Fragment key={cfg.id}>
                      {idx > 0 && <span className="text-slate-300 mx-1.5">•</span>}
                      <span className="inline-flex items-center gap-1">
                        <span>{cfg.label}:</span>
                        <strong className="text-slate-900">
                          {kpiValueFormatters[cfg.id]()}
                        </strong>
                      </span>
                    </React.Fragment>
                  ))}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative" ref={kpiCustomizeWrapperRef}>
                <button
                  type="button"
                  onClick={() => setKpiCustomizeOpen((v) => !v)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
                >
                  <Sliders className="w-3 h-3 text-blue-600" />
                  <span>Tùy chỉnh</span>
                  <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px]">
                    {kpiVisibleIds.length}
                  </span>
                </button>

                {kpiCustomizeOpen && (
                  <div className="absolute right-0 mt-1.5 w-72 bg-white rounded-2xl shadow-2xl border border-slate-200 p-3 z-40">
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                      <span className="text-[11px] font-extrabold text-slate-800 uppercase">
                        Chọn thẻ hiển thị
                      </span>
                      <button
                        type="button"
                        onClick={resetKpiPreferences}
                        className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                      >
                        Mặc định
                      </button>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {KPI_METRICS_CONFIG.map((item) => (
                        <label
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs"
                        >
                          <span className="font-medium text-slate-700">{item.label}</span>
                          <input
                            type="checkbox"
                            checked={kpiVisibleIds.includes(item.id)}
                            onChange={() => toggleSingleKpiMetric(item.id)}
                            className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  const next = !isKpiCollapsed;
                  setIsKpiCollapsed(next);
                  safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, String(next));
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold transition cursor-pointer"
              >
                {isKpiCollapsed ? (
                  <ChevronDown className="w-3 h-3" />
                ) : (
                  <ChevronUp className="w-3 h-3" />
                )}
                <span>{isKpiCollapsed ? 'Mở rộng' : 'Thu gọn'}</span>
              </button>
            </div>
          </div>

          {!isKpiCollapsed && (
            <div className={`p-3 grid ${kpiColsClass} gap-2.5`}>
              {visibleKpiConfigs.map((cfg) => {
                const st = kpiColorClasses[cfg.badgeColor] || kpiColorClasses.blue;
                return (
                  <div key={cfg.id} className={`p-3 rounded-xl border ${st.card} transition`}>
                    <div className={`text-[11px] font-bold uppercase tracking-wider ${st.title}`}>
                      {cfg.label}
                    </div>
                    <div className={`text-base sm:text-lg font-extrabold ${st.val} mt-0.5`}>
                      {kpiValueFormatters[cfg.id]()}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 2. COMPACT ACTION BAR & GROUPED FILTER BOX */}
        <section className="bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-2xs flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setRecordModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Thêm Công Việc</span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5 bg-amber-50/90 border border-amber-200/90 rounded-xl px-2 py-1">
              <div className="flex items-center gap-1.5">
                <CalendarRange className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span className="text-xs font-bold text-amber-900 whitespace-nowrap">
                  Kỳ lương:
                </span>
                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="bg-white border border-amber-300 rounded-lg px-2 py-0.5 text-xs font-bold text-slate-800"
                >
                  <option value="ALL">Tất cả các kỳ</option>
                  {availablePeriods.map((ym) => (
                    <option key={ym} value={ym}>
                      Tháng {formatPeriodLabel(ym)}
                      {isPeriodLocked(ym, lockedPeriods) ? ' 🔒' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {selectedPeriod !== 'ALL' && (
                <div className="flex items-center gap-1.5 pl-2 border-l border-amber-300/80">
                  <span className="text-[11px] font-semibold text-amber-900">Lương nhận:</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-xs font-extrabold shadow-2xs">
                    {formatVND(totals.netSalaryTotal)}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setPayslipModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition cursor-pointer"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Phiếu lương / Chốt sổ</span>
              {isSelectedPeriodLocked && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-400 text-slate-950 text-[10px] font-extrabold">
                  Đã chốt
                </span>
              )}
            </button>

            <div className="relative" ref={filterWrapperRef}>
              <button
                type="button"
                onClick={() => setFilterPopoverOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold border border-slate-200 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                <span>Bộ Lọc Tìm Kiếm</span>
                {activeFilterCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px]">
                    {activeFilterCount}
                  </span>
                )}
                <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
              </button>

              {filterPopoverOpen && (
                <div className="absolute left-0 mt-2 w-[320px] sm:w-[440px] bg-white rounded-2xl shadow-2xl border border-slate-200 p-4 z-40 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-extrabold text-slate-800 uppercase tracking-wider">
                      Bộ Lọc Dữ Liệu & Kỳ Lương
                    </span>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="text-[11px] font-semibold text-blue-600 hover:underline cursor-pointer"
                    >
                      Đặt lại mặc định
                    </button>
                  </div>

                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-amber-900 flex items-center gap-1">
                        <CalendarCheck className="w-3.5 h-3.5 text-amber-600" />
                        <span>Kỳ lương (Tháng/Năm):</span>
                      </label>
                      <select
                        value={selectedPeriod}
                        onChange={(e) => setSelectedPeriod(e.target.value)}
                        className="bg-white border border-amber-300 rounded-lg px-2.5 py-1 text-xs font-bold text-slate-800"
                      >
                        <option value="ALL">Tất cả các kỳ</option>
                        {availablePeriods.map((ym) => (
                          <option key={ym} value={ym}>
                            Tháng {formatPeriodLabel(ym)}
                            {isPeriodLocked(ym, lockedPeriods) ? ' 🔒' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-amber-200/60 text-[11px]">
                      <div className="bg-white/90 px-2 py-1 rounded-lg border border-amber-100">
                        <div className="text-slate-500 text-[10px]">Lương đơn giá</div>
                        <div className="font-bold text-indigo-700">
                          {formatVND(totals.unitSalaryTotal)}
                        </div>
                      </div>
                      <div className="bg-white/90 px-2 py-1 rounded-lg border border-amber-100">
                        <div className="text-slate-500 text-[10px]">Hoa hồng</div>
                        <div className="font-bold text-emerald-700">
                          {formatVND(totals.commissionTotal)}
                        </div>
                      </div>
                      <div className="bg-slate-900 text-white px-2 py-1 rounded-lg">
                        <div className="text-slate-300 text-[10px]">Tổng nhận</div>
                        <div className="font-extrabold text-amber-400">
                          {formatVND(totals.netSalaryTotal)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Tìm kiếm nhanh
                      </label>
                      <input
                        type="text"
                        value={filterKeyword}
                        onChange={(e) => setFilterKeyword(e.target.value)}
                        placeholder="Tên khách hàng, MST, Mã TT, Mã TB, Số HĐ..."
                        className="w-full px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Loại dịch vụ
                      </label>
                      <select
                        value={filterService}
                        onChange={(e) => setFilterService(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả dịch vụ</option>
                        {services.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Trạng thái hồ sơ
                      </label>
                      <select
                        value={filterDocStatus}
                        onChange={(e) => setFilterDocStatus(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả hồ sơ</option>
                        {docStatuses.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Tình trạng xuất hóa đơn
                      </label>
                      <select
                        value={filterInvoiceStatus}
                        onChange={(e) => setFilterInvoiceStatus(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả (Đã & Chưa xuất)</option>
                        <option value="UNBILLED">Chưa xuất hóa đơn (Chữ đỏ)</option>
                        <option value="BILLED">Đã xuất hóa đơn (Chữ đen)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Tình trạng thanh toán
                      </label>
                      <select
                        value={filterPaymentStatus}
                        onChange={(e) => setFilterPaymentStatus(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả thanh toán</option>
                        <option value="UNPAID">Chưa thanh toán (Nâu nhạt)</option>
                        <option value="PAID">Đã thanh toán (Xanh nhạt)</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Tình trạng hạn sử dụng / Gia hạn
                      </label>
                      <select
                        value={filterRenewalStatus}
                        onChange={(e) => setFilterRenewalStatus(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả trạng thái gia hạn</option>
                        <option value="EXPIRED">Đã hết hạn sử dụng</option>
                        <option value="EXPIRING_60">Sắp hết hạn (Trong 60 ngày tới)</option>
                        <option value="ACTIVE">Còn hạn dài (&gt; 60 ngày)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setFilterPopoverOpen(false)}
                      className="px-3.5 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                    >
                      Đóng bộ lọc
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setTrashModalOpen(true)}
              title="Hợp đồng đã xóa được giữ lại 24 giờ để khôi phục"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 text-xs font-bold transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
              <span>Thùng rác</span>
              {activeTrashCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold tabular-nums">
                  {activeTrashCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[10px] font-medium">
            <div
              className="inline-flex items-center bg-slate-100 p-0.5 rounded-xl border border-slate-200"
              role="group"
              aria-label="Chế độ hiển thị"
            >
              <button
                type="button"
                onClick={() => {
                  setDisplayMode('table');
                  safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, 'table');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  displayMode === 'table'
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Bảng (PC)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDisplayMode('card');
                  safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, 'card');
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                  displayMode === 'card'
                    ? 'bg-white text-blue-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Thẻ (Mobile)</span>
              </button>
            </div>

            <div className="hidden sm:flex flex-wrap items-center gap-1.5">
              <span className="text-slate-400">Chú thích:</span>
              <span className="px-1.5 py-0.5 rounded bg-[#e0f2fe] text-[#b91c1c] border border-sky-200">
                Chưa xuất HĐ
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#f5ebe0] text-[#0f172a] border border-amber-200/80">
                Đã xuất HĐ • Chưa TT
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#dcfce7] text-[#0f172a] border border-emerald-200">
                Đã xuất HĐ • Đã TT
              </span>
            </div>
          </div>
        </section>

        {/* Active Payroll Period Rule Banner */}
        {selectedPeriod !== 'ALL' && (
          <div className="bg-indigo-50/90 border border-indigo-200 rounded-2xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 text-xs text-indigo-950">
              <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Calculator className="w-4 h-4" />
              </div>
              <div>
                <div>
                  Đang xem kỳ đối soát lương{' '}
                  <strong>Tháng {formatPeriodLabel(selectedPeriod)}</strong>{' '}
                  {isSelectedPeriodLocked && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold ml-1">
                      ĐÃ CHỐT SỔ
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-indigo-700 mt-0.5">
                  HĐ xuất hóa đơn trong tháng tính <strong>Lương ĐG</strong> • Thanh toán trong tháng tính <strong>Hoa hồng</strong> (Tính trên Phí DV trước thuế, không tính phí thiết bị).
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 bg-white px-3 py-2 rounded-xl border border-indigo-200 shadow-2xs">
              <span className="text-[11px] font-semibold text-slate-600">
                Tổng lương nhận kỳ{' '}
                <strong className="text-indigo-700">{formatPeriodLabel(selectedPeriod)}</strong>:
              </span>
              <span className="text-[11px] font-bold text-slate-700">
                {formatVND(totals.unitSalaryTotal)} + {formatVND(totals.commissionTotal)} =
              </span>
              <span className="text-sm font-extrabold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-lg border border-emerald-200">
                {formatVND(totals.netSalaryTotal)}
              </span>
              <button
                type="button"
                onClick={() => setPayslipModalOpen(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition cursor-pointer ml-1"
              >
                <Printer className="w-3 h-3" />
                <span>Phiếu lương / Chốt sổ</span>
              </button>
            </div>
          </div>
        )}

        {/* 3A. DESKTOP MAIN DATA TABLE */}
        {displayMode === 'table' ? (
          <section className="flex-1 flex flex-col bg-white rounded-2xl border border-slate-200/90 shadow-sm overflow-hidden min-h-[420px]">
            <div className="table-scroll-container flex-1 overflow-auto max-h-[calc(100vh-250px)] min-h-[380px]">
              <table className="w-full text-left border-collapse text-[11px] font-sans tabular-nums">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="sticky-col-stt px-2 py-2.5 font-bold text-center border-r border-slate-700 min-w-[48px]">
                      STT
                    </th>
                    <th className="px-3 py-2.5 font-bold border-r border-slate-700">
                      Ngày tạo hợp đồng
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">
                      Trạng thái hồ sơ
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">Mã thanh toán</th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">Mã thuê bao</th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 min-w-[190px]">
                      Loại dịch vụ
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">MST / CCCD</th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 min-w-[200px]">
                      Tên khách hàng
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 min-w-[130px]">
                      Gói cước
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-right">
                      Phí DV trước thuế
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-right">
                      Phí thiết bị
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-center">
                      SL thiết bị
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">Ngày xuất HĐ</th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">Số hóa đơn</th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700">
                      Ngày thanh toán
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-center">
                      Thanh toán (1-Click)
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-center">
                      Chu kỳ / Hết hạn
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-center">
                      % Lương ĐG
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-right">
                      Lương đơn giá
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-center">
                      % Hoa hồng
                    </th>
                    <th className="px-3 py-3 font-bold border-r border-slate-700 text-right">
                      Hoa hồng
                    </th>
                    <th className="px-3 py-3 font-bold text-center">Xóa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300/60">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={22} className="py-12 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2">
                          <Inbox className="w-9 h-9 text-slate-300" />
                          <p className="text-sm font-semibold text-slate-600">
                            Không tìm thấy hợp đồng nào phù hợp với điều kiện lọc
                          </p>
                          <p className="text-xs text-slate-400">
                            Nhấn nút "Thêm Công Việc" hoặc điều chỉnh lại bộ lọc để xem dữ liệu.
                          </p>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec, index) => {
                      const m = computeRecordMetrics(rec, selectedPeriod);
                      const locked = isRecordLocked(rec, lockedPeriods);
                      const recServices = parseRecordServices(rec);
                      const rInfo = computeRenewalInfo(rec);

                      return (
                        <tr key={rec.id} className={`data-row ${m.rowClass} transition-colors`}>
                          <td
                            onDoubleClick={() => handleOpenEditModal(rec)}
                            onTouchEnd={(e) => handleSttTouchEnd(e, rec)}
                            title={
                              locked
                                ? 'Kỳ đã chốt sổ'
                                : 'Chạm 2 lần vào STT để mở bảng chỉnh sửa hợp đồng'
                            }
                            className="sticky-col-stt px-2 py-2.5 text-center font-bold border-r border-slate-300/70 select-none cursor-pointer group"
                          >
                            <div className="inline-flex items-center justify-center gap-1">
                              <span className="inline-flex items-center justify-center min-w-[22px] px-1 py-0.5 rounded-md group-hover:bg-blue-600/15 group-hover:text-blue-700 transition">
                                {index + 1}
                              </span>
                              {locked && (
                                <span title="Kỳ đã chốt sổ">
                                  <Lock className="w-3 h-3 text-slate-600" />
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap border-r border-slate-300/70 font-medium">
                            <div>{formatDateVN(rec.contractDate)}</div>
                            {selectedPeriod !== 'ALL' &&
                              m.hasInvoiceDate &&
                              m.invoiceMonth === selectedPeriod &&
                              m.contractMonth !== selectedPeriod && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-indigo-700 text-white text-[10px] font-bold">
                                  Xuất HĐ kỳ {formatPeriodLabel(m.invoiceMonth)}
                                </span>
                              )}
                            {selectedPeriod !== 'ALL' &&
                              m.periodRole === 'PRIOR_MONTH_PAID_NOW' && (
                                <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded bg-purple-700 text-white text-[10px] font-bold">
                                  TT từ kỳ {formatPeriodLabel(m.invoiceMonth || m.contractMonth)}
                                </span>
                              )}
                          </td>
                          <td className="px-2.5 py-2 border-r border-slate-300/70">
                            <select
                              value={rec.docStatus || 'Đủ hồ sơ'}
                              disabled={locked}
                              onChange={(e) =>
                                handleInlineFieldUpdate(rec.id, 'docStatus', e.target.value)
                              }
                              className="cell-input font-medium min-w-[116px]"
                            >
                              {docStatuses.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="px-2.5 py-2 font-semibold whitespace-nowrap border-r border-slate-300/70">
                            {rec.paymentCode}
                          </td>
                          <td className="px-2.5 py-2 font-semibold whitespace-nowrap border-r border-slate-300/70">
                            {rec.subscriberCode}
                          </td>
                          <td className="px-2.5 py-2 border-r border-slate-300/70">
                            {recServices.length > 0
                              ? recServices.map((s) => (
                                  <span
                                    key={s}
                                    className="inline-block px-1.5 py-0.5 rounded bg-white/85 border border-black/10 text-[10px] font-semibold mr-1 mb-0.5"
                                  >
                                    {s}
                                  </span>
                                ))
                              : '-'}
                          </td>
                          <td className="px-2.5 py-2 font-medium whitespace-nowrap border-r border-slate-300/70">
                            {rec.taxId || '-'}
                          </td>
                          <td className="px-2.5 py-2 font-semibold border-r border-slate-300/70">
                            <div>{rec.customerName}</div>
                            {rec.note && (
                              <div className="text-[10px] font-normal italic opacity-80 mt-0.5">
                                {rec.note}
                              </div>
                            )}
                          </td>
                          <td className="px-2.5 py-2 font-medium border-r border-slate-300/70">
                            {rec.packageName || '-'}
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold whitespace-nowrap border-r border-slate-300/70">
                            {formatVND(m.feePreTax)}
                          </td>
                          <td className="px-2.5 py-2 text-right font-medium whitespace-nowrap border-r border-slate-300/70">
                            {formatVND(m.equipFeePreTax)}
                          </td>
                          <td className="px-2.5 py-2 text-center font-semibold border-r border-slate-300/70">
                            {m.equipQty}
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap border-r border-slate-300/70">
                            <InlineTextCell
                              value={rec.invoiceDate ? formatDateVN(rec.invoiceDate) : ''}
                              placeholder="dd/mm/yyyy"
                              maxLength={10}
                              disabled={locked}
                              onCommit={(val) =>
                                handleInlineFieldUpdate(rec.id, 'invoiceDate', val)
                              }
                              className="cell-input w-[88px] text-center"
                            />
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap border-r border-slate-300/70">
                            <InlineTextCell
                              value={rec.invoiceNo || ''}
                              placeholder={m.hasInvoiceDate ? 'Số HĐ' : 'Khóa'}
                              disabled={!m.hasInvoiceDate || locked}
                              onCommit={(val) => handleInlineFieldUpdate(rec.id, 'invoiceNo', val)}
                              className="cell-input w-[88px]"
                            />
                          </td>
                          <td className="px-2 py-2 whitespace-nowrap border-r border-slate-300/70">
                            <InlineTextCell
                              value={rec.paymentDate ? formatDateVN(rec.paymentDate) : ''}
                              placeholder="dd/mm/yyyy"
                              maxLength={10}
                              disabled={locked}
                              onCommit={(val) =>
                                handleInlineFieldUpdate(rec.id, 'paymentDate', val)
                              }
                              className="cell-input w-[88px] text-center"
                            />
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap border-r border-slate-300/70">
                            <button
                              type="button"
                              disabled={locked || (!m.isPaid && !m.hasInvoiceDate)}
                              onClick={() => handleToggleQuickPayment(rec.id)}
                              title={
                                locked
                                  ? 'Kỳ đã chốt sổ'
                                  : !m.isPaid && !m.hasInvoiceDate
                                    ? 'Chưa có ngày hóa đơn — không thể xác nhận thanh toán'
                                    : m.isPaid
                                      ? 'Nhấn để chuyển về Chưa TT'
                                      : 'Nhấn để xác nhận Đã TT hôm nay'
                              }
                              className={`px-2 py-1 rounded-lg text-[11px] font-bold shadow-2xs transition ${
                                locked || (!m.isPaid && !m.hasInvoiceDate)
                                  ? 'bg-slate-200/70 text-slate-500 border border-dashed border-slate-300 opacity-65 cursor-not-allowed'
                                  : m.isPaid
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                    : 'bg-white/90 hover:bg-amber-500 text-slate-800 hover:text-white border border-slate-300 cursor-pointer'
                              }`}
                            >
                              {m.isPaid ? '✓ Đã TT' : 'Chưa TT'}
                            </button>
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap border-r border-slate-300/70">
                            {!rInfo.hasCycle ? (
                              <span className="text-[11px] text-slate-500">Không TH</span>
                            ) : rInfo.status === 'EXPIRED' ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                                  Hết hạn ({Math.abs(rInfo.daysLeft ?? 0)}n)
                                </span>
                                <span className="text-[10px] font-medium mt-0.5">
                                  {rInfo.expiryVN}
                                </span>
                              </div>
                            ) : rInfo.status === 'EXPIRING_60' ? (
                              <div className="inline-flex flex-col items-center">
                                <span className="px-1.5 py-0.5 rounded bg-amber-500 text-slate-950 text-[10px] font-bold">
                                  Còn {rInfo.daysLeft} ngày
                                </span>
                                <span className="text-[10px] font-medium mt-0.5">
                                  {rInfo.expiryVN}
                                </span>
                              </div>
                            ) : (
                              <div className="inline-flex flex-col items-center">
                                <span className="px-1.5 py-0.5 rounded bg-emerald-600/15 text-emerald-800 text-[10px] font-bold">
                                  {rec.cycleMonths}T • Còn {rInfo.daysLeft}n
                                </span>
                                <span className="text-[10px] font-medium mt-0.5">
                                  {rInfo.expiryVN}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap border-r border-slate-300/70">
                            <InlineNumberCell
                              value={Number(rec.unitSalaryPct) || 0}
                              disabled={locked}
                              onCommit={(val) =>
                                handleInlineFieldUpdate(rec.id, 'unitSalaryPct', val)
                              }
                              className="cell-input w-[48px] text-center font-semibold"
                            />
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold whitespace-nowrap border-r border-slate-300/70">
                            {formatVND(m.unitSalaryAmount)}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap border-r border-slate-300/70">
                            <InlineNumberCell
                              value={Number(rec.commissionPct) || 0}
                              disabled={locked}
                              onCommit={(val) =>
                                handleInlineFieldUpdate(rec.id, 'commissionPct', val)
                              }
                              className="cell-input w-[48px] text-center font-semibold"
                            />
                          </td>
                          <td className="px-2.5 py-2 text-right font-semibold whitespace-nowrap border-r border-slate-300/70">
                            {formatVND(m.commissionAmount)}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap">
                            <button
                              type="button"
                              disabled={locked}
                              onClick={() => handleDeleteRecord(rec)}
                              className="p-1.5 rounded-lg bg-white/80 hover:bg-red-600 text-red-600 hover:text-white transition cursor-pointer"
                              title="Xóa hợp đồng"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-bold text-[11px] tabular-nums sticky bottom-0 z-20">
                  <tr>
                    <td className="sticky-col-stt px-3 py-2.5 text-center bg-slate-950 border-r border-slate-700">
                      {totals.count} HĐ
                    </td>
                    <td
                      colSpan={8}
                      className="px-3 py-2.5 text-right uppercase tracking-wider text-slate-300 border-r border-slate-700"
                    >
                      Tổng cộng ({totals.count} hợp đồng hiển thị):
                    </td>
                    <td className="px-3 py-2.5 text-right text-amber-300 whitespace-nowrap border-r border-slate-700">
                      {formatVND(totals.totalFeePreTax)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-purple-300 whitespace-nowrap border-r border-slate-700">
                      {formatVND(totals.totalEquipFeePreTax)}
                    </td>
                    <td className="px-3 py-2.5 text-center text-sky-300 border-r border-slate-700">
                      {totals.totalEquipQty}
                    </td>
                    <td
                      colSpan={6}
                      className="px-3 py-2.5 text-right text-slate-300 border-r border-slate-700"
                    >
                      Tổng lương ĐG + Hoa hồng:
                    </td>
                    <td className="px-3 py-2.5 text-right text-indigo-300 whitespace-nowrap border-r border-slate-700">
                      {formatVND(totals.unitSalaryTotal)}
                    </td>
                    <td className="px-3 py-2.5 border-r border-slate-700" />
                    <td className="px-3 py-2.5 text-right text-emerald-300 whitespace-nowrap border-r border-slate-700">
                      {formatVND(totals.commissionTotal)}
                    </td>
                    <td className="px-3 py-2.5 text-center text-amber-400 whitespace-nowrap">
                      {formatVND(totals.netSalaryTotal)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>
        ) : (
          /* 3B. MOBILE CARD VIEW SECTION */
          <section className="flex-1 flex flex-col gap-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredRecords.length === 0 ? (
                <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-400">
                  <p className="text-sm font-semibold text-slate-600">
                    Không tìm thấy hợp đồng nào phù hợp
                  </p>
                </div>
              ) : (
                filteredRecords.map((rec, index) => {
                  const m = computeRecordMetrics(rec, selectedPeriod);
                  const locked = isRecordLocked(rec, lockedPeriods);
                  const recServices = parseRecordServices(rec);
                  const rInfo = computeRenewalInfo(rec);

                  return (
                    <div
                      key={rec.id}
                      className={`p-4 rounded-2xl border shadow-2xs space-y-2.5 ${m.cardClass}`}
                    >
                      <div className="flex items-start justify-between gap-2 font-sans tabular-nums">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              onDoubleClick={() => handleOpenEditModal(rec)}
                              onTouchEnd={(e) => handleSttTouchEnd(e, rec)}
                              title={locked ? 'Kỳ đã chốt sổ' : 'Chạm 2 lần vào STT để chỉnh sửa'}
                              className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-bold select-none cursor-pointer"
                            >
                              #{index + 1}
                            </span>
                            <span className="text-[11px] font-semibold">
                              {formatDateVN(rec.contractDate)}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-white/80 border border-black/10 text-[10px] font-semibold">
                              {rec.docStatus || 'Đủ hồ sơ'}
                            </span>
                          </div>
                          <h4 className="text-xs font-bold mt-1 leading-snug">
                            {rec.customerName}
                          </h4>
                          <div className="text-[11px] font-medium opacity-85 mt-0.5">
                            MST: {rec.taxId || '-'} • Mã TB: {rec.subscriberCode}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              if (locked) {
                                showToast(
                                  'Hợp đồng này thuộc kỳ lương đã Chốt sổ. Hãy mở khóa kỳ lương nếu cần chỉnh sửa.',
                                  'warning'
                                );
                                return;
                              }
                              setEditingRecord(rec);
                              setRecordModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg bg-white/90 text-blue-700 border border-blue-200 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          {!locked && (
                            <button
                              type="button"
                              onClick={() => handleDeleteRecord(rec)}
                              className="p-1.5 rounded-lg bg-white/90 text-red-600 border border-red-200 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1">
                        {recServices.map((s) => (
                          <span
                            key={s}
                            className="px-2 py-0.5 rounded bg-white/85 border border-black/10 text-[10px] font-semibold"
                          >
                            {s}
                          </span>
                        ))}
                        {rec.packageName && (
                          <span className="px-2 py-0.5 rounded bg-indigo-600/10 text-indigo-900 text-[10px] font-semibold">
                            Gói: {rec.packageName}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-white/75 border border-black/10 text-[11px] tabular-nums">
                        <div>
                          <div className="text-[10px] opacity-75">Phí DV trước thuế</div>
                          <div className="font-bold">{formatVND(m.feePreTax)}</div>
                        </div>
                        <div>
                          <div className="text-[10px] opacity-75">Lương ĐG + Hoa hồng</div>
                          <div className="font-bold text-emerald-700">
                            {formatVND(m.netIncomeAmount)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] opacity-75">Hóa đơn</div>
                          <div className="font-semibold">
                            {m.hasInvoiceDate
                              ? `${formatDateVN(rec.invoiceDate)} (${rec.invoiceNo || 'Chưa số'})`
                              : 'Chưa xuất HĐ'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] opacity-75">Hết hạn</div>
                          <div className="font-semibold">
                            {rInfo.hasCycle ? rInfo.expiryVN : 'Không thời hạn'}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1">
                        <span className="text-[11px] font-bold">
                          {m.isPaid
                            ? `Đã TT: ${formatDateVN(rec.paymentDate)}`
                            : 'Chưa thanh toán'}
                        </span>
                        <button
                          type="button"
                          disabled={locked || (!m.isPaid && !m.hasInvoiceDate)}
                          onClick={() => handleToggleQuickPayment(rec.id)}
                          title={
                            locked
                              ? 'Kỳ đã chốt sổ'
                              : !m.isPaid && !m.hasInvoiceDate
                                ? 'Chưa có ngày hóa đơn — không thể xác nhận thanh toán'
                                : undefined
                          }
                          className={`px-3 py-1.5 rounded-xl text-[11px] font-bold shadow-2xs ${
                            locked || (!m.isPaid && !m.hasInvoiceDate)
                              ? 'bg-slate-200/70 text-slate-500 border border-dashed border-slate-300 opacity-65 cursor-not-allowed'
                              : m.isPaid
                                ? 'bg-emerald-600 text-white cursor-pointer'
                                : 'bg-white text-slate-900 border border-slate-300 cursor-pointer'
                          }`}
                        >
                          {m.isPaid ? '✓ Đã thanh toán' : 'Xác nhận đã TT'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="bg-slate-900 text-white rounded-2xl p-3.5 shadow-md text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Tổng: <strong>{totals.count} HĐ</strong> • DT trước thuế:{' '}
                  <strong className="text-amber-300">{formatVND(totals.totalFeePreTax)}</strong>
                </span>
                <span>
                  Thực nhận:{' '}
                  <strong className="text-emerald-400 text-sm">
                    {formatVND(totals.netSalaryTotal)}
                  </strong>
                </span>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* MODALS */}
      <RecordModal
        open={recordModalOpen}
        editingRecord={editingRecord}
        allRecords={records}
        services={services}
        docStatuses={docStatuses}
        lockedPeriods={lockedPeriods}
        onClose={() => {
          setRecordModalOpen(false);
          setEditingRecord(null);
        }}
        onSave={handleSaveRecord}
        onOpenCustomOption={(t) => setCustomOptionModalType(t)}
        onQuickAddService={handleQuickAddService}
        showToast={showToast}
      />

      <CustomOptionModal
        open={customOptionModalType !== null}
        type={customOptionModalType || 'service'}
        items={customOptionModalType === 'service' ? services : docStatuses}
        onClose={() => setCustomOptionModalType(null)}
        onAdd={handleAddCustomOption}
        onRename={handleRenameCustomOption}
        onDelete={handleDeleteCustomOption}
      />

      <RenewalCenterModal
        open={renewalModalOpen}
        records={records}
        onClose={() => setRenewalModalOpen(false)}
        showToast={showToast}
      />

      <DebtStatusModal
        open={debtModalOpen}
        records={records}
        onClose={() => setDebtModalOpen(false)}
        showToast={showToast}
      />

      <PayslipModal
        open={payslipModalOpen}
        initialPeriod={selectedPeriod}
        records={records}
        lockedPeriods={lockedPeriods}
        targetUsername={targetUsername}
        targetProfile={targetProfile}
        onClose={() => setPayslipModalOpen(false)}
        onToggleLockPeriod={handleToggleLockPeriod}
        onSaveInlineUnitHeader={handleSaveInlineUnitHeader}
        onOpenProfileModal={(focusSection) =>
          setProfileModalState({ open: true, focus: focusSection || 'personal' })
        }
        showToast={showToast}
      />

      <ProfileInfoModal
        open={profileModalState.open}
        focusSection={profileModalState.focus}
        targetUsername={targetUsername}
        targetProfile={targetProfile}
        isViewingMember={isViewingMember}
        onClose={() => setProfileModalState({ open: false, focus: 'personal' })}
        onSave={handleSaveProfile}
      />

      <ChangePasswordModal
        open={changePwdModalState.open}
        isForced={changePwdModalState.forced || mustChangePassword}
        username={activeUsername}
        onClose={() => setChangePwdModalState({ open: false, forced: false })}
        onSuccess={() => {
          setMustChangePassword(false);
          setChangePwdModalState({ open: false, forced: false });
          showToast('Đổi mật khẩu thành công!', 'success');
        }}
      />

      <AdminMembersModal
        open={adminMembersModalOpen}
        viewedMemberUsername={viewedMemberUsername}
        currentSessionStartedAt={currentSessionStartedAt}
        onClose={() => setAdminMembersModalOpen(false)}
        onInspectMember={handleInspectMember}
        onExitMemberView={handleExitMemberView}
        onRequestConfirm={requestConfirm}
        showToast={showToast}
      />

      <DriveModal
        open={driveModalOpen}
        googleClientId={googleClientId}
        onClose={() => setDriveModalOpen(false)}
        onSaveClientId={handleSaveGoogleClientId}
        onDownloadBackup={handleDownloadBackupJson}
      />

      <TrashModal
        open={trashModalOpen}
        items={trashedRecords}
        lockedPeriods={lockedPeriods}
        onClose={() => setTrashModalOpen(false)}
        onRestore={handleRestoreTrashRecord}
        onRestoreAll={handleRestoreAllTrash}
        onPermanentDelete={handlePermanentDeleteTrash}
        onEmptyTrash={handleEmptyTrash}
        onPruneExpired={handlePruneExpiredTrash}
      />
    </div>
  );
}
