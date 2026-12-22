import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Ban,
  BarChart3,
  BellRing,
  Bot,
  Building2,
  Calculator,
  Calendar,
  CalendarCheck,
  CalendarRange,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Contact,
  Download,
  Edit3,
  Expand,
  FileCheck2,
  FileCode2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  HardDrive,
  Hash,
  IdCard,
  Inbox,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Loader2,
  Lock,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Palette,
  PanelRightOpen,
  Paperclip,
  Pencil,
  Phone,
  PieChart,
  PlusCircle,
  Printer,
  QrCode,
  ReceiptText,
  Search,
  ShieldCheck,
  Shrink,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Table as TableIcon,
  Target,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import type { AdminPortalTab } from './components/LeftSidebarDrawer';
import { OfflineIndicator } from './components/OfflineIndicator';
import { runPreCloseAudit } from './utils/preCloseAudit';
import { ToastContainer } from './components/ToastContainer';
import { VnptLogo } from './components/VnptLogo';
import { IllustratedEmblem, RichMenuBadge } from './components/VisualEmblems';
import {
  GeneratedContractMeta,
  listGeneratedContracts,
  markGeneratedContractConverted,
  updateGeneratedContractNumber,
} from './utils/generatedContractStore';
import {
  CustomWordTemplateMeta,
  listWordTemplates,
} from './utils/wordTemplateStore';
import {
  QuoteConversionPrefill,
  QuotePackageItem,
  QuoteTemplateMeta,
  listQuotes,
} from './utils/quoteStore';

const INTERACTIVE_BAR_SELECTOR =
  'button, a, input, select, textarea, label, [role="button"], [role="menuitem"], [data-no-bar-toggle="true"]';

function isBarBackgroundTarget(target: EventTarget | null, barEl: HTMLElement): boolean {
  if (!(target instanceof Element)) return false;
  const closestInteractive = target.closest(INTERACTIVE_BAR_SELECTOR);
  return !closestInteractive || closestInteractive === barEl;
}

const MAX_CONCURRENT_LAZY_LOADS = 2;
let activeLazyLoads = 0;
const lazyLoadWaitQueue: Array<() => void> = [];

async function runWithLazyConcurrencySlot<T>(task: () => Promise<T>): Promise<T> {
  if (activeLazyLoads >= MAX_CONCURRENT_LAZY_LOADS) {
    await new Promise<void>((resolve) => lazyLoadWaitQueue.push(resolve));
  }
  activeLazyLoads++;
  try {
    return await task();
  } finally {
    activeLazyLoads = Math.max(0, activeLazyLoads - 1);
    const next = lazyLoadWaitQueue.shift();
    if (next) next();
  }
}

function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  let inFlight: Promise<{ default: T }> | null = null;
  return lazy(() => {
    if (!inFlight) {
      inFlight = runWithLazyConcurrencySlot(async () => {
        let lastError: unknown;
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            return await factory();
          } catch (err) {
            lastError = err;
            if (attempt < 2) {
              const jitter = Math.floor(Math.random() * 250);
              await new Promise((resolve) =>
                window.setTimeout(resolve, 950 * (attempt + 1) + jitter)
              );
            }
          }
        }
        throw lastError;
      }).catch((err) => {
        inFlight = null;
        throw err;
      });
    }
    return inFlight;
  });
}

let googleDriveModulePromise: Promise<typeof import('./services/googleDrive') | null> | null = null;
async function loadGoogleDriveSafe(): Promise<typeof import('./services/googleDrive') | null> {
  if (!googleDriveModulePromise) {
    googleDriveModulePromise = (async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          return await import('./services/googleDrive');
        } catch {
          if (attempt < 2) {
            await new Promise((resolve) => window.setTimeout(resolve, 900 * (attempt + 1)));
          }
        }
      }
      return null;
    })();
  }
  const mod = await googleDriveModulePromise;
  if (!mod) {
    googleDriveModulePromise = null;
  }
  return mod;
}

const AuthScreen = lazyWithRetry(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const ConfirmModal = lazyWithRetry(() =>
  import('./components/ConfirmModal').then((m) => ({ default: m.ConfirmModal }))
);
const DesktopMiniRail = lazyWithRetry(() =>
  import('./components/DesktopMiniRail').then((m) => ({ default: m.DesktopMiniRail }))
);
const LeftSidebarDrawer = lazyWithRetry(() =>
  import('./components/LeftSidebarDrawer').then((m) => ({ default: m.LeftSidebarDrawer }))
);
const MobileBottomNav = lazyWithRetry(() =>
  import('./components/MobileBottomNav').then((m) => ({ default: m.MobileBottomNav }))
);
const PWAInstallButton = lazyWithRetry(() =>
  import('./components/PWAInstallButton').then((m) => ({ default: m.PWAInstallButton }))
);
const TodayFocusStrip = lazyWithRetry(() =>
  import('./components/TodayFocusStrip').then((m) => ({ default: m.TodayFocusStrip }))
);
import type {
  BackupRestoreMode,
  WorkspaceBackupPayload,
} from './components/BackupSnapshotModal';
import type { Customer360Target } from './components/Customer360Modal';
import type { SaveCustomerDirectoryPayload } from './components/CustomerDirectoryModal';
import type { QuickVatCalcDraftPrefill } from './components/QuickVatCalcModal';
import type { DraftConversionPrefill } from './components/RecordModal';
import type { RowContextMenuState } from './components/RowContextMenu';
import type { AiHubTab, AiIntakeFormDraft } from './components/AiZaloIntakeView';
import type {
  ApplyTaxFixOutcome,
  ApplyTaxFixPayload,
} from './components/AiTaxCrossCheckPanel';
import type { OldContractImportDraft } from './components/AiOldContractImportPanel';
import type { AiQuotePlanOption } from './utils/aiWorkspaceTools';
import type {
  RenewalBucketKey,
  StatusBucketKey,
} from './components/WorkspaceDashboardCharts';

// Lazy-loaded secondary views & modals so initial boot fetches only core shell modules
const AdminDashboard = lazyWithRetry(() =>
  import('./components/AdminDashboard').then((m) => ({ default: m.AdminDashboard }))
);
const AdminMembersModal = lazyWithRetry(() =>
  import('./components/AdminMembersModal').then((m) => ({ default: m.AdminMembersModal }))
);
const AuthorInfoModal = lazyWithRetry(() =>
  import('./components/AuthorInfoModal').then((m) => ({ default: m.AuthorInfoModal }))
);
const BackupSnapshotModal = lazyWithRetry(() =>
  import('./components/BackupSnapshotModal').then((m) => ({ default: m.BackupSnapshotModal }))
);
const ChangePasswordModal = lazyWithRetry(() =>
  import('./components/ChangePasswordModal').then((m) => ({ default: m.ChangePasswordModal }))
);
const CommandPaletteModal = lazyWithRetry(() =>
  import('./components/CommandPaletteModal').then((m) => ({ default: m.CommandPaletteModal }))
);
const ContractCodeRegistryModal = lazyWithRetry(() =>
  import('./components/ContractCodeRegistryModal').then((m) => ({
    default: m.ContractCodeRegistryModal,
  }))
);
const ContractDetailDrawer = lazyWithRetry(() =>
  import('./components/ContractDetailDrawer').then((m) => ({ default: m.ContractDetailDrawer }))
);
const ContractTemplatesView = lazyWithRetry(() =>
  import('./components/ContractTemplatesView').then((m) => ({ default: m.ContractTemplatesView }))
);
const Customer360Modal = lazyWithRetry(() =>
  import('./components/Customer360Modal').then((m) => ({ default: m.Customer360Modal }))
);
const CustomerDirectoryModal = lazyWithRetry(() =>
  import('./components/CustomerDirectoryModal').then((m) => ({
    default: m.CustomerDirectoryModal,
  }))
);
const CustomOptionModal = lazyWithRetry(() =>
  import('./components/CustomOptionModal').then((m) => ({ default: m.CustomOptionModal }))
);
const DebtStatusModal = lazyWithRetry(() =>
  import('./components/DebtStatusModal').then((m) => ({ default: m.DebtStatusModal }))
);
const DigitalCardModal = lazyWithRetry(() =>
  import('./components/DigitalCardModal').then((m) => ({ default: m.DigitalCardModal }))
);
const DraftInvoiceView = lazyWithRetry(() =>
  import('./components/DraftInvoiceView').then((m) => ({ default: m.DraftInvoiceView }))
);
const DriveModal = lazyWithRetry(() =>
  import('./components/DriveModal').then((m) => ({ default: m.DriveModal }))
);
const ExcelExportModal = lazyWithRetry(() =>
  import('./components/ExcelExportModal').then((m) => ({ default: m.ExcelExportModal }))
);
const GeneratedContractsView = lazyWithRetry(() =>
  import('./components/GeneratedContractsView').then((m) => ({
    default: m.GeneratedContractsView,
  }))
);
const PaymentNoticeModal = lazyWithRetry(() =>
  import('./components/PaymentNoticeModal').then((m) => ({ default: m.PaymentNoticeModal }))
);
const PaymentQrModal = lazyWithRetry(() =>
  import('./components/PaymentQrModal').then((m) => ({ default: m.PaymentQrModal }))
);
const PayslipModal = lazyWithRetry(() =>
  import('./components/PayslipModal').then((m) => ({ default: m.PayslipModal }))
);
const PreCloseAuditModal = lazyWithRetry(() =>
  import('./components/PreCloseAuditModal').then((m) => ({ default: m.PreCloseAuditModal }))
);
const ProfileInfoModal = lazyWithRetry(() =>
  import('./components/ProfileInfoModal').then((m) => ({ default: m.ProfileInfoModal }))
);
const QuickVatCalcModal = lazyWithRetry(() =>
  import('./components/QuickVatCalcModal').then((m) => ({ default: m.QuickVatCalcModal }))
);
const QuotesView = lazyWithRetry(() =>
  import('./components/QuotesView').then((m) => ({ default: m.QuotesView }))
);
const RecordAttachmentsModal = lazyWithRetry(() =>
  import('./components/RecordAttachmentsModal').then((m) => ({
    default: m.RecordAttachmentsModal,
  }))
);
const RecordModal = lazyWithRetry(() =>
  import('./components/RecordModal').then((m) => ({ default: m.RecordModal }))
);
const RenewalCenterModal = lazyWithRetry(() =>
  import('./components/RenewalCenterModal').then((m) => ({ default: m.RenewalCenterModal }))
);
const RowContextMenu = lazyWithRetry(() =>
  import('./components/RowContextMenu').then((m) => ({ default: m.RowContextMenu }))
);
const SubAccountChatbotContractsModal = lazyWithRetry(() =>
  import('./components/SubAccountChatbotContractsModal').then((m) => ({
    default: m.SubAccountChatbotContractsModal,
  }))
);
const TrashModal = lazyWithRetry(() =>
  import('./components/TrashModal').then((m) => ({ default: m.TrashModal }))
);
const WordExportModal = lazyWithRetry(() =>
  import('./components/WordExportModal').then((m) => ({ default: m.WordExportModal }))
);
const AiZaloIntakeView = lazyWithRetry(() =>
  import('./components/AiZaloIntakeView').then((m) => ({ default: m.AiZaloIntakeView }))
);
const WorkspaceDashboardCharts = lazyWithRetry(() =>
  import('./components/WorkspaceDashboardCharts').then((m) => ({
    default: m.WorkspaceDashboardCharts,
  }))
);
import {
  FloatingScrollToTop,
  useTableHorizontalScroll,
} from './components/StudioMotionWidgets';
import {
  ACCENT_THEME_OPTIONS,
  ACCENT_THEME_STORAGE_KEY,
  ADMIN_SUPPORT_PHONE,
  AUTO_SYNC_INTERVAL_MS,
  COMPACT_FOCUS_MODE_STORAGE_KEY,
  CONTRACT_DATE_SORT_STORAGE_KEY,
  DASHBOARD_CHARTS_OPEN_KEY,
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  DEFAULT_UNIT_HEADER,
  DISPLAY_MODE_STORAGE_KEY,
  IDLE_LOGOUT_TIMEOUT_MS,
  KPI_COLLAPSED_STORAGE_KEY,
  KPI_METRICS_CONFIG,
  KPI_VISIBLE_STORAGE_KEY,
  LAST_ACTIVITY_STORAGE_KEY,
  SESSION_STORAGE_KEY,
  THEME_STORAGE_KEY,
  TRASH_RECORD_TTL_MS,
} from './constants';
import {
  appendAuditLog,
  ensureAuthSignedIn,
  ensureDefaultAdminAccount,
  fetchLatestUserFromServer,
  fetchUserByUsername,
  flushPendingWorkspaceMutations,
  getLocalUsersStore,
  hasPendingWorkspaceMutations,
  mutateUserWorkspace,
  safeStorage,
  saveFullUserData,
  setLocalUsersStore,
  subscribeUserAccount,
  WorkspaceMutation,
} from './services/storage';
import {
  AccentTheme,
  ContractAttachment,
  ContractRecord,
  CustomerDirectoryItem,
  DisplayMode,
  KpiMetricId,
  KpiTotals,
  PairedTelegramChatEntry,
  SavedCustomerEntry,
  ThemeMode,
  ToastItem,
  ToastType,
  TrashedContractRecord,
  UserAccountData,
  UserProfile,
  WorkspaceMenu,
} from './types';
import {
  TelegramInboxItem,
  clearServerSession,
  dismissTelegramInboxItem,
  establishServerSession,
  fetchTelegramBotStatus,
  fetchTelegramInbox,
  pushTelegramCatalogContext,
  restorePairedTelegramChats,
  updateTelegramInboxStatus,
} from './utils/telegramBotApi';
import {
  DEFAULT_TAX_RATE_PCT,
  canEditInvoiceDate,
  canEditPaymentDate,
  compareRecordsByContractDateAsc,
  compareRecordsByContractDateDesc,
  computeRecordMetrics,
  computeRenewalInfo,
  computeTaxRatePctFromAmount,
  createDefaultProfile,
  formatCompactMoney,
  formatDateVN,
  formatPeriodLabel,
  formatQtyVN,
  formatVND,
  getDefaultDateInPeriod,
  getRecordOriginMonth,
  getTodayISODate,
  getYearMonth,
  isPeriodLocked,
  isRecordLocked,
  isRecordVisibleInPeriod,
  normalizeEnterpriseTaxInput,
  normalizeUnitHeader,
  parseRecordServices,
  parseTargetMoneyInput,
  parseVNDateInputToISO,
  parseVnIntegerInput,
  rememberContractNumberPattern,
  resolveTaxRatePct,
  shiftYearMonth,
  suggestNextContractNumber,
} from './utils/formatters';
import type { ParsedEInvoiceData } from './utils/invoiceParser';

function LazyViewFallback() {
  return (
    <div className="flex-1 flex items-center justify-center py-16">
      <div className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-white border border-slate-200 shadow-xs text-xs font-semibold text-slate-600">
        <Loader2 className="w-4 h-4 animate-spin text-[#005aab]" />
        <span>Đang tải phân hệ...</span>
      </div>
    </div>
  );
}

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

function resolveMonthlyTargetValue(cloudVal?: number, ownerKey?: string): number {
  if (typeof cloudVal === 'number' && Number.isFinite(cloudVal) && cloudVal > 0) {
    return Math.round(cloudVal);
  }
  const owner = (ownerKey || 'default').trim().toLowerCase() || 'default';
  const localStore = getLocalUsersStore();
  const cachedCloud = localStore[owner]?.monthlyTarget;
  if (typeof cachedCloud === 'number' && Number.isFinite(cachedCloud) && cachedCloud > 0) {
    return Math.round(cachedCloud);
  }
  const perUser = Number(safeStorage.getItem(`vnpt_rev_target_v1_${owner}`));
  if (Number.isFinite(perUser) && perUser > 0) return Math.round(perUser);
  const def = Number(safeStorage.getItem('vnpt_rev_target_v1_default'));
  if (Number.isFinite(def) && def > 0) return Math.round(def);
  return 30_000_000;
}

interface InlineTextCellProps {
  value: string;
  placeholder: string;
  maxLength?: number;
  disabled?: boolean;
  title?: string;
  className?: string;
  onCommit: (nextVal: string) => void;
  onDoubleClick?: () => string | void;
}

const InlineTextCell: React.FC<InlineTextCellProps> = ({
  value,
  placeholder,
  maxLength,
  disabled,
  title,
  className = '',
  onCommit,
  onDoubleClick,
}) => {
  const [draft, setDraft] = useState(value);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(value);
    }
  }, [value]);

  const handleBlur = () => {
    isFocusedRef.current = false;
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
      title={title}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onChange={(e) => setDraft(e.target.value)}
      onDoubleClick={(e) => {
        if (disabled || !onDoubleClick) return;
        e.preventDefault();
        e.stopPropagation();
        const nextDraft = onDoubleClick();
        if (typeof nextDraft === 'string') {
          setDraft(nextDraft);
        }
      }}
      onBlur={handleBlur}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLInputElement).blur();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          setDraft(value);
          isFocusedRef.current = false;
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      className={className}
    />
  );
};

interface InlineDateQuickCellProps {
  isoValue: string;
  placeholder?: string;
  disabled?: boolean;
  title?: string;
  inputClassName?: string;
  onCommit: (nextVal: string) => void;
  onQuickToday?: () => string | void;
}

const InlineDateQuickCell: React.FC<InlineDateQuickCellProps> = ({
  isoValue,
  placeholder = 'dd/mm/yyyy',
  disabled,
  title,
  inputClassName = '',
  onCommit,
  onQuickToday,
}) => {
  const formatted = isoValue ? formatDateVN(isoValue) : '';
  const [draft, setDraft] = useState(formatted);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(formatted);
    }
  }, [formatted]);

  const handleBlur = () => {
    isFocusedRef.current = false;
    if (draft !== formatted) {
      onCommit(draft);
    }
  };

  return (
    <div className="relative flex items-center w-full">
      <input
        type="text"
        inputMode="numeric"
        value={draft}
        placeholder={placeholder}
        maxLength={10}
        disabled={disabled}
        title={title}
        onFocus={() => {
          isFocusedRef.current = true;
        }}
        onChange={(e) => setDraft(e.target.value)}
        onDoubleClick={(e) => {
          if (disabled || !onQuickToday) return;
          e.preventDefault();
          e.stopPropagation();
          const next = onQuickToday();
          if (typeof next === 'string') setDraft(next);
        }}
        onBlur={handleBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setDraft(formatted);
            isFocusedRef.current = false;
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        className={`${inputClassName} pr-5`}
      />
      {!disabled && (
        <label
          title="Chọn ngày trực tiếp trên lịch"
          onClick={(e) => e.stopPropagation()}
          className="absolute right-1 top-1/2 -translate-y-1/2 text-slate-400 hover:text-[#005aab] cursor-pointer p-0.5 flex items-center justify-center"
        >
          <Calendar className="w-3 h-3" />
          <input
            type="date"
            tabIndex={-1}
            value={isoValue || ''}
            onChange={(e) => {
              const iso = e.target.value;
              setDraft(iso ? formatDateVN(iso) : '');
              onCommit(iso);
            }}
            className="sr-only"
          />
        </label>
      )}
    </div>
  );
};

interface InlineNumberCellProps {
  value: number;
  disabled?: boolean;
  min?: number;
  max?: number;
  step?: number | string;
  formatThousands?: boolean;
  allowEmptyClear?: boolean;
  title?: string;
  className?: string;
  onCommit: (nextVal: string) => void;
}

const InlineNumberCell: React.FC<InlineNumberCellProps> = ({
  value,
  disabled,
  min = 0,
  max = 100,
  step = '0.5',
  formatThousands = false,
  allowEmptyClear = false,
  title,
  className = '',
  onCommit,
}) => {
  const [draft, setDraft] = useState(
    formatThousands ? formatQtyVN(value) : String(value)
  );
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(formatThousands ? formatQtyVN(value) : String(value));
    }
  }, [value, formatThousands]);

  return (
    <input
      type={formatThousands ? 'text' : 'number'}
      inputMode={formatThousands ? 'numeric' : undefined}
      step={formatThousands ? undefined : step}
      min={formatThousands ? undefined : min}
      max={formatThousands ? undefined : max}
      title={title}
      value={draft}
      disabled={disabled}
      onFocus={(e) => {
        isFocusedRef.current = true;
        if (formatThousands) {
          e.currentTarget.select();
        }
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        isFocusedRef.current = false;
        if (formatThousands) {
          if (allowEmptyClear && draft.trim() === '') {
            setDraft(formatQtyVN(value));
            onCommit('');
            return;
          }
          const parsed = parseVnIntegerInput(draft, -1, 0);
          if (parsed < min) {
            setDraft(formatQtyVN(value));
            if (draft.trim() !== '' && draft.trim() !== formatQtyVN(value)) {
              onCommit(draft);
            }
          } else {
            setDraft(formatQtyVN(parsed));
            if (parsed !== value) {
              onCommit(String(parsed));
            }
          }
        } else {
          if (draft.trim() === '') {
            setDraft(String(value));
            return;
          }
          if (draft !== String(value)) {
            onCommit(draft);
          }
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
  const [forcePasswordReason, setForcePasswordReason] = useState('');
  const [currentSessionStartedAt, setCurrentSessionStartedAt] = useState<string | null>(null);
  const [idleLogoutNotice, setIdleLogoutNotice] = useState('');
  const [isRestoringSession, setIsRestoringSession] = useState(() =>
    Boolean(safeStorage.getItem(SESSION_STORAGE_KEY))
  );

  // Admin Member Inspection State
  const [viewedMemberUsername, setViewedMemberUsername] = useState('');
  const [viewedMemberDisplayName, setViewedMemberDisplayName] = useState('');
  const [viewedMemberProfile, setViewedMemberProfile] = useState<UserProfile>(() =>
    createDefaultProfile()
  );

  // Workspace Data
  const [records, setRecords] = useState<ContractRecord[]>([]);
  const [trashedRecords, setTrashedRecords] = useState<TrashedContractRecord[]>([]);
  const [savedCustomers, setSavedCustomers] = useState<SavedCustomerEntry[]>([]);
  const [services, setServices] = useState<string[]>([...DEFAULT_SERVICES]);
  const [docStatuses, setDocStatuses] = useState<string[]>([...DEFAULT_DOC_STATUSES]);
  const [lockedPeriods, setLockedPeriods] = useState<Record<string, boolean>>({});
  const [googleClientId, setGoogleClientId] = useState('');
  const [pairedTelegramChats, setPairedTelegramChats] = useState<PairedTelegramChatEntry[]>([]);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'saved' | 'saving' | 'local-only'>('saved');

  // UI Preferences
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    safeStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  );
  const [accentTheme, setAccentTheme] = useState<AccentTheme>(() => {
    const saved = safeStorage.getItem(ACCENT_THEME_STORAGE_KEY);
    if (saved === 'vnpt' || saved === 'slate' || saved === 'emerald' || saved === 'indigo') {
      return saved;
    }
    return 'vnpt';
  });
  const [accentPickerOpen, setAccentPickerOpen] = useState(false);
  const accentPickerRef = useRef<HTMLDivElement>(null);
  const [zenTableMode, setZenTableMode] = useState(false);
  const [rowContextMenu, setRowContextMenu] = useState<RowContextMenuState | null>(null);
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    const saved = safeStorage.getItem(DISPLAY_MODE_STORAGE_KEY);
    if (saved === 'card' || saved === 'table') return saved;
    return typeof window !== 'undefined' && window.innerWidth < 768 ? 'card' : 'table';
  });
  const [contractDateSortOrder, setContractDateSortOrder] = useState<'asc' | 'desc'>(() =>
    safeStorage.getItem(CONTRACT_DATE_SORT_STORAGE_KEY) === 'desc' ? 'desc' : 'asc'
  );
  const [kpiVisibleIds, setKpiVisibleIds] = useState<KpiMetricId[]>(() => {
    const validIds = new Set<KpiMetricId>(KPI_METRICS_CONFIG.map((m) => m.id));
    try {
      const raw = JSON.parse(safeStorage.getItem(KPI_VISIBLE_STORAGE_KEY) || 'null');
      if (Array.isArray(raw)) {
        const cleaned = Array.from(new Set(raw)).filter((id): id is KpiMetricId =>
          validIds.has(id as KpiMetricId)
        );
        if (cleaned.length > 0) return cleaned;
      }
    } catch {
      // fallback to defaults
    }
    return KPI_METRICS_CONFIG.filter((m) => m.defaultVisible).map((m) => m.id);
  });
  const [compactFocusMode, setCompactFocusMode] = useState<boolean>(
    () => safeStorage.getItem(COMPACT_FOCUS_MODE_STORAGE_KEY) !== 'false'
  );
  const [isKpiCollapsed, setIsKpiCollapsed] = useState<boolean>(
    () => safeStorage.getItem(KPI_COLLAPSED_STORAGE_KEY) !== 'false'
  );
  const [dashboardChartsOpen, setDashboardChartsOpen] = useState<boolean>(
    () => safeStorage.getItem(DASHBOARD_CHARTS_OPEN_KEY) === 'true'
  );
  const [autoOpenCameraInModal, setAutoOpenCameraInModal] = useState(false);
  const [flashedKpiId, setFlashedKpiId] = useState<KpiMetricId | null>(null);
  const kpiFlashTimerRef = useRef<number | null>(null);
  const [expandedCardIds, setExpandedCardIds] = useState<Record<string, boolean>>({});
  const [todayFocusCollapsed, setTodayFocusCollapsed] = useState<boolean>(
    () => safeStorage.getItem('vnpt_today_focus_collapsed_v2') !== 'false'
  );

  const toggleCompactFocusMode = useCallback(() => {
    setCompactFocusMode((prev) => {
      const next = !prev;
      safeStorage.setItem(COMPACT_FOCUS_MODE_STORAGE_KEY, String(next));
      if (next) {
        setIsKpiCollapsed(true);
        safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, 'true');
        setDashboardChartsOpen(false);
        safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, 'false');
      }
      return next;
    });
  }, []);

  const customerPhoneLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const sc of savedCustomers) {
      const phone = String(sc.customerPhone || '').trim();
      if (!phone) continue;
      if (sc.taxId) map.set(`tax:${sc.taxId.trim().toLowerCase()}`, phone);
      if (sc.customerName) map.set(`name:${sc.customerName.trim().toLowerCase()}`, phone);
    }
    for (const r of records) {
      const phone = String(r.customerPhone || r.handoverContactPhone || '').trim();
      if (!phone) continue;
      if (r.taxId && !map.has(`tax:${r.taxId.trim().toLowerCase()}`)) {
        map.set(`tax:${r.taxId.trim().toLowerCase()}`, phone);
      }
      if (r.customerName && !map.has(`name:${r.customerName.trim().toLowerCase()}`)) {
        map.set(`name:${r.customerName.trim().toLowerCase()}`, phone);
      }
    }
    return map;
  }, [savedCustomers, records]);

  const resolveCustomerPhone = useCallback(
    (rec: ContractRecord): string => {
      const direct = String(rec.customerPhone || rec.handoverContactPhone || '').trim();
      if (direct) return direct;
      if (rec.taxId) {
        const byTax = customerPhoneLookup.get(`tax:${rec.taxId.trim().toLowerCase()}`);
        if (byTax) return byTax;
      }
      if (rec.customerName) {
        const byName = customerPhoneLookup.get(`name:${rec.customerName.trim().toLowerCase()}`);
        if (byName) return byName;
      }
      return '';
    },
    [customerPhoneLookup]
  );

  // Filters
  const [selectedPeriod, setSelectedPeriod] = useState<string>(() => {
    const saved = safeStorage.getItem('vnpt_selected_period_v1');
    if (saved === 'ALL' || (saved && /^\d{4}-\d{2}$/.test(saved))) {
      return saved;
    }
    return getTodayISODate().slice(0, 7);
  });
  const [filterCarryOverOnly, setFilterCarryOverOnly] = useState(false);
  const [filterKeyword, setFilterKeyword] = useState('');
  const [filterService, setFilterService] = useState('ALL');
  const [filterDocStatus, setFilterDocStatus] = useState('ALL');
  const [filterInvoiceStatus, setFilterInvoiceStatus] = useState('ALL');
  const [filterPaymentStatus, setFilterPaymentStatus] = useState('ALL');
  const [filterRenewalStatus, setFilterRenewalStatus] = useState('ALL');

  const handleSelectPeriod = useCallback((ym: string) => {
    const normalized = ym === 'ALL' || /^\d{4}-\d{2}$/.test(ym) ? ym : 'ALL';
    setSelectedPeriod(normalized);
    safeStorage.setItem('vnpt_selected_period_v1', normalized);
    if (normalized === 'ALL') {
      setFilterCarryOverOnly(false);
    }
  }, []);

  // Popovers & Drawer
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [detailRecordId, setDetailRecordId] = useState<string | null>(null);
  const [monthlyTarget, setMonthlyTarget] = useState<number>(() =>
    resolveMonthlyTargetValue(undefined, 'default')
  );
  const [dashboardTargetEditOpen, setDashboardTargetEditOpen] = useState(false);
  const [dashboardTargetDraft, setDashboardTargetDraft] = useState('');
  const [adminPortalTab, setAdminPortalTab] = useState<AdminPortalTab>('members');
  const [serverSessionReady, setServerSessionReady] = useState(false);
  const activeUserPasswordRef = useRef<string>('');
  const [allSubAccountChatbotItems, setAllSubAccountChatbotItems] = useState<TelegramInboxItem[]>([]);
  const [chatbotContractsModalOpen, setChatbotContractsModalOpen] = useState(false);
  const [chatbotContractsLoading, setChatbotContractsLoading] = useState(false);
  const routedPersonalContracts = useMemo(
    () => allSubAccountChatbotItems.filter((it) => it.status === 'NEW'),
    [allSubAccountChatbotItems]
  );
  const [routedContractBusyId, setRoutedContractBusyId] = useState('');
  const [inProgressRoutedIds, setInProgressRoutedIds] = useState<Record<string, string>>({});
  const [rejectingContractId, setRejectingContractId] = useState('');
  const [rejectReasonDraft, setRejectReasonDraft] = useState('');
  const [workspaceMenu, setWorkspaceMenu] = useState<WorkspaceMenu>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      if (p.get('tab') === 'ai' || p.get('aiTab')) {
        return 'aiAssistant';
      }
    } catch {
      // ignore URL parse error
    }
    return 'records';
  });
  const [aiHubInitialTab, setAiHubInitialTab] = useState<AiHubTab>(() => {
    try {
      const p = new URLSearchParams(window.location.search);
      const aiTab = p.get('aiTab');
      if (aiTab === 'telegram') return 'telegram';
      if (
        aiTab === 'zalo' ||
        aiTab === 'templateBuilder' ||
        aiTab === 'taxCheck' ||
        aiTab === 'industryProposal' ||
        aiTab === 'rfqChecklist' ||
        aiTab === 'quoteAdvisor' ||
        aiTab === 'outreach' ||
        aiTab === 'reconcile' ||
        aiTab === 'audit' ||
        aiTab === 'qa' ||
        aiTab === 'kpiPlan' ||
        aiTab === 'importDoc'
      ) {
        return aiTab;
      }
    } catch {
      // ignore URL parse error
    }
    return 'zalo';
  });
  const [initialTelegramItemId] = useState<string>(() => {
    try {
      return new URLSearchParams(window.location.search).get('tgItem') || '';
    } catch {
      return '';
    }
  });
  const [aiHubTabRequestKey, setAiHubTabRequestKey] = useState(0);
  const [quotes, setQuotes] = useState<QuoteTemplateMeta[]>([]);
  const [quotesLoading, setQuotesLoading] = useState(false);
  const [generatedContracts, setGeneratedContracts] = useState<GeneratedContractMeta[]>([]);
  const [generatedContractsLoading, setGeneratedContractsLoading] = useState(false);
  const [wordTemplates, setWordTemplates] = useState<CustomWordTemplateMeta[]>([]);
  const [wordTemplatesLoading, setWordTemplatesLoading] = useState(false);
  const contractWordTemplatesCount = useMemo(
    () => wordTemplates.filter((t) => t.docKind !== 'DRAFT_INVOICE').length,
    [wordTemplates]
  );
  const draftInvoiceTemplatesCount = useMemo(
    () => wordTemplates.filter((t) => t.docKind === 'DRAFT_INVOICE').length,
    [wordTemplates]
  );
  const [kpiCustomizeOpen, setKpiCustomizeOpen] = useState(false);
  const [filterPopoverOpen, setFilterPopoverOpen] = useState(false);
  const [contractMenuOpen, setContractMenuOpen] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [driveConnected, setDriveConnected] = useState<boolean>(false);
  const [driveUserEmail, setDriveUserEmail] = useState<string>('');
  const [driveLinkedEmail, setDriveLinkedEmail] = useState<string>('');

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
  const [adminMembersModalState, setAdminMembersModalState] = useState<{
    open: boolean;
    tab: 'active' | 'teamStats';
  }>({ open: false, tab: 'active' });
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [excelExportModalOpen, setExcelExportModalOpen] = useState(false);
  const [contractRegistryModalOpen, setContractRegistryModalOpen] = useState(false);
  const [trashModalOpen, setTrashModalOpen] = useState(false);
  const [qrRecord, setQrRecord] = useState<ContractRecord | null>(null);
  const [noticeRecord, setNoticeRecord] = useState<ContractRecord | null>(null);
  const [wordExportRecord, setWordExportRecord] = useState<ContractRecord | null>(null);
  const [attachmentRecord, setAttachmentRecord] = useState<ContractRecord | null>(null);
  const [customerDirModalOpen, setCustomerDirModalOpen] = useState(false);
  const [customer360Target, setCustomer360Target] = useState<Customer360Target | null>(null);
  const [preCloseAuditOpen, setPreCloseAuditOpen] = useState(false);
  const [digitalCardModalOpen, setDigitalCardModalOpen] = useState(false);
  const [quickVatCalcOpen, setQuickVatCalcOpen] = useState(false);
  const [backupSnapshotModalOpen, setBackupSnapshotModalOpen] = useState(false);
  const [authorModalOpen, setAuthorModalOpen] = useState(false);
  const [prefillCustomerForModal, setPrefillCustomerForModal] =
    useState<CustomerDirectoryItem | null>(null);
  const [prefillInvoiceForModal, setPrefillInvoiceForModal] =
    useState<ParsedEInvoiceData | null>(null);
  const [prefillDraftForModal, setPrefillDraftForModal] =
    useState<DraftConversionPrefill | null>(null);
  const [prefillQuoteForModal, setPrefillQuoteForModal] =
    useState<QuoteConversionPrefill | null>(null);
  const [quickInvoiceParsing, setQuickInvoiceParsing] = useState(false);

  // Confirm Dialog & Toasts
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    mode?: 'confirm' | 'info';
    onConfirm: (() => Promise<void> | void) | null;
  }>({ open: false, title: '', message: '', mode: 'confirm', onConfirm: null });
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Refs for outside click & file input
  const kpiCustomizeWrapperRef = useRef<HTMLDivElement>(null);
  const dashboardTargetPopoverRef = useRef<HTMLDivElement>(null);
  const filterWrapperRef = useRef<HTMLDivElement>(null);
  const contractMenuRef = useRef<HTMLDivElement>(null);
  const toolsMenuRef = useRef<HTMLDivElement>(null);
  const mobileContractMenuRef = useRef<HTMLDivElement>(null);
  const mobileToolsMenuRef = useRef<HTMLDivElement>(null);
  const mobileFilterTriggerRef = useRef<HTMLButtonElement>(null);
  const excelImportInputRef = useRef<HTMLInputElement>(null);
  const quickInvoiceInputRef = useRef<HTMLInputElement>(null);
  const cloudWriteCountRef = useRef(0);
  const missedRemoteSnapshotRef = useRef(false);
  const lastAutoSyncAtRef = useRef(0);
  const lastActivityAtRef = useRef(Date.now());
  const lastSttTapRef = useRef<{ id: string; time: number } | null>(null);
  const lastContractDateHeaderTapRef = useRef(0);
  const tableScrollRef = useRef<HTMLDivElement>(null);
  const isEditingModalOpen =
    recordModalOpen ||
    profileModalState.open ||
    customOptionModalType !== null ||
    customerDirModalOpen ||
    changePwdModalState.open ||
    attachmentRecord !== null ||
    detailRecordId !== null ||
    driveModalOpen;
  const isEditingModalOpenRef = useRef(isEditingModalOpen);

  useEffect(() => {
    isEditingModalOpenRef.current = isEditingModalOpen;
  }, [isEditingModalOpen]);

  const isUserEditingInProgress = useCallback(() => {
    if (isEditingModalOpenRef.current) return true;
    if (typeof document === 'undefined') return false;
    const activeEl = document.activeElement;
    if (!activeEl) return false;
    const tag = activeEl.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    return (activeEl as HTMLElement).isContentEditable === true;
  }, []);

  // Latest state ref for unload & persistence
  const latestWorkspaceRef = useRef({
    activeUsername,
    activeProfileName,
    activeUserProfile,
    isAdminUser,
    viewedMemberUsername,
    viewedMemberDisplayName,
    viewedMemberProfile,
    records,
    trashedRecords,
    savedCustomers,
    services,
    docStatuses,
    lockedPeriods,
    monthlyTarget,
    googleClientId,
    pairedTelegramChats,
  });

  useEffect(() => {
    latestWorkspaceRef.current = {
      activeUsername,
      activeProfileName,
      activeUserProfile,
      isAdminUser,
      viewedMemberUsername,
      viewedMemberDisplayName,
      viewedMemberProfile,
      records,
      trashedRecords,
      savedCustomers,
      services,
      docStatuses,
      lockedPeriods,
      monthlyTarget,
      googleClientId,
      pairedTelegramChats,
    };
  }, [
    activeUsername,
    activeProfileName,
    activeUserProfile,
    isAdminUser,
    viewedMemberUsername,
    viewedMemberDisplayName,
    viewedMemberProfile,
    records,
    trashedRecords,
    savedCustomers,
    services,
    docStatuses,
    lockedPeriods,
    monthlyTarget,
    googleClientId,
    pairedTelegramChats,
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
      setConfirmState({ open: true, title, message, mode: 'confirm', onConfirm: onOk });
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

  // Sync curated accent theme attribute on html
  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentTheme);
    safeStorage.setItem(ACCENT_THEME_STORAGE_KEY, accentTheme);
  }, [accentTheme]);

  const refreshDriveStatus = useCallback(() => {
    void loadGoogleDriveSafe().then((gd) => {
      if (!gd) return;
      const connected = gd.isDriveConnected();
      const user = gd.getCurrentDriveUser();
      const linked = gd.getLinkedDriveEmail();
      setDriveConnected(connected);
      setDriveUserEmail(user?.email || linked || '');
      setDriveLinkedEmail(linked);
    });
  }, []);

  useEffect(() => {
    if (!activeUsername) return;
    let cancelled = false;
    let unsub: (() => void) | null = null;
    const initTimer = window.setTimeout(() => {
      void loadGoogleDriveSafe().then(async (gd) => {
        if (cancelled || !gd) return;
        refreshDriveStatus();
        unsub = gd.initDriveAuth(
          (user, _token, email) => {
            const resolved = user?.email || email || gd.getLinkedDriveEmail();
            setDriveConnected(true);
            setDriveUserEmail(resolved);
            setDriveLinkedEmail(resolved);
          },
          (user, linked) => {
            const resolved = user?.email || linked || gd.getLinkedDriveEmail();
            setDriveConnected(false);
            setDriveUserEmail(resolved);
            setDriveLinkedEmail(resolved);
          }
        );
        await gd.syncDriveConfigFromCloud().catch(() => {});
        if (!cancelled) refreshDriveStatus();
      });
    }, 4500);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      unsub?.();
    };
  }, [activeUsername, refreshDriveStatus]);

  // Outside click & Escape handler for popovers and header dropdowns
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (kpiCustomizeWrapperRef.current && !kpiCustomizeWrapperRef.current.contains(target)) {
        setKpiCustomizeOpen(false);
      }
      if (
        dashboardTargetPopoverRef.current &&
        !dashboardTargetPopoverRef.current.contains(target)
      ) {
        setDashboardTargetEditOpen(false);
      }
      if (
        filterWrapperRef.current &&
        !filterWrapperRef.current.contains(target) &&
        (!mobileFilterTriggerRef.current || !mobileFilterTriggerRef.current.contains(target))
      ) {
        setFilterPopoverOpen(false);
      }
      if (
        (!contractMenuRef.current || !contractMenuRef.current.contains(target)) &&
        (!mobileContractMenuRef.current || !mobileContractMenuRef.current.contains(target))
      ) {
        setContractMenuOpen(false);
      }
      if (
        (!toolsMenuRef.current || !toolsMenuRef.current.contains(target)) &&
        (!mobileToolsMenuRef.current || !mobileToolsMenuRef.current.contains(target))
      ) {
        setToolsMenuOpen(false);
      }
      if (accentPickerRef.current && !accentPickerRef.current.contains(target)) {
        setAccentPickerOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setContractMenuOpen(false);
        setToolsMenuOpen(false);
        setDashboardTargetEditOpen(false);
        setAccentPickerOpen(false);
        setRowContextMenu(null);
        setZenTableMode(false);
      }
    };
    let scrollRafId = 0;
    let lastHeaderScrolled = false;
    const syncHeaderScroll = () => {
      scrollRafId = 0;
      const isScrolled = window.scrollY > 8;
      if (isScrolled !== lastHeaderScrolled) {
        lastHeaderScrolled = isScrolled;
        headerRef.current?.classList.toggle('is-scrolled', isScrolled);
      }
    };
    const handleScroll = () => {
      if (!scrollRafId) {
        scrollRafId = window.requestAnimationFrame(syncHeaderScroll);
      }
    };
    document.addEventListener('click', handleOutsideClick);
    document.addEventListener('keydown', handleEsc);
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      if (scrollRafId) window.cancelAnimationFrame(scrollRafId);
      document.removeEventListener('click', handleOutsideClick);
      document.removeEventListener('keydown', handleEsc);
      window.removeEventListener('scroll', handleScroll);
    };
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
      savedCustomers: cur.savedCustomers,
      services: cur.services,
      docStatuses: cur.docStatuses,
      lockedPeriods: cur.lockedPeriods,
      ...(cur.monthlyTarget > 0 ? { monthlyTarget: cur.monthlyTarget } : {}),
      googleClientId: cur.googleClientId,
      pairedTelegramChats: cur.pairedTelegramChats,
      updatedAt: new Date().toISOString(),
    };
    setLocalUsersStore(store);
  }, []);

  const flushOnUnloadOrHide = useCallback(() => {
    persistLocalSnapshot();
    const cur = latestWorkspaceRef.current;
    const targetUser =
      cur.isAdminUser && cur.viewedMemberUsername ? cur.viewedMemberUsername : cur.activeUsername;
    if (targetUser && hasPendingWorkspaceMutations(targetUser)) {
      void flushPendingWorkspaceMutations(targetUser);
    }
  }, [persistLocalSnapshot]);

  useEffect(() => {
    const onBeforeUnload = () => flushOnUnloadOrHide();
    const onPageHide = () => flushOnUnloadOrHide();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flushOnUnloadOrHide();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [flushOnUnloadOrHide]);

  const performLogout = useCallback((notice?: string) => {
    setSidebarOpen(false);
    setCommandPaletteOpen(false);
    setDetailRecordId(null);
    setRecordModalOpen(false);
    setEditingRecord(null);
    setRenewalModalOpen(false);
    setDebtModalOpen(false);
    setPayslipModalOpen(false);
    setProfileModalState({ open: false, focus: 'personal' });
    setChangePwdModalState({ open: false, forced: false });
    setAdminMembersModalState({ open: false, tab: 'active' });
    setDriveModalOpen(false);
    setTrashModalOpen(false);
    setQrRecord(null);
    setNoticeRecord(null);
    setWordExportRecord(null);
    setAttachmentRecord(null);
    setCustomerDirModalOpen(false);
    setCustomer360Target(null);
    setPreCloseAuditOpen(false);
    setDigitalCardModalOpen(false);
    setQuickVatCalcOpen(false);
    setBackupSnapshotModalOpen(false);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillDraftForModal(null);
    setPrefillQuoteForModal(null);
    setActiveUsername('');
    setActiveProfileName('');
    setActiveUserProfile(createDefaultProfile());
    setViewedMemberUsername('');
    setViewedMemberDisplayName('');
    setViewedMemberProfile(createDefaultProfile());
    setRecords([]);
    setTrashedRecords([]);
    setSavedCustomers([]);
    setPairedTelegramChats([]);
    setAllSubAccountChatbotItems([]);
    setChatbotContractsModalOpen(false);
    setInProgressRoutedIds({});
    setRejectingContractId('');
    setRejectReasonDraft('');
    setServerSessionReady(false);
    activeUserPasswordRef.current = '';
    clearServerSession();
    telegramReconciledKeyRef.current = '';
    setQuotes([]);
    setGeneratedContracts([]);
    setWordTemplates([]);
    setWorkspaceMenu('records');
    setIsAdminUser(false);
    setMustChangePassword(false);
    setForcePasswordReason('');
    setCurrentSessionStartedAt(null);
    safeStorage.removeItem(SESSION_STORAGE_KEY);
    safeStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
    if (notice) {
      setIdleLogoutNotice(notice);
    }
  }, []);

  const handleLogout = useCallback(() => {
    flushOnUnloadOrHide();
    const cur = latestWorkspaceRef.current;
    if (cur.activeUsername) {
      void appendAuditLog(cur.activeUsername, {
        actorUsername: cur.activeUsername,
        actorDisplayName: cur.activeProfileName || cur.activeUsername,
        targetUsername: cur.activeUsername,
        targetDisplayName: cur.activeProfileName || cur.activeUsername,
        category: 'security',
        action: 'Đăng xuất hệ thống',
        summary: 'Người dùng chủ động đăng xuất khỏi phiên làm việc',
      });
    }
    setIdleLogoutNotice('');
    performLogout();
  }, [flushOnUnloadOrHide, performLogout]);

  const applyRemoteUserData = useCallback(
    (
      remoteData: UserAccountData,
      expectedUsername: string,
      options: { notifyOnChange?: boolean } = {}
    ) => {
      const cur = latestWorkspaceRef.current;
      const currentlyViewingMember = Boolean(cur.isAdminUser && cur.viewedMemberUsername);
      const currentTarget = currentlyViewingMember
        ? cur.viewedMemberUsername
        : cur.activeUsername;
      if (!currentTarget || currentTarget !== expectedUsername) return;

      if (!currentlyViewingMember && remoteData.deletedAt) {
        showToast('Tài khoản này đã bị xóa trên hệ thống.', 'error');
        performLogout();
        return;
      }

      const adminCooldownValid =
        expectedUsername === 'admin' &&
        Boolean(remoteData.lockedUntil) &&
        Date.now() >= new Date(remoteData.lockedUntil!).getTime();
      if (!currentlyViewingMember && remoteData.isLocked && !adminCooldownValid) {
        showToast('Tài khoản này đã bị tạm khóa.', 'error');
        performLogout(
          `Tài khoản đã bị tạm khóa. Liên hệ quản trị viên (${ADMIN_SUPPORT_PHONE}) để reset mật khẩu.`
        );
        return;
      }

      const nextRecords = (Array.isArray(remoteData.records) ? remoteData.records : [])
        .slice()
        .sort(compareRecordsByContractDateAsc);
      const nextTrashedRecords = pruneExpiredTrashItems(remoteData.trashedRecords);
      const nextSavedCustomers = Array.isArray(remoteData.savedCustomers)
        ? remoteData.savedCustomers
        : [];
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
      const nextMonthlyTarget = resolveMonthlyTargetValue(
        remoteData.monthlyTarget,
        expectedUsername
      );
      const nextGoogleClientId = remoteData.googleClientId || '';
      const nextPairedTelegramChats = Array.isArray(remoteData.pairedTelegramChats)
        ? remoteData.pairedTelegramChats
        : [];

      const nextProfileName = remoteData.displayName || expectedUsername;
      const nextProfile = createDefaultProfile({
        displayName: nextProfileName,
        employeeCode: remoteData.employeeCode || '',
        phoneNumber: remoteData.phoneNumber || '',
        jobTitle: remoteData.jobTitle || '',
        workplace: remoteData.workplace || '',
        unitHeader: remoteData.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: remoteData.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: remoteData.approverJobTitle || '',
        approverName: remoteData.approverName || '',
        preparerSignatureDataUrl: remoteData.preparerSignatureDataUrl || '',
        preparerSignatureSigned: Boolean(remoteData.preparerSignatureSigned),
      });

      const curProfileName = currentlyViewingMember
        ? cur.viewedMemberDisplayName || expectedUsername
        : cur.activeProfileName || expectedUsername;
      const curProfile = currentlyViewingMember
        ? cur.viewedMemberProfile
        : cur.activeUserProfile;

      const curSnapshot = JSON.stringify({
        records: cur.records,
        trashedRecords: cur.trashedRecords,
        savedCustomers: cur.savedCustomers,
        services: cur.services,
        docStatuses: cur.docStatuses,
        lockedPeriods: cur.lockedPeriods,
        monthlyTarget: cur.monthlyTarget,
        googleClientId: cur.googleClientId,
        pairedTelegramChats: cur.pairedTelegramChats,
        profileName: curProfileName,
        profile: {
          employeeCode: curProfile.employeeCode,
          phoneNumber: curProfile.phoneNumber,
          jobTitle: curProfile.jobTitle,
          workplace: curProfile.workplace,
          unitHeader: curProfile.unitHeader,
          approverTitle: curProfile.approverTitle,
          approverJobTitle: curProfile.approverJobTitle,
          approverName: curProfile.approverName,
          preparerSignatureDataUrl: curProfile.preparerSignatureDataUrl || '',
          preparerSignatureSigned: Boolean(curProfile.preparerSignatureSigned),
        },
      });
      const nextSnapshot = JSON.stringify({
        records: nextRecords,
        trashedRecords: nextTrashedRecords,
        savedCustomers: nextSavedCustomers,
        services: nextServices,
        docStatuses: nextDocStatuses,
        lockedPeriods: nextLockedPeriods,
        monthlyTarget: nextMonthlyTarget,
        googleClientId: nextGoogleClientId,
        pairedTelegramChats: nextPairedTelegramChats,
        profileName: nextProfileName,
        profile: {
          employeeCode: nextProfile.employeeCode,
          phoneNumber: nextProfile.phoneNumber,
          jobTitle: nextProfile.jobTitle,
          workplace: nextProfile.workplace,
          unitHeader: nextProfile.unitHeader,
          approverTitle: nextProfile.approverTitle,
          approverJobTitle: nextProfile.approverJobTitle,
          approverName: nextProfile.approverName,
          preparerSignatureDataUrl: nextProfile.preparerSignatureDataUrl || '',
          preparerSignatureSigned: Boolean(nextProfile.preparerSignatureSigned),
        },
      });

      const hasChanged = curSnapshot !== nextSnapshot;
      if (hasChanged) {
        setRecords(nextRecords);
        setTrashedRecords(nextTrashedRecords);
        setSavedCustomers(nextSavedCustomers);
        setServices(nextServices);
        setDocStatuses(nextDocStatuses);
        setLockedPeriods(nextLockedPeriods);
        setMonthlyTarget(nextMonthlyTarget);
        safeStorage.setItem(`vnpt_rev_target_v1_${expectedUsername}`, String(nextMonthlyTarget));
        safeStorage.setItem('vnpt_rev_target_v1_default', String(nextMonthlyTarget));
        setGoogleClientId(nextGoogleClientId);
        setPairedTelegramChats(nextPairedTelegramChats);

        if (currentlyViewingMember) {
          setViewedMemberDisplayName(nextProfileName);
          setViewedMemberProfile(nextProfile);
        } else {
          setActiveProfileName(nextProfileName);
          setActiveUserProfile(nextProfile);
        }
      }

      if (!hasPendingWorkspaceMutations(expectedUsername)) {
        setAutoSaveStatus('saved');
      }
    },
    [performLogout, showToast]
  );

  const syncTargetFromCloud = useCallback(
    async (usernameToSync: string, notifyOnChange = true) => {
      if (!usernameToSync || cloudWriteCountRef.current > 0) return;
      if (isUserEditingInProgress()) {
        missedRemoteSnapshotRef.current = true;
        return;
      }
      lastAutoSyncAtRef.current = Date.now();
      if (hasPendingWorkspaceMutations(usernameToSync)) {
        const flushed = await flushPendingWorkspaceMutations(usernameToSync);
        if (flushed.cloudSynced && flushed.data) {
          if (isUserEditingInProgress()) {
            missedRemoteSnapshotRef.current = true;
            return;
          }
          applyRemoteUserData(flushed.data, usernameToSync, { notifyOnChange });
          setAutoSaveStatus('saved');
          return;
        }
      }
      const remoteData = await fetchLatestUserFromServer(usernameToSync);
      if (remoteData) {
        if (isUserEditingInProgress()) {
          missedRemoteSnapshotRef.current = true;
          return;
        }
        applyRemoteUserData(remoteData, usernameToSync, { notifyOnChange });
      }
    },
    [applyRemoteUserData, isUserEditingInProgress]
  );

  const executeCloudMutation = useCallback(
    async (mutation: WorkspaceMutation) => {
      const cur = latestWorkspaceRef.current;
      const targetUser =
        cur.isAdminUser && cur.viewedMemberUsername
          ? cur.viewedMemberUsername
          : cur.activeUsername;
      if (!targetUser) return;

      const fallbackName =
        cur.isAdminUser && cur.viewedMemberUsername
          ? cur.viewedMemberDisplayName
          : cur.activeProfileName || targetUser;

      setAutoSaveStatus('saving');
      cloudWriteCountRef.current += 1;
      try {
        const mutationWithActor: WorkspaceMutation = {
          ...mutation,
          auditActor: mutation.auditActor || {
            actorUsername: cur.activeUsername,
            actorDisplayName: cur.activeProfileName || cur.activeUsername,
          },
        };
        const res = await mutateUserWorkspace(targetUser, mutationWithActor, fallbackName);
        if (res.cloudSynced) {
          if (res.data) {
            applyRemoteUserData(res.data, targetUser, { notifyOnChange: false });
          }
          setAutoSaveStatus('saved');
        } else {
          setAutoSaveStatus('local-only');
        }
      } finally {
        cloudWriteCountRef.current = Math.max(0, cloudWriteCountRef.current - 1);
        if (cloudWriteCountRef.current === 0 && missedRemoteSnapshotRef.current) {
          missedRemoteSnapshotRef.current = false;
          void syncTargetFromCloud(targetUser, false);
        }
      }
    },
    [applyRemoteUserData, syncTargetFromCloud]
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

  // Auto-logout after 1 hour of web inactivity (real user events only; synced across tabs)
  useEffect(() => {
    if (!activeUsername) return;

    const IDLE_MSG =
      'Phiên làm việc đã tự động đăng xuất do không thao tác trong 1 giờ. Vui lòng đăng nhập lại.';

    const getEffectiveLastActivity = () => {
      const storedRaw = safeStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
      const storedMs = storedRaw ? Number(storedRaw) : 0;
      if (Number.isFinite(storedMs) && storedMs > lastActivityAtRef.current) {
        lastActivityAtRef.current = storedMs;
      }
      return lastActivityAtRef.current;
    };

    const triggerIdleLogout = () => {
      const cur = latestWorkspaceRef.current;
      if (cur.activeUsername) {
        void appendAuditLog(cur.activeUsername, {
          actorUsername: cur.activeUsername,
          actorDisplayName: cur.activeProfileName || cur.activeUsername,
          targetUsername: cur.activeUsername,
          targetDisplayName: cur.activeProfileName || cur.activeUsername,
          category: 'security',
          action: 'Tự động đăng xuất (1 giờ)',
          summary: 'Hệ thống tự động đăng xuất do không thao tác trong 60 phút',
        });
      }
      persistLocalSnapshot();
      showToast('Đã tự động đăng xuất do không thao tác trong 1 giờ.', 'warning');
      performLogout(IDLE_MSG);
    };

    const checkIdleTimeout = (): boolean => {
      const elapsed = Date.now() - getEffectiveLastActivity();
      if (elapsed >= IDLE_LOGOUT_TIMEOUT_MS) {
        triggerIdleLogout();
        return true;
      }
      return false;
    };

    const markUserActivity = () => {
      const nowMs = Date.now();
      // Fast-path in-memory throttle BEFORE any synchronous localStorage read/write
      if (nowMs - lastActivityAtRef.current < 5000) return;
      if (checkIdleTimeout()) return;
      lastActivityAtRef.current = nowMs;
      safeStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(nowMs));
    };

    const initialStored = Number(safeStorage.getItem(LAST_ACTIVITY_STORAGE_KEY) || 0);
    if (!Number.isFinite(initialStored) || initialStored <= 0) {
      const nowMs = Date.now();
      lastActivityAtRef.current = nowMs;
      safeStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(nowMs));
    } else {
      lastActivityAtRef.current = initialStored;
      if (checkIdleTimeout()) return;
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      checkIdleTimeout();
    };

    const handleStorageSync = (ev: StorageEvent) => {
      if (ev.key === LAST_ACTIVITY_STORAGE_KEY && ev.newValue) {
        const val = Number(ev.newValue);
        if (Number.isFinite(val) && val > lastActivityAtRef.current) {
          lastActivityAtRef.current = val;
        }
      } else if (ev.key === SESSION_STORAGE_KEY && !ev.newValue) {
        performLogout();
      }
    };

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'wheel',
      'mousemove',
    ];
    activityEvents.forEach((evt) =>
      window.addEventListener(evt, markUserActivity, { passive: true })
    );
    window.addEventListener('scroll', markUserActivity, { passive: true, capture: true });
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('storage', handleStorageSync);

    const idleTimer = setInterval(() => {
      checkIdleTimeout();
    }, 15000);

    return () => {
      activityEvents.forEach((evt) => window.removeEventListener(evt, markUserActivity));
      window.removeEventListener('scroll', markUserActivity, true);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('storage', handleStorageSync);
      clearInterval(idleTimer);
    };
  }, [activeUsername, performLogout, persistLocalSnapshot, showToast]);

  const enterWorkspace = useCallback(
    async (userData: UserAccountData) => {
      const uname = userData.username.trim().toLowerCase();
      const adminFlag = uname === 'admin' || userData.role === 'admin';
      const nowIso = new Date().toISOString();
      const prof = createDefaultProfile({
        displayName: userData.displayName || uname,
        employeeCode: userData.employeeCode || '',
        phoneNumber: userData.phoneNumber || '',
        jobTitle: userData.jobTitle || '',
        workplace: userData.workplace || '',
        unitHeader: userData.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: userData.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: userData.approverJobTitle || '',
        approverName: userData.approverName || '',
        preparerSignatureDataUrl: userData.preparerSignatureDataUrl || '',
        preparerSignatureSigned: Boolean(userData.preparerSignatureSigned),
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

      const isAdminDefault = uname === 'admin' && String(userData.password || '') === 'admin123';
      const forcePwd = isAdminDefault || Boolean(userData.mustChangePassword);
      const pwdReason = isAdminDefault
        ? 'admin_default'
        : userData.passwordResetReason || (userData.mustChangePassword ? 'forgot_password' : '');
      setMustChangePassword(forcePwd);
      setForcePasswordReason(pwdReason);

      setRecords(sortedRecs);
      setTrashedRecords(validTrash);
      setSavedCustomers(Array.isArray(userData.savedCustomers) ? userData.savedCustomers : []);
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
      const resolvedTarget = resolveMonthlyTargetValue(userData.monthlyTarget, uname);
      setMonthlyTarget(resolvedTarget);
      safeStorage.setItem(`vnpt_rev_target_v1_${uname}`, String(resolvedTarget));
      safeStorage.setItem('vnpt_rev_target_v1_default', String(resolvedTarget));
      setGoogleClientId(userData.googleClientId || '');
      const initialPairedChats =
        adminFlag && Array.isArray(userData.pairedTelegramChats)
          ? userData.pairedTelegramChats
          : [];
      setPairedTelegramChats(initialPairedChats);

      const rawUserPassword = String(userData.password || '');
      activeUserPasswordRef.current = rawUserPassword;
      const serverSess = await establishServerSession(uname, rawUserPassword);
      setServerSessionReady(serverSess.ok);

      if (adminFlag && serverSess.ok && initialPairedChats.length > 0) {
        void restorePairedTelegramChats(initialPairedChats, uname).catch(() => undefined);
      }
      if (!adminFlag) {
        setAiHubInitialTab((cur) => (cur === 'telegram' ? 'zalo' : cur));
      }
      setSelectedPeriod('ALL');
      setIdleLogoutNotice('');

      const activityNowMs = Date.now();
      lastActivityAtRef.current = activityNowMs;
      safeStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(activityNowMs));
      safeStorage.setItem(
        SESSION_STORAGE_KEY,
        JSON.stringify({ username: uname, displayName: userData.displayName || uname })
      );

      if (hasPendingWorkspaceMutations(uname)) {
        const flushed = await flushPendingWorkspaceMutations(uname);
        if (flushed.cloudSynced) {
          setAutoSaveStatus('saved');
          if (flushed.data) {
            const flushedRecs = (Array.isArray(flushed.data.records) ? flushed.data.records : [])
              .slice()
              .sort(compareRecordsByContractDateAsc);
            setRecords(flushedRecs);
            setTrashedRecords(pruneExpiredTrashItems(flushed.data.trashedRecords));
            setSavedCustomers(
              Array.isArray(flushed.data.savedCustomers) ? flushed.data.savedCustomers : []
            );
          }
        } else {
          setAutoSaveStatus('local-only');
        }
      }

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
      try {
        await ensureDefaultAdminAccount();
        await ensureAuthSignedIn();
        const rawSession = safeStorage.getItem(SESSION_STORAGE_KEY);
        if (!rawSession) return;

        const rawLastAct = safeStorage.getItem(LAST_ACTIVITY_STORAGE_KEY);
        if (rawLastAct) {
          const lastActMs = Number(rawLastAct);
          if (Number.isFinite(lastActMs) && Date.now() - lastActMs >= IDLE_LOGOUT_TIMEOUT_MS) {
            safeStorage.removeItem(SESSION_STORAGE_KEY);
            safeStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
            setIdleLogoutNotice(
              'Phiên làm việc đã tự động đăng xuất do không thao tác trong 1 giờ. Vui lòng đăng nhập lại.'
            );
            return;
          }
        }

        try {
          const session = JSON.parse(rawSession) as { username?: string };
          const uname = String(session?.username || '')
            .trim()
            .toLowerCase();
          if (!uname) return;
          const userData = await fetchUserByUsername(uname);
          const adminCooldownExpired =
            uname === 'admin' &&
            Boolean(userData?.isLocked) &&
            Boolean(userData?.lockedUntil) &&
            Date.now() >= new Date(userData!.lockedUntil!).getTime();

          if (userData && !userData.deletedAt && (!userData.isLocked || adminCooldownExpired)) {
            await enterWorkspace(userData);
          } else {
            safeStorage.removeItem(SESSION_STORAGE_KEY);
            safeStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
            if (userData?.isLocked && !adminCooldownExpired) {
              setIdleLogoutNotice(
                `Tài khoản đã bị tạm khóa. Liên hệ quản trị viên (${ADMIN_SUPPORT_PHONE}) để reset mật khẩu.`
              );
            }
          }
        } catch {
          safeStorage.removeItem(SESSION_STORAGE_KEY);
          safeStorage.removeItem(LAST_ACTIVITY_STORAGE_KEY);
        }
      } finally {
        setIsRestoringSession(false);
      }
    };
    restoreSession();
  }, [enterWorkspace]);

  // Current target user/profile (either self or inspected member by Admin)
  const isViewingMember = Boolean(isAdminUser && viewedMemberUsername);
  const isAdminPortalMode = Boolean(activeUsername && isAdminUser && !isViewingMember);
  const targetUsername = isViewingMember ? viewedMemberUsername : activeUsername;
  const targetProfile: UserProfile = isViewingMember
    ? { ...viewedMemberProfile, displayName: viewedMemberDisplayName || viewedMemberUsername }
    : { ...activeUserProfile, displayName: activeProfileName || activeUsername };

  const reloadGeneratedContracts = useCallback(async () => {
    if (!targetUsername) {
      setGeneratedContracts([]);
      return;
    }
    setGeneratedContractsLoading(true);
    try {
      const list = await listGeneratedContracts(targetUsername);
      setGeneratedContracts(list);
    } catch {
      setGeneratedContracts([]);
    } finally {
      setGeneratedContractsLoading(false);
    }
  }, [targetUsername]);

  useEffect(() => {
    void reloadGeneratedContracts();
  }, [reloadGeneratedContracts]);

  const reloadWordTemplates = useCallback(async () => {
    if (!targetUsername) {
      setWordTemplates([]);
      return;
    }
    setWordTemplatesLoading(true);
    try {
      const list = await listWordTemplates(targetUsername);
      setWordTemplates(list);
    } catch {
      setWordTemplates([]);
    } finally {
      setWordTemplatesLoading(false);
    }
  }, [targetUsername]);

  useEffect(() => {
    void reloadWordTemplates();
  }, [reloadWordTemplates]);

  const reloadQuotes = useCallback(async () => {
    if (!targetUsername) {
      setQuotes([]);
      return;
    }
    setQuotesLoading(true);
    try {
      const list = await listQuotes(targetUsername);
      setQuotes(list);
    } catch {
      setQuotes([]);
    } finally {
      setQuotesLoading(false);
    }
  }, [targetUsername]);

  useEffect(() => {
    void reloadQuotes();
  }, [reloadQuotes]);

  const telegramReconciledKeyRef = useRef('');

  useEffect(() => {
    if (!activeUsername || !isAdminUser || isViewingMember || !serverSessionReady) return;
    const currentKey = `${activeUsername}:${pairedTelegramChats
      .map((c) => c.chatId)
      .sort()
      .join(',')}`;
    if (telegramReconciledKeyRef.current === currentKey) return;
    telegramReconciledKeyRef.current = currentKey;

    let cancelled = false;
    void (async () => {
      try {
        const st = await fetchTelegramBotStatus(false);
        if (cancelled || !st.configured) return;

        const missingOnServer = pairedTelegramChats.some(
          (saved) => !st.pairedChats.some((srv) => srv.chatId === saved.chatId)
        );
        let latestServerPaired = st.pairedChats;
        if (missingOnServer && pairedTelegramChats.length > 0) {
          latestServerPaired = await restorePairedTelegramChats(
            pairedTelegramChats,
            activeUsername
          ).catch(() => st.pairedChats);
        } else if (st.pairedChats.length > 0) {
          await restorePairedTelegramChats(st.pairedChats, activeUsername).catch(
            () => undefined
          );
        }

        if (cancelled) return;
        const missingInCloud = latestServerPaired.some(
          (srv) => !pairedTelegramChats.some((saved) => saved.chatId === srv.chatId)
        );
        if (missingInCloud && latestServerPaired.length > 0) {
          const mergedMap = new Map<string, PairedTelegramChatEntry>();
          pairedTelegramChats.forEach((c) => mergedMap.set(c.chatId, c));
          latestServerPaired.forEach((c) => mergedMap.set(c.chatId, c));
          const nextChats = Array.from(mergedMap.values());
          setPairedTelegramChats(nextChats);
          await executeCloudMutation({
            type: 'updateFields',
            fields: { pairedTelegramChats: nextChats },
          });
        }
      } catch {
        // Ignore if Telegram bot is unconfigured or offline
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeUsername, isAdminUser, isViewingMember, serverSessionReady, pairedTelegramChats, executeCloudMutation]);

  useEffect(() => {
    if (!targetUsername || !serverSessionReady) return;
    const timer = window.setTimeout(() => {
      void pushTelegramCatalogContext({
        availableServices: services,
        quotes,
        ownerUsername: targetUsername,
        displayName: targetProfile.displayName || targetUsername,
        monthlyTarget,
        selectedPeriod,
        records,
      });
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [
    targetUsername,
    serverSessionReady,
    targetProfile.displayName,
    services,
    quotes,
    monthlyTarget,
    selectedPeriod,
    records,
  ]);

  const refreshSubAccountChatbotItems = useCallback(
    async (opts?: { showLoading?: boolean }) => {
      if (!activeUsername || isAdminUser) {
        setAllSubAccountChatbotItems([]);
        return;
      }
      const uname = activeUsername.trim().toLowerCase();
      if (opts?.showLoading) setChatbotContractsLoading(true);
      try {
        if (!serverSessionReady && activeUserPasswordRef.current) {
          const reAuth = await establishServerSession(uname, activeUserPasswordRef.current);
          if (reAuth.ok) {
            setServerSessionReady(true);
          } else {
            return;
          }
        }
        let list: TelegramInboxItem[];
        try {
          list = await fetchTelegramInbox();
        } catch {
          if (!activeUserPasswordRef.current) return;
          const reAuth = await establishServerSession(uname, activeUserPasswordRef.current);
          if (!reAuth.ok) return;
          setServerSessionReady(true);
          list = await fetchTelegramInbox();
        }
        const mine = list.filter(
          (it) => String(it.targetOwnerUsername || '').trim().toLowerCase() === uname
        );
        setAllSubAccountChatbotItems(mine);
      } catch {
        // Silent fail — sub-accounts see nothing unless explicitly routed
      } finally {
        if (opts?.showLoading) setChatbotContractsLoading(false);
      }
    },
    [activeUsername, isAdminUser, serverSessionReady]
  );

  // Sub-accounts: silently poll ONLY contracts explicitly routed to their exact username (throttled to avoid proxy rate limits)
  useEffect(() => {
    if (!activeUsername || isAdminUser) {
      setAllSubAccountChatbotItems([]);
      return;
    }
    let lastPollAt = 0;
    const loadIfVisible = (force = false) => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (!force && now - lastPollAt < 5_000) return;
      lastPollAt = now;
      void refreshSubAccountChatbotItems();
    };
    const initialTimer = window.setTimeout(() => {
      loadIfVisible(true);
    }, 2500);
    const timer = window.setInterval(() => loadIfVisible(false), 60_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadIfVisible(false);
      }
    };
    const onFocus = () => {
      loadIfVisible(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [activeUsername, isAdminUser, refreshSubAccountChatbotItems]);

  // Real-time Firestore listener + focus/visibility/online re-sync & 10-minute periodic auto-sync
  useEffect(() => {
    if (!targetUsername) return;
    let active = true;
    lastAutoSyncAtRef.current = Date.now();

    const unsubscribe = subscribeUserAccount(
      targetUsername,
      (remoteData, meta) => {
        if (!active || meta.hasPendingWrites) return;
        if (cloudWriteCountRef.current > 0 || isUserEditingInProgress()) {
          missedRemoteSnapshotRef.current = true;
          return;
        }
        applyRemoteUserData(remoteData, targetUsername, { notifyOnChange: !meta.fromCache });
      },
      () => {
        if (active) setAutoSaveStatus('local-only');
      }
    );

    const handleWakeSync = () => {
      if (!active || isUserEditingInProgress()) return;
      if (Date.now() - lastAutoSyncAtRef.current < AUTO_SYNC_INTERVAL_MS) return;
      void syncTargetFromCloud(targetUsername, true);
    };

    const handleOnlineSync = () => {
      if (!active) return;
      if (isUserEditingInProgress()) {
        missedRemoteSnapshotRef.current = true;
        return;
      }
      if (
        hasPendingWorkspaceMutations(targetUsername) ||
        Date.now() - lastAutoSyncAtRef.current >= AUTO_SYNC_INTERVAL_MS
      ) {
        void syncTargetFromCloud(targetUsername, true);
      }
    };

    const handleVisibilityWake = () => {
      if (document.visibilityState === 'visible') {
        handleWakeSync();
      }
    };

    window.addEventListener('focus', handleWakeSync);
    window.addEventListener('online', handleOnlineSync);
    document.addEventListener('visibilitychange', handleVisibilityWake);

    const autoSyncTimer = setInterval(() => {
      if (!active) return;
      if (isUserEditingInProgress()) {
        missedRemoteSnapshotRef.current = true;
        return;
      }
      void syncTargetFromCloud(targetUsername, true);
    }, AUTO_SYNC_INTERVAL_MS);

    return () => {
      active = false;
      unsubscribe();
      window.removeEventListener('focus', handleWakeSync);
      window.removeEventListener('online', handleOnlineSync);
      document.removeEventListener('visibilitychange', handleVisibilityWake);
      clearInterval(autoSyncTimer);
    };
  }, [targetUsername, applyRemoteUserData, syncTargetFromCloud, isUserEditingInProgress]);

  // Apply deferred remote sync cleanly once user finishes editing & closes form modals
  useEffect(() => {
    if (!targetUsername || isEditingModalOpen) return;
    if (!missedRemoteSnapshotRef.current) return;
    const timer = setTimeout(() => {
      if (missedRemoteSnapshotRef.current && !isUserEditingInProgress()) {
        missedRemoteSnapshotRef.current = false;
        void syncTargetFromCloud(targetUsername, false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [targetUsername, isEditingModalOpen, isUserEditingInProgress, syncTargetFromCloud]);

  // Available payroll periods (includes current month, next month n+1, active selection, record months, locked periods)
  const availablePeriods = useMemo(() => {
    const todayYm = getTodayISODate().slice(0, 7);
    const periodsSet = new Set<string>([todayYm, shiftYearMonth(todayYm, 1)]);
    if (selectedPeriod !== 'ALL' && /^\d{4}-\d{2}$/.test(selectedPeriod)) {
      periodsSet.add(selectedPeriod);
    }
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
  }, [records, lockedPeriods, selectedPeriod]);

  const periodBreakdown = useMemo(() => {
    if (selectedPeriod === 'ALL') {
      return { inMonthCount: records.length, carryOverUnpaidCount: 0, priorPaidNowCount: 0 };
    }
    let inMonthCount = 0;
    let carryOverUnpaidCount = 0;
    let priorPaidNowCount = 0;
    records.forEach((rec) => {
      if (!isRecordVisibleInPeriod(rec, selectedPeriod)) return;
      const m = computeRecordMetrics(rec, selectedPeriod);
      if (m.periodRole === 'PRIOR_MONTH_UNPAID') {
        carryOverUnpaidCount += 1;
      } else if (m.periodRole === 'PRIOR_MONTH_PAID_NOW') {
        priorPaidNowCount += 1;
      } else {
        inMonthCount += 1;
      }
    });
    return { inMonthCount, carryOverUnpaidCount, priorPaidNowCount };
  }, [records, selectedPeriod]);

  const preCloseAuditReport = useMemo(() => {
    const periodRecords =
      selectedPeriod === 'ALL'
        ? records
        : records.filter((rec) => isRecordVisibleInPeriod(rec, selectedPeriod));
    return runPreCloseAudit(periodRecords, records, savedCustomers, selectedPeriod);
  }, [records, savedCustomers, selectedPeriod]);

  // Filtered records & totals
  const filteredRecords = useMemo(() => {
    const kw = filterKeyword.trim().toLowerCase();
    return records
      .filter((rec) => {
        if (!isRecordVisibleInPeriod(rec, selectedPeriod)) return false;

        const m = computeRecordMetrics(rec, selectedPeriod);
        const recServices = parseRecordServices(rec);

        if (selectedPeriod !== 'ALL' && filterCarryOverOnly && m.periodRole !== 'PRIOR_MONTH_UNPAID') {
          return false;
        }

        if (filterService !== 'ALL' && !recServices.includes(filterService)) return false;
        if (filterDocStatus === 'INCOMPLETE') {
          const st = (rec.docStatus || 'Đủ hồ sơ').trim();
          if (st === 'Đủ hồ sơ' || st === 'Đã bàn giao') return false;
        } else if (filterDocStatus !== 'ALL' && (rec.docStatus || 'Đủ hồ sơ') !== filterDocStatus) {
          return false;
        }

        if (filterInvoiceStatus === 'UNBILLED' && m.hasInvoiceDate) return false;
        if (filterInvoiceStatus === 'BILLED' && !m.hasInvoiceDate) return false;

        const paidAsOfPeriod =
          selectedPeriod === 'ALL'
            ? m.isPaid
            : m.isPaid && (!m.paymentMonth || m.paymentMonth <= selectedPeriod);
        if (filterPaymentStatus === 'UNPAID' && paidAsOfPeriod) return false;
        if (filterPaymentStatus === 'PAID' && !paidAsOfPeriod) return false;

        if (filterRenewalStatus !== 'ALL') {
          const rInfo = computeRenewalInfo(rec);
          if (filterRenewalStatus === 'NEED_RENEWAL') {
            if (rInfo.status !== 'EXPIRED' && rInfo.status !== 'EXPIRING_60') return false;
          } else {
            if (filterRenewalStatus === 'EXPIRED' && rInfo.status !== 'EXPIRED') return false;
            if (filterRenewalStatus === 'EXPIRING_60' && rInfo.status !== 'EXPIRING_60') return false;
            if (filterRenewalStatus === 'ACTIVE' && rInfo.status !== 'ACTIVE') return false;
          }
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
      .sort(
        contractDateSortOrder === 'desc'
          ? compareRecordsByContractDateDesc
          : compareRecordsByContractDateAsc
      );
  }, [
    records,
    selectedPeriod,
    filterCarryOverOnly,
    filterKeyword,
    filterService,
    filterDocStatus,
    filterInvoiceStatus,
    filterPaymentStatus,
    filterRenewalStatus,
    contractDateSortOrder,
  ]);

  const totals: KpiTotals = useMemo(() => {
    const t: KpiTotals = {
      count: filteredRecords.length,
      billedCount: 0,
      totalServiceQty: 0,
      totalFeePreTax: 0,
      totalServiceTax: 0,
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
      const isRevenueInPeriod =
        selectedPeriod === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT';

      if (isRevenueInPeriod) {
        t.totalServiceQty += m.serviceQty;
        t.totalEquipQty += m.equipQty;
      }

      // Chỉ tính doanh thu và công nợ đối với thuê bao đã xuất hóa đơn
      if (m.hasInvoiceDate) {
        if (isRevenueInPeriod) {
          t.billedCount += 1;
          t.totalFeePreTax += m.feePreTax;
          t.totalServiceTax += m.serviceTaxAmount;
          t.totalFeeAfterTax += m.serviceAfterTax;
          t.totalEquipFeePreTax += m.equipFeePreTax;
        }

        if (selectedPeriod === 'ALL') {
          if (m.isPaid) {
            t.paidAmount += m.feeAfterTax;
          } else {
            t.unpaidAmount += m.feeAfterTax;
          }
        } else {
          if (m.isPaid && m.paymentMonth === selectedPeriod) {
            t.paidAmount += m.feeAfterTax;
          } else if (!m.isPaid || (m.paymentMonth && m.paymentMonth > selectedPeriod)) {
            t.unpaidAmount += m.feeAfterTax;
          }
        }
      } else {
        t.unbilledAmount += m.feeAfterTax;
      }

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
    if (filterCarryOverOnly) count++;
    if (selectedPeriod !== 'ALL') count++;
    return count;
  }, [
    filterKeyword,
    filterService,
    filterDocStatus,
    filterInvoiceStatus,
    filterPaymentStatus,
    filterRenewalStatus,
    filterCarryOverOnly,
    selectedPeriod,
  ]);

  // Actions: Records CRUD
  const handleSaveRecord = async (
    payload: ContractRecord,
    isEdit: boolean,
    options?: { openWordExport?: boolean }
  ) => {
    const stampedPayload: ContractRecord = {
      ...payload,
      updatedAt: new Date().toISOString(),
    };
    const nextRecords = (
      isEdit
        ? records.map((r) => (r.id === stampedPayload.id ? stampedPayload : r))
        : [...records, stampedPayload]
    ).sort(compareRecordsByContractDateAsc);

    const convertingContractId = !isEdit ? prefillDraftForModal?.generatedContractId : undefined;

    setRecords(nextRecords);
    setRecordModalOpen(false);
    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillDraftForModal(null);
    setPrefillQuoteForModal(null);
    showToast(
      isEdit ? 'Đã cập nhật công việc.' : 'Đã thêm công việc mới.',
      'success'
    );
    if (stampedPayload.contractNumber?.trim()) {
      rememberContractNumberPattern(
        parseRecordServices(stampedPayload),
        stampedPayload.contractNumber.trim(),
        stampedPayload.contractDate
      );
    }
    await executeCloudMutation({ type: 'upsertRecord', record: stampedPayload });
    if (convertingContractId) {
      await markGeneratedContractConverted(convertingContractId, stampedPayload.id, targetUsername);
      void reloadGeneratedContracts();
    }
    if (options?.openWordExport) {
      setWordExportRecord(stampedPayload);
    }
  };

  const handleInlineFieldUpdate = async (
    recordId: string,
    field: keyof ContractRecord,
    rawValue: string
  ) => {
    const rec = records.find((r) => r.id === recordId);
    if (!rec) return;

    const canEditField =
      field === 'paymentDate'
        ? canEditPaymentDate(rec, lockedPeriods)
        : field === 'invoiceDate' || field === 'invoiceNo'
          ? canEditInvoiceDate(rec, lockedPeriods)
          : !isRecordLocked(rec, lockedPeriods);

    if (!canEditField) {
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
      if (
        field === 'paymentDate' &&
        nextIso &&
        (!updated.invoiceDate || !updated.invoiceDate.trim()) &&
        canEditInvoiceDate(rec, lockedPeriods) &&
        !isPeriodLocked(getYearMonth(nextIso), lockedPeriods)
      ) {
        updated.invoiceDate = nextIso;
      }
    } else if (field === 'serviceTaxOverride') {
      const curMetrics = computeRecordMetrics(rec, selectedPeriod);
      const trimmed = rawValue.trim();
      if (trimmed === '') {
        delete updated.serviceTaxOverride;
      } else {
        const parsedAmt = parseVnIntegerInput(trimmed, -1, 0);
        if (parsedAmt < 0) {
          showToast('Số tiền thuế phải lớn hơn hoặc bằng 0.', 'error');
          return;
        }
        updated.serviceTaxOverride = parsedAmt;
        if (curMetrics.feePreTax > 0) {
          updated.taxRatePct = computeTaxRatePctFromAmount(
            parsedAmt,
            curMetrics.feePreTax,
            curMetrics.taxRatePct
          );
        }
      }
    } else if (
      field === 'taxRatePct' ||
      field === 'unitSalaryPct' ||
      field === 'commissionPct' ||
      field === 'feePreTax' ||
      field === 'serviceQty' ||
      field === 'equipmentFee' ||
      field === 'equipmentQty'
    ) {
      if (field === 'serviceQty') {
        const parsedQty = parseVnIntegerInput(rawValue, -1, 0);
        if (parsedQty < 1) {
          showToast('Số lượng dịch vụ phải tối thiểu là 1.', 'error');
          return;
        }
        updated.serviceQty = parsedQty;
        delete updated.serviceTaxOverride;
      } else if (field === 'taxRatePct') {
        const cleaned = rawValue.trim().replace('%', '').replace(',', '.');
        const numVal = cleaned === '' ? NaN : Number(cleaned);
        if (!Number.isFinite(numVal) || numVal < 0 || numVal > 100) {
          showToast('Thuế suất VAT (%) phải từ 0 đến 100.', 'error');
          return;
        }
        updated.taxRatePct = Math.round(numVal * 100) / 100;
        delete updated.serviceTaxOverride;
      } else {
        const numVal = Number(rawValue);
        if (field === 'feePreTax' && (!Number.isFinite(numVal) || numVal <= 0)) {
          showToast('Phí DV trước thuế phải lớn hơn 0.', 'error');
          return;
        }
        updated[field] = Math.max(0, Number.isFinite(numVal) ? numVal : 0);
        if (field === 'feePreTax') {
          delete updated.serviceTaxOverride;
        }
      }
    } else if (field === 'docStatus') {
      updated.docStatus = rawValue.trim();
    } else if (field === 'invoiceNo') {
      const cleanInvNo = rawValue.trim();
      updated.invoiceNo = cleanInvNo;
      if (cleanInvNo && (!updated.invoiceDate || !updated.invoiceDate.trim())) {
        const autoInvIso = getDefaultDateInPeriod(selectedPeriod);
        if (isPeriodLocked(getYearMonth(autoInvIso), lockedPeriods)) {
          showToast(
            `Kỳ lương tháng ${formatPeriodLabel(getYearMonth(autoInvIso))} đã Chốt sổ, không thể tự điền ngày xuất HĐ.`,
            'error'
          );
          return;
        }
        updated.invoiceDate = autoInvIso;
      }
    } else if (field === 'contractNumber') {
      const cleanNo = rawValue.trim();
      if (cleanNo) {
        updated.contractNumber = cleanNo;
        rememberContractNumberPattern(parseRecordServices(updated), cleanNo, updated.contractDate);
      } else {
        delete updated.contractNumber;
      }
    }

    updated.updatedAt = new Date().toISOString();
    const nextRecords = records
      .map((r) => (r.id === recordId ? updated : r))
      .sort(compareRecordsByContractDateAsc);
    setRecords(nextRecords);
    await executeCloudMutation({ type: 'upsertRecord', record: updated });
    if (field === 'invoiceNo') {
      const cleanInvNo = rawValue.trim();
      const autoFilledDate = cleanInvNo && (!rec.invoiceDate || !rec.invoiceDate.trim());
      showToast(
        cleanInvNo
          ? autoFilledDate
            ? `Đã lưu Số HĐ "${cleanInvNo}" (tự điền ngày xuất ${formatDateVN(updated.invoiceDate)}).`
            : `Đã lưu Số HĐ "${cleanInvNo}".`
          : 'Đã xóa Số hóa đơn.',
        'success'
      );
    } else if (field === 'paymentDate') {
      showToast(
        updated.paymentDate
          ? `Đã lưu ngày thanh toán ${formatDateVN(updated.paymentDate)}.`
          : 'Đã xóa ngày thanh toán.',
        updated.paymentDate ? 'success' : 'info'
      );
    } else if (field === 'invoiceDate') {
      showToast(
        updated.invoiceDate
          ? `Đã lưu ngày xuất HĐ ${formatDateVN(updated.invoiceDate)}.`
          : 'Đã xóa ngày xuất hóa đơn.',
        updated.invoiceDate ? 'success' : 'info'
      );
    } else if (field === 'contractNumber') {
      const cleanNo = rawValue.trim();
      let touched = false;
      for (const gc of generatedContracts) {
        if (gc.recordId === updated.id || gc.convertedRecordId === updated.id) {
          touched = true;
          await updateGeneratedContractNumber(gc.id, cleanNo, targetUsername);
        }
      }
      if (touched) {
        await reloadGeneratedContracts();
      }
      showToast(
        cleanNo
          ? `Đã lưu số HĐ "${cleanNo}" và ghi nhớ mẫu gợi ý cho dịch vụ này.`
          : 'Đã xóa số hợp đồng.',
        'success'
      );
    }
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

  const handlePaymentCodeClick = (rec: ContractRecord) => {
    const isPaid = Boolean(rec.paymentDate && rec.paymentDate.trim());
    if (isPaid) {
      setConfirmState({
        open: true,
        title: 'Thông báo thanh toán',
        message: 'Khách đã thanh toán, không cần tạo mã',
        mode: 'info',
        onConfirm: null,
      });
      return;
    }
    setQrRecord(rec);
  };

  const handleSaveAttachments = async (
    recordId: string,
    attachments: ContractAttachment[]
  ) => {
    const target = records.find((r) => r.id === recordId);
    if (!target) return;

    if (isRecordLocked(target, lockedPeriods)) {
      showToast('Kỳ lương của hợp đồng này đã Chốt sổ, không thể thay đổi chứng từ.', 'warning');
      return;
    }

    const { attachments: _removedAttachments, ...baseTarget } = target;
    const updated: ContractRecord = {
      ...baseTarget,
      ...(attachments.length > 0 ? { attachments } : {}),
      updatedAt: new Date().toISOString(),
    };
    const nextRecords = records
      .map((r) => (r.id === recordId ? updated : r))
      .sort(compareRecordsByContractDateAsc);

    setRecords(nextRecords);
    await executeCloudMutation({ type: 'upsertRecord', record: updated });
    showToast(
      attachments.length > 0
        ? `Đã lưu ${attachments.length} chứng từ cho hợp đồng.`
        : 'Đã xóa toàn bộ chứng từ của hợp đồng.',
      'success'
    );
  };

  const handleSaveCustomerLegalInfo = async (
    recordId: string,
    legal: {
      customerAddress?: string;
      representativeName?: string;
      representativeTitle?: string;
      representativeIdCard?: string;
      representativeIdDate?: string;
      representativeIdPlace?: string;
      customerPhone?: string;
      customerEmail?: string;
      customerWebsite?: string;
      customerBankAccount?: string;
      customerBankName?: string;
      businessLicenseNo?: string;
      authorizationDoc?: string;
      contractNumber?: string;
      customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
      registrationType?: 'NEW' | 'RENEW';
      handoverContactName?: string;
      handoverContactTitle?: string;
      handoverContactIdCard?: string;
      handoverContactIdDate?: string;
      handoverContactPhone?: string;
      handoverContactEmail?: string;
      serviceQty?: number;
      taxRatePct?: number;
      serviceTaxOverride?: number;
    }
  ) => {
    if (recordId.startsWith('draft_customer_')) {
      const baseDraft = wordExportRecord && wordExportRecord.id === recordId ? wordExportRecord : null;
      const updatedDraft: ContractRecord | null = baseDraft
        ? {
            ...baseDraft,
            customerAddress: legal.customerAddress || '',
            representativeName: legal.representativeName || '',
            representativeTitle: legal.representativeTitle || '',
            representativeIdCard: legal.representativeIdCard || '',
            representativeIdDate: legal.representativeIdDate || '',
            representativeIdPlace: legal.representativeIdPlace || '',
            customerPhone: legal.customerPhone || '',
            customerEmail: legal.customerEmail || '',
            customerWebsite: legal.customerWebsite || '',
            customerBankAccount: legal.customerBankAccount || '',
            customerBankName: legal.customerBankName || '',
            businessLicenseNo: legal.businessLicenseNo || '',
            authorizationDoc: legal.authorizationDoc || '',
            contractNumber: legal.contractNumber || '',
            customerCategory: legal.customerCategory || baseDraft.customerCategory,
            registrationType: legal.registrationType || baseDraft.registrationType,
            handoverContactName: legal.handoverContactName || '',
            handoverContactTitle: legal.handoverContactTitle || '',
            handoverContactIdCard: legal.handoverContactIdCard || '',
            handoverContactIdDate: legal.handoverContactIdDate || '',
            handoverContactPhone: legal.handoverContactPhone || '',
            handoverContactEmail: legal.handoverContactEmail || '',
            serviceQty: legal.serviceQty && legal.serviceQty > 0 ? legal.serviceQty : 1,
            ...(legal.taxRatePct !== undefined && Number.isFinite(legal.taxRatePct)
              ? { taxRatePct: resolveTaxRatePct(legal.taxRatePct, DEFAULT_TAX_RATE_PCT) }
              : {}),
            ...(legal.serviceTaxOverride !== undefined &&
            Number.isFinite(legal.serviceTaxOverride) &&
            legal.serviceTaxOverride >= 0
              ? { serviceTaxOverride: Math.round(legal.serviceTaxOverride) }
              : {}),
            updatedAt: new Date().toISOString(),
          }
        : null;
      if (updatedDraft) {
        if ('serviceTaxOverride' in legal && legal.serviceTaxOverride === undefined) {
          delete updatedDraft.serviceTaxOverride;
        }
        setWordExportRecord(updatedDraft);
      }
      await handleUpsertSavedCustomer({
        replaceEmptyFields: true,
        customerName: baseDraft?.customerName || '',
        taxId: baseDraft?.taxId || '',
        customerAddress: legal.customerAddress,
        representativeName: legal.representativeName,
        representativeTitle: legal.representativeTitle,
        representativeIdCard: legal.representativeIdCard,
        representativeIdDate: legal.representativeIdDate,
        representativeIdPlace: legal.representativeIdPlace,
        customerPhone: legal.customerPhone,
        customerEmail: legal.customerEmail,
        customerWebsite: legal.customerWebsite,
        customerBankAccount: legal.customerBankAccount,
        customerBankName: legal.customerBankName,
        businessLicenseNo: legal.businessLicenseNo,
        authorizationDoc: legal.authorizationDoc,
        customerCategory: legal.customerCategory,
        handoverContactName: legal.handoverContactName,
        handoverContactTitle: legal.handoverContactTitle,
        handoverContactIdCard: legal.handoverContactIdCard,
        handoverContactIdDate: legal.handoverContactIdDate,
        handoverContactPhone: legal.handoverContactPhone,
        handoverContactEmail: legal.handoverContactEmail,
        attachments: baseDraft?.attachments || [],
      });
      return;
    }

    const target = records.find((r) => r.id === recordId);
    if (!target) return;

    if (isRecordLocked(target, lockedPeriods)) {
      showToast('Kỳ lương của hợp đồng này đã Chốt sổ, không thể cập nhật thông tin Bên A.', 'warning');
      return;
    }

    const updated: ContractRecord = {
      ...target,
      ...(legal.customerAddress ? { customerAddress: legal.customerAddress } : {}),
      ...(legal.representativeName ? { representativeName: legal.representativeName } : {}),
      ...(legal.representativeTitle ? { representativeTitle: legal.representativeTitle } : {}),
      ...(legal.representativeIdCard ? { representativeIdCard: legal.representativeIdCard } : {}),
      ...(legal.representativeIdDate ? { representativeIdDate: legal.representativeIdDate } : {}),
      ...(legal.representativeIdPlace ? { representativeIdPlace: legal.representativeIdPlace } : {}),
      ...(legal.customerPhone ? { customerPhone: legal.customerPhone } : {}),
      ...(legal.customerEmail ? { customerEmail: legal.customerEmail } : {}),
      ...(legal.customerWebsite ? { customerWebsite: legal.customerWebsite } : {}),
      ...(legal.customerBankAccount ? { customerBankAccount: legal.customerBankAccount } : {}),
      ...(legal.customerBankName ? { customerBankName: legal.customerBankName } : {}),
      ...(legal.businessLicenseNo ? { businessLicenseNo: legal.businessLicenseNo } : {}),
      ...(legal.authorizationDoc ? { authorizationDoc: legal.authorizationDoc } : {}),
      ...(legal.contractNumber ? { contractNumber: legal.contractNumber } : {}),
      ...(legal.customerCategory ? { customerCategory: legal.customerCategory } : {}),
      ...(legal.registrationType ? { registrationType: legal.registrationType } : {}),
      ...(legal.handoverContactName ? { handoverContactName: legal.handoverContactName } : {}),
      ...(legal.handoverContactTitle ? { handoverContactTitle: legal.handoverContactTitle } : {}),
      ...(legal.handoverContactIdCard ? { handoverContactIdCard: legal.handoverContactIdCard } : {}),
      ...(legal.handoverContactIdDate ? { handoverContactIdDate: legal.handoverContactIdDate } : {}),
      ...(legal.handoverContactPhone ? { handoverContactPhone: legal.handoverContactPhone } : {}),
      ...(legal.handoverContactEmail ? { handoverContactEmail: legal.handoverContactEmail } : {}),
      ...(legal.serviceQty && legal.serviceQty > 0 ? { serviceQty: legal.serviceQty } : {}),
      ...(legal.taxRatePct !== undefined && Number.isFinite(legal.taxRatePct)
        ? { taxRatePct: resolveTaxRatePct(legal.taxRatePct, DEFAULT_TAX_RATE_PCT) }
        : {}),
      ...(legal.serviceTaxOverride !== undefined &&
      Number.isFinite(legal.serviceTaxOverride) &&
      legal.serviceTaxOverride >= 0
        ? { serviceTaxOverride: Math.round(legal.serviceTaxOverride) }
        : {}),
      updatedAt: new Date().toISOString(),
    };

    if ('serviceTaxOverride' in legal && legal.serviceTaxOverride === undefined) {
      delete updated.serviceTaxOverride;
    }
    if (!legal.customerAddress) delete updated.customerAddress;
    if (!legal.representativeName) delete updated.representativeName;
    if (!legal.representativeTitle) delete updated.representativeTitle;
    if (!legal.representativeIdCard) delete updated.representativeIdCard;
    if (!legal.representativeIdDate) delete updated.representativeIdDate;
    if (!legal.representativeIdPlace) delete updated.representativeIdPlace;
    if (!legal.customerPhone) delete updated.customerPhone;
    if (!legal.customerEmail) delete updated.customerEmail;
    if (!legal.customerWebsite) delete updated.customerWebsite;
    if (!legal.customerBankAccount) delete updated.customerBankAccount;
    if (!legal.customerBankName) delete updated.customerBankName;
    if (!legal.businessLicenseNo) delete updated.businessLicenseNo;
    if (!legal.authorizationDoc) delete updated.authorizationDoc;
    if (!legal.contractNumber) delete updated.contractNumber;
    if (!legal.handoverContactName) delete updated.handoverContactName;
    if (!legal.handoverContactTitle) delete updated.handoverContactTitle;
    if (!legal.handoverContactIdCard) delete updated.handoverContactIdCard;
    if (!legal.handoverContactIdDate) delete updated.handoverContactIdDate;
    if (!legal.handoverContactPhone) delete updated.handoverContactPhone;
    if (!legal.handoverContactEmail) delete updated.handoverContactEmail;

    const nextRecords = records
      .map((r) => (r.id === recordId ? updated : r))
      .sort(compareRecordsByContractDateAsc);

    setRecords(nextRecords);
    setWordExportRecord(updated);
    await executeCloudMutation({ type: 'upsertRecord', record: updated });
    showToast('Đã lưu thông tin pháp lý Bên A vào hợp đồng.', 'success');
  };

  const handleUpsertSavedCustomer = async (payload: SaveCustomerDirectoryPayload) => {
    const cleanName = payload.customerName.trim();
    const cleanTax = payload.taxId.trim();
    if (!cleanName && !cleanTax) {
      showToast('Vui lòng nhập Tên khách hàng hoặc Mã số thuế để lưu danh mục.', 'warning');
      return;
    }

    const nowIso = new Date().toISOString();
    const normTax = cleanTax.toLowerCase();
    const normName = cleanName.toLowerCase();
    const existing = savedCustomers.find(
      (c) =>
        (payload.id && c.id === payload.id) ||
        (normTax && c.taxId.trim().toLowerCase() === normTax) ||
        (!normTax && normName && c.customerName.trim().toLowerCase() === normName)
    );

    const prevAtts = existing && Array.isArray(existing.attachments) ? existing.attachments : [];
    const mergedAtts = payload.replaceEmptyFields ? [...(payload.attachments || [])] : [...prevAtts];
    if (!payload.replaceEmptyFields) {
      (payload.attachments || []).forEach((att) => {
        if (!mergedAtts.some((m) => m.id === att.id)) {
          mergedAtts.push(att);
        }
      });
    }

    const pickVal = (nextVal: string | undefined, prevVal: string | undefined) =>
      payload.replaceEmptyFields ? (nextVal || '').trim() : (nextVal || '').trim() || prevVal || '';

    const nextAddress = pickVal(payload.customerAddress, existing?.customerAddress);
    const nextRep = pickVal(payload.representativeName, existing?.representativeName);
    const nextRepTitle = pickVal(payload.representativeTitle, existing?.representativeTitle);
    const nextRepIdCard = pickVal(payload.representativeIdCard, existing?.representativeIdCard);
    const nextRepIdDate = pickVal(payload.representativeIdDate, existing?.representativeIdDate);
    const nextRepIdPlace = pickVal(payload.representativeIdPlace, existing?.representativeIdPlace);
    const nextPhone = pickVal(payload.customerPhone, existing?.customerPhone);
    const nextEmail = pickVal(payload.customerEmail, existing?.customerEmail);
    const nextWebsite = pickVal(payload.customerWebsite, existing?.customerWebsite);
    const nextBankAcc = pickVal(payload.customerBankAccount, existing?.customerBankAccount);
    const nextBankName = pickVal(payload.customerBankName, existing?.customerBankName);
    const nextBizLic = pickVal(payload.businessLicenseNo, existing?.businessLicenseNo);
    const nextAuthDoc = pickVal(payload.authorizationDoc, existing?.authorizationDoc);
    const nextHandoverName = pickVal(payload.handoverContactName, existing?.handoverContactName);
    const nextHandoverTitle = pickVal(payload.handoverContactTitle, existing?.handoverContactTitle);
    const nextHandoverIdCard = pickVal(payload.handoverContactIdCard, existing?.handoverContactIdCard);
    const nextHandoverIdDate = pickVal(payload.handoverContactIdDate, existing?.handoverContactIdDate);
    const nextHandoverPhone = pickVal(payload.handoverContactPhone, existing?.handoverContactPhone);
    const nextHandoverEmail = pickVal(payload.handoverContactEmail, existing?.handoverContactEmail);
    const nextNote = pickVal(payload.note, existing?.note);
    const nextCategory = payload.customerCategory || existing?.customerCategory;

    const entry: SavedCustomerEntry = {
      id: existing?.id || `cust_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      customerName: cleanName || existing?.customerName || cleanTax,
      taxId: cleanTax || existing?.taxId || '',
      ...(nextAddress ? { customerAddress: nextAddress } : {}),
      ...(nextRep ? { representativeName: nextRep } : {}),
      ...(nextRepTitle ? { representativeTitle: nextRepTitle } : {}),
      ...(nextRepIdCard ? { representativeIdCard: nextRepIdCard } : {}),
      ...(nextRepIdDate ? { representativeIdDate: nextRepIdDate } : {}),
      ...(nextRepIdPlace ? { representativeIdPlace: nextRepIdPlace } : {}),
      ...(nextPhone ? { customerPhone: nextPhone } : {}),
      ...(nextEmail ? { customerEmail: nextEmail } : {}),
      ...(nextWebsite ? { customerWebsite: nextWebsite } : {}),
      ...(nextBankAcc ? { customerBankAccount: nextBankAcc } : {}),
      ...(nextBankName ? { customerBankName: nextBankName } : {}),
      ...(nextBizLic ? { businessLicenseNo: nextBizLic } : {}),
      ...(nextAuthDoc ? { authorizationDoc: nextAuthDoc } : {}),
      ...(nextCategory ? { customerCategory: nextCategory } : {}),
      ...(nextHandoverName ? { handoverContactName: nextHandoverName } : {}),
      ...(nextHandoverTitle ? { handoverContactTitle: nextHandoverTitle } : {}),
      ...(nextHandoverIdCard ? { handoverContactIdCard: nextHandoverIdCard } : {}),
      ...(nextHandoverIdDate ? { handoverContactIdDate: nextHandoverIdDate } : {}),
      ...(nextHandoverPhone ? { handoverContactPhone: nextHandoverPhone } : {}),
      ...(nextHandoverEmail ? { handoverContactEmail: nextHandoverEmail } : {}),
      attachments: mergedAtts.slice(0, 6),
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
      ...(nextNote ? { note: nextNote } : {}),
    };

    const nextSaved = existing
      ? savedCustomers.map((c) => (c.id === existing.id ? entry : c))
      : [entry, ...savedCustomers];

    setSavedCustomers(nextSaved);
    await executeCloudMutation({ type: 'upsertSavedCustomer', customer: entry });
    showToast('Đã lưu thông tin khách hàng vào Danh bạ KH.', 'success');
  };

  const handleDeleteSavedCustomer = async (customerId: string) => {
    setSavedCustomers((prev) => prev.filter((c) => c.id !== customerId));
    await executeCloudMutation({ type: 'deleteSavedCustomer', customerId });
    showToast('Đã xóa khách hàng khỏi danh mục đã lưu.', 'info');
  };

  const handleCreateContractFromCustomer = (item: CustomerDirectoryItem) => {
    setCustomerDirModalOpen(false);
    setEditingRecord(null);
    setPrefillCustomerForModal(item);
    setPrefillInvoiceForModal(null);
    setPrefillDraftForModal(null);
    setPrefillQuoteForModal(null);
    setRecordModalOpen(true);
  };

  const handleExportDraftContractForCustomer = (item: CustomerDirectoryItem) => {
    const defaultService =
      (item.lastServices && item.lastServices.length > 0 ? item.lastServices[0] : services[0]) ||
      'VNPT-CA';
    const draftRecord: ContractRecord = {
      id: `draft_customer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      contractDate: getTodayISODate(),
      paymentCode: '',
      subscriberCode: '',
      taxId: item.taxId || '',
      customerName: item.customerName || '',
      customerAddress: item.customerAddress || '',
      representativeName: item.representativeName || '',
      representativeTitle: item.representativeTitle || '',
      representativeIdCard: item.representativeIdCard || '',
      representativeIdDate: item.representativeIdDate || '',
      representativeIdPlace: item.representativeIdPlace || '',
      customerPhone: item.customerPhone || '',
      customerEmail: item.customerEmail || '',
      customerWebsite: item.customerWebsite || '',
      customerBankAccount: item.customerBankAccount || '',
      customerBankName: item.customerBankName || '',
      businessLicenseNo: item.businessLicenseNo || '',
      authorizationDoc: item.authorizationDoc || '',
      customerCategory: item.customerCategory || 'ORG',
      registrationType: 'NEW',
      handoverContactName: item.handoverContactName || '',
      handoverContactTitle: item.handoverContactTitle || '',
      handoverContactIdCard: item.handoverContactIdCard || '',
      handoverContactIdDate: item.handoverContactIdDate || '',
      handoverContactPhone: item.handoverContactPhone || '',
      handoverContactEmail: item.handoverContactEmail || '',
      service: defaultService,
      services: [defaultService],
      serviceQty: 1,
      packageName: '',
      cycleMonths: 12,
      feePreTax: 0,
      equipmentFee: 0,
      equipmentQty: 0,
      invoiceDate: '',
      invoiceNo: '',
      paymentDate: '',
      docStatus: docStatuses[0] || 'Chờ ký',
      unitSalaryPct: 10,
      commissionPct: 0,
      note: item.note || '',
      attachments: item.savedAttachments || [],
    };
    setCustomerDirModalOpen(false);
    setWordExportRecord(draftRecord);
  };

  const handleConvertGeneratedDraftToRecord = (item: GeneratedContractMeta) => {
    const snap = item.draftSnapshot;
    const svcs =
      snap?.services && snap.services.length > 0
        ? snap.services
        : item.serviceName
          ? item.serviceName
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal({
      generatedContractId: item.id,
      displayName: item.displayName,
      contractNumber: item.contractNumber || '',
      contractDate: item.contractDateISO || getTodayISODate(),
      customerName: item.customerName || '',
      taxId: item.taxId || '',
      customerAddress: snap?.customerAddress,
      representativeName: snap?.representativeName,
      representativeTitle: snap?.representativeTitle,
      representativeIdCard: snap?.representativeIdCard,
      representativeIdDate: snap?.representativeIdDate,
      representativeIdPlace: snap?.representativeIdPlace,
      customerPhone: snap?.customerPhone,
      customerEmail: snap?.customerEmail,
      customerWebsite: snap?.customerWebsite,
      customerBankAccount: snap?.customerBankAccount,
      customerBankName: snap?.customerBankName,
      businessLicenseNo: snap?.businessLicenseNo,
      authorizationDoc: snap?.authorizationDoc,
      customerCategory: snap?.customerCategory,
      registrationType: snap?.registrationType,
      handoverContactName: snap?.handoverContactName,
      handoverContactTitle: snap?.handoverContactTitle,
      handoverContactIdCard: snap?.handoverContactIdCard,
      handoverContactIdDate: snap?.handoverContactIdDate,
      handoverContactPhone: snap?.handoverContactPhone,
      handoverContactEmail: snap?.handoverContactEmail,
      services: svcs,
      serviceQty: snap?.serviceQty,
      packageName: snap?.packageName ?? item.packageName,
      cycleMonths: snap?.cycleMonths,
      feePreTax: snap?.feePreTax,
      taxRatePct: snap?.taxRatePct,
      serviceTaxOverride: snap?.serviceTaxOverride,
      equipmentFee: snap?.equipmentFee,
      equipmentQty: snap?.equipmentQty,
      preferredTemplateId: snap?.preferredTemplateId,
    });
    setRecordModalOpen(true);
  };

  const handleConvertWordModalDraftToRecord = (draftRecord: ContractRecord) => {
    setWordExportRecord(null);
    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal({
      displayName: draftRecord.customerName,
      contractNumber: draftRecord.contractNumber,
      contractDate: draftRecord.contractDate,
      customerName: draftRecord.customerName,
      taxId: draftRecord.taxId,
      customerAddress: draftRecord.customerAddress,
      representativeName: draftRecord.representativeName,
      representativeTitle: draftRecord.representativeTitle,
      representativeIdCard: draftRecord.representativeIdCard,
      representativeIdDate: draftRecord.representativeIdDate,
      representativeIdPlace: draftRecord.representativeIdPlace,
      customerPhone: draftRecord.customerPhone,
      customerEmail: draftRecord.customerEmail,
      customerWebsite: draftRecord.customerWebsite,
      customerBankAccount: draftRecord.customerBankAccount,
      customerBankName: draftRecord.customerBankName,
      businessLicenseNo: draftRecord.businessLicenseNo,
      authorizationDoc: draftRecord.authorizationDoc,
      customerCategory: draftRecord.customerCategory,
      registrationType: draftRecord.registrationType,
      handoverContactName: draftRecord.handoverContactName,
      handoverContactTitle: draftRecord.handoverContactTitle,
      handoverContactIdCard: draftRecord.handoverContactIdCard,
      handoverContactIdDate: draftRecord.handoverContactIdDate,
      handoverContactPhone: draftRecord.handoverContactPhone,
      handoverContactEmail: draftRecord.handoverContactEmail,
      services:
        draftRecord.services && draftRecord.services.length > 0
          ? draftRecord.services
          : draftRecord.service
            ? [draftRecord.service]
            : [],
      serviceQty: draftRecord.serviceQty,
      packageName: draftRecord.packageName,
      cycleMonths: draftRecord.cycleMonths,
      feePreTax: draftRecord.feePreTax,
      taxRatePct: draftRecord.taxRatePct,
      serviceTaxOverride: draftRecord.serviceTaxOverride,
      equipmentFee: draftRecord.equipmentFee,
      equipmentQty: draftRecord.equipmentQty,
      preferredTemplateId: draftRecord.preferredTemplateId,
    });
    setRecordModalOpen(true);
  };

  const handleCreateRecordFromQuote = (
    quote: QuoteTemplateMeta,
    selectedPkg?: QuotePackageItem
  ) => {
    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillDraftForModal(null);
    setPrefillQuoteForModal({
      quoteId: quote.id,
      selectedPackageId: selectedPkg?.id,
      name: quote.name,
      serviceName: selectedPkg?.serviceName || quote.serviceName,
      packageName: selectedPkg?.packageName || quote.packageName,
      cycleMonths: selectedPkg?.cycleMonths ?? quote.cycleMonths,
      feePreTax: selectedPkg?.feePreTax ?? quote.feePreTax,
      equipmentFee: selectedPkg?.equipmentFee ?? quote.equipmentFee,
      equipmentQty: selectedPkg?.equipmentQty ?? quote.equipmentQty,
      packages: quote.packages,
      note: selectedPkg?.note || quote.note,
      fileName: quote.fileName,
      mimeType: quote.mimeType,
      sizeBytes: quote.sizeBytes,
    });
    setRecordModalOpen(true);
  };

  const handleUpdateContractNumberRegistry = async (params: {
    sourceType: 'record' | 'draft';
    recordId?: string;
    generatedContractId?: string;
    nextContractNumber: string;
  }) => {
    const cleanNo = params.nextContractNumber.trim();
    const touchedGenIds = new Set<string>();

    if (params.sourceType === 'record' && params.recordId) {
      const target = records.find((r) => r.id === params.recordId);
      if (!target) return;
      if (isRecordLocked(target, lockedPeriods)) {
        showToast('Kỳ lương của hợp đồng này đã Chốt sổ, không thể sửa số hợp đồng.', 'warning');
        return;
      }

      const updated: ContractRecord = {
        ...target,
        updatedAt: new Date().toISOString(),
      };
      if (cleanNo) {
        updated.contractNumber = cleanNo;
      } else {
        delete updated.contractNumber;
      }

      const nextRecords = records
        .map((r) => (r.id === updated.id ? updated : r))
        .sort(compareRecordsByContractDateAsc);
      setRecords(nextRecords);
      if (wordExportRecord && wordExportRecord.id === updated.id) {
        setWordExportRecord(updated);
      }
      await executeCloudMutation({ type: 'upsertRecord', record: updated });

      if (cleanNo) {
        rememberContractNumberPattern(parseRecordServices(updated), cleanNo, updated.contractDate);
      }

      for (const gc of generatedContracts) {
        if (gc.recordId === updated.id || gc.convertedRecordId === updated.id) {
          touchedGenIds.add(gc.id);
          await updateGeneratedContractNumber(gc.id, cleanNo, targetUsername);
        }
      }
    }

    if (params.generatedContractId && !touchedGenIds.has(params.generatedContractId)) {
      const gcTarget = generatedContracts.find((g) => g.id === params.generatedContractId);
      if (gcTarget && cleanNo) {
        const svcs = String(gcTarget.serviceName || '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
        rememberContractNumberPattern(svcs, cleanNo, gcTarget.contractDateISO);
      }
      await updateGeneratedContractNumber(params.generatedContractId, cleanNo, targetUsername);
      touchedGenIds.add(params.generatedContractId);
    }

    if (touchedGenIds.size > 0) {
      await reloadGeneratedContracts();
    }

    showToast(
      cleanNo
        ? `Đã lưu số hợp đồng "${cleanNo}" và ghi nhớ mẫu gợi ý cho dịch vụ này.`
        : 'Đã xóa số hợp đồng.',
      'success'
    );
  };

  const buildAiDraftPrefill = (draft: AiIntakeFormDraft): DraftConversionPrefill => ({
    contractNumber: draft.contractNumber.trim() || undefined,
    contractDate: draft.contractDate || getTodayISODate(),
    customerName: draft.customerName.trim(),
    taxId: draft.taxId.trim(),
    customerAddress: draft.customerAddress.trim() || undefined,
    representativeName: draft.representativeName.trim() || undefined,
    representativeTitle: draft.representativeTitle.trim() || undefined,
    representativeIdCard: draft.representativeIdCard.trim() || undefined,
    representativeIdDate: draft.representativeIdDate.trim() || undefined,
    representativeIdPlace: draft.representativeIdPlace.trim() || undefined,
    customerPhone: draft.customerPhone.trim() || undefined,
    customerEmail: draft.customerEmail.trim() || undefined,
    customerCategory: draft.customerCategory || 'INDIVIDUAL_IN_ORG',
    registrationType: draft.registrationType || 'NEW',
    handoverContactName: draft.handoverContactName.trim() || undefined,
    handoverContactTitle: draft.handoverContactTitle.trim() || undefined,
    handoverContactIdCard: draft.handoverContactIdCard.trim() || undefined,
    handoverContactIdDate: draft.handoverContactIdDate.trim() || undefined,
    handoverContactPhone: draft.handoverContactPhone.trim() || undefined,
    handoverContactEmail: draft.handoverContactEmail.trim() || undefined,
    services: draft.services,
    serviceQty: parseVnIntegerInput(draft.serviceQty, 1, 1),
    packageName: draft.packageName.trim() || undefined,
    cycleMonths: Math.max(0, Math.round(Number(draft.cycleMonths) || 0)),
    feePreTax: Math.max(0, Number(draft.feePreTax) || 0),
    taxRatePct: resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT),
    ...(draft.serviceTaxOverride.trim() !== ''
      ? { serviceTaxOverride: parseVnIntegerInput(draft.serviceTaxOverride, 0, 0) }
      : {}),
    equipmentFee: Math.max(0, Number(draft.equipmentFee) || 0),
    equipmentQty: Math.max(0, Math.round(Number(draft.equipmentQty) || 0)),
    note: draft.note.trim() || undefined,
  });

  const handleAiCreateWorkRecord = async (
    draft: AiIntakeFormDraft,
    options: { openWordExportAfterSave: boolean; openFullModal: boolean }
  ) => {
    const cleanName = draft.customerName.trim();
    const cleanTax = draft.taxId.trim();

    if (draft.saveToCustomerDirectory && (cleanName || cleanTax)) {
      await handleUpsertSavedCustomer({
        customerName: cleanName || cleanTax,
        taxId: cleanTax,
        customerAddress: draft.customerAddress.trim(),
        representativeName: draft.representativeName.trim(),
        representativeTitle: draft.representativeTitle.trim(),
        representativeIdCard: draft.representativeIdCard.trim(),
        representativeIdDate: draft.representativeIdDate.trim(),
        representativeIdPlace: draft.representativeIdPlace.trim(),
        customerPhone: draft.customerPhone.trim(),
        customerEmail: draft.customerEmail.trim(),
        customerCategory: draft.customerCategory,
        handoverContactName: draft.handoverContactName.trim(),
        handoverContactTitle: draft.handoverContactTitle.trim(),
        handoverContactIdCard: draft.handoverContactIdCard.trim(),
        handoverContactIdDate: draft.handoverContactIdDate.trim(),
        handoverContactPhone: draft.handoverContactPhone.trim(),
        handoverContactEmail: draft.handoverContactEmail.trim(),
        attachments: [],
      });
    }

    const feeVal = Math.max(0, Number(draft.feePreTax) || 0);
    const targetContractDate = draft.contractDate || getTodayISODate();
    const targetMonth = getYearMonth(targetContractDate);

    if (
      !options.openFullModal &&
      cleanName &&
      draft.services.length > 0 &&
      feeVal > 0 &&
      !isPeriodLocked(targetMonth, lockedPeriods)
    ) {
      const payload: ContractRecord = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        contractDate: targetContractDate,
        docStatus: docStatuses[0] || 'Đủ hồ sơ',
        paymentCode: '',
        subscriberCode: '',
        services: [...draft.services],
        service: draft.services.join(', '),
        taxId: cleanTax,
        customerName: cleanName,
        ...(draft.customerAddress.trim() ? { customerAddress: draft.customerAddress.trim() } : {}),
        ...(draft.representativeName.trim()
          ? { representativeName: draft.representativeName.trim() }
          : {}),
        ...(draft.representativeTitle.trim()
          ? { representativeTitle: draft.representativeTitle.trim() }
          : {}),
        ...(draft.representativeIdCard.trim()
          ? { representativeIdCard: draft.representativeIdCard.trim() }
          : {}),
        ...(draft.representativeIdDate.trim()
          ? { representativeIdDate: draft.representativeIdDate.trim() }
          : {}),
        ...(draft.representativeIdPlace.trim()
          ? { representativeIdPlace: draft.representativeIdPlace.trim() }
          : {}),
        ...(draft.customerPhone.trim() ? { customerPhone: draft.customerPhone.trim() } : {}),
        ...(draft.customerEmail.trim() ? { customerEmail: draft.customerEmail.trim() } : {}),
        ...(draft.contractNumber.trim() ? { contractNumber: draft.contractNumber.trim() } : {}),
        customerCategory: draft.customerCategory || 'INDIVIDUAL_IN_ORG',
        registrationType: draft.registrationType || 'NEW',
        ...(draft.handoverContactName.trim()
          ? { handoverContactName: draft.handoverContactName.trim() }
          : {}),
        ...(draft.handoverContactTitle.trim()
          ? { handoverContactTitle: draft.handoverContactTitle.trim() }
          : {}),
        ...(draft.handoverContactIdCard.trim()
          ? { handoverContactIdCard: draft.handoverContactIdCard.trim() }
          : {}),
        ...(draft.handoverContactIdDate.trim()
          ? { handoverContactIdDate: draft.handoverContactIdDate.trim() }
          : {}),
        ...(draft.handoverContactPhone.trim()
          ? { handoverContactPhone: draft.handoverContactPhone.trim() }
          : {}),
        ...(draft.handoverContactEmail.trim()
          ? { handoverContactEmail: draft.handoverContactEmail.trim() }
          : {}),
        cycleMonths: Math.max(0, Math.round(Number(draft.cycleMonths) || 0)),
        serviceQty: parseVnIntegerInput(draft.serviceQty, 1, 1),
        packageName: draft.packageName.trim(),
        feePreTax: feeVal,
        taxRatePct: resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT),
        ...(draft.serviceTaxOverride.trim() !== ''
          ? { serviceTaxOverride: parseVnIntegerInput(draft.serviceTaxOverride, 0, 0) }
          : {}),
        equipmentFee: Math.max(0, Number(draft.equipmentFee) || 0),
        equipmentQty: Math.max(0, Math.round(Number(draft.equipmentQty) || 0)),
        invoiceDate: '',
        invoiceNo: '',
        paymentDate: '',
        unitSalaryPct: 10,
        commissionPct: 0,
        note: draft.note.trim(),
      };

      setWorkspaceMenu('records');
      await handleSaveRecord(payload, false, {
        openWordExport: options.openWordExportAfterSave,
      });
      return;
    }

    if (isPeriodLocked(targetMonth, lockedPeriods)) {
      showToast(
        `Kỳ lương tháng ${formatPeriodLabel(targetMonth)} đã Chốt sổ. Vui lòng chọn ngày hợp đồng khác trong biểu mẫu.`,
        'warning'
      );
    } else if (!options.openFullModal && feeVal <= 0) {
      showToast(
        'Vui lòng nhập Phí DV trước thuế để lưu công việc (hoặc bổ sung ngay trong biểu mẫu).',
        'info'
      );
    }

    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal(buildAiDraftPrefill(draft));
    setRecordModalOpen(true);
  };

  const handleAiExportContractOnly = async (draft: AiIntakeFormDraft) => {
    const cleanName = draft.customerName.trim();
    const cleanTax = draft.taxId.trim();
    if (!cleanName && !cleanTax) {
      showToast('Vui lòng nhập Tên khách hàng hoặc Mã số thuế trước khi xuất hợp đồng.', 'warning');
      return;
    }

    if (draft.saveToCustomerDirectory && (cleanName || cleanTax)) {
      await handleUpsertSavedCustomer({
        customerName: cleanName || cleanTax,
        taxId: cleanTax,
        customerAddress: draft.customerAddress.trim(),
        representativeName: draft.representativeName.trim(),
        representativeTitle: draft.representativeTitle.trim(),
        representativeIdCard: draft.representativeIdCard.trim(),
        representativeIdDate: draft.representativeIdDate.trim(),
        representativeIdPlace: draft.representativeIdPlace.trim(),
        customerPhone: draft.customerPhone.trim(),
        customerEmail: draft.customerEmail.trim(),
        customerCategory: draft.customerCategory,
        handoverContactName: draft.handoverContactName.trim(),
        handoverContactTitle: draft.handoverContactTitle.trim(),
        handoverContactIdCard: draft.handoverContactIdCard.trim(),
        handoverContactIdDate: draft.handoverContactIdDate.trim(),
        handoverContactPhone: draft.handoverContactPhone.trim(),
        handoverContactEmail: draft.handoverContactEmail.trim(),
        attachments: [],
      });
    }

    const svcs = draft.services.length > 0 ? draft.services : [services[0] || 'VNPT-CA'];
    const draftRecord: ContractRecord = {
      id: `draft_customer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      contractDate: draft.contractDate || getTodayISODate(),
      paymentCode: '',
      subscriberCode: '',
      taxId: cleanTax,
      customerName: cleanName || cleanTax,
      customerAddress: draft.customerAddress.trim(),
      representativeName: draft.representativeName.trim(),
      representativeTitle: draft.representativeTitle.trim(),
      representativeIdCard: draft.representativeIdCard.trim(),
      representativeIdDate: draft.representativeIdDate.trim(),
      representativeIdPlace: draft.representativeIdPlace.trim(),
      customerPhone: draft.customerPhone.trim(),
      customerEmail: draft.customerEmail.trim(),
      contractNumber: draft.contractNumber.trim(),
      customerCategory: draft.customerCategory || 'INDIVIDUAL_IN_ORG',
      registrationType: draft.registrationType || 'NEW',
      handoverContactName: draft.handoverContactName.trim(),
      handoverContactTitle: draft.handoverContactTitle.trim(),
      handoverContactIdCard: draft.handoverContactIdCard.trim(),
      handoverContactIdDate: draft.handoverContactIdDate.trim(),
      handoverContactPhone: draft.handoverContactPhone.trim(),
      handoverContactEmail: draft.handoverContactEmail.trim(),
      service: svcs.join(', '),
      services: svcs,
      serviceQty: parseVnIntegerInput(draft.serviceQty, 1, 1),
      packageName: draft.packageName.trim(),
      cycleMonths: Math.max(0, Math.round(Number(draft.cycleMonths) || 0)),
      feePreTax: Math.max(0, Number(draft.feePreTax) || 0),
      taxRatePct: resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT),
      ...(draft.serviceTaxOverride.trim() !== ''
        ? { serviceTaxOverride: parseVnIntegerInput(draft.serviceTaxOverride, 0, 0) }
        : {}),
      equipmentFee: Math.max(0, Number(draft.equipmentFee) || 0),
      equipmentQty: Math.max(0, Math.round(Number(draft.equipmentQty) || 0)),
      invoiceDate: '',
      invoiceNo: '',
      paymentDate: '',
      docStatus: docStatuses[0] || 'Chờ ký',
      unitSalaryPct: 10,
      commissionPct: 0,
      note: draft.note.trim(),
    };
    setWordExportRecord(draftRecord);
  };

  const handleSyncRecordFromDirectory = async (
    rec: ContractRecord,
    dir: CustomerDirectoryItem
  ) => {
    if (isRecordLocked(rec, lockedPeriods)) {
      showToast('Kỳ lương của hợp đồng này đã Chốt sổ, không thể đồng bộ.', 'warning');
      return;
    }
    const updated: ContractRecord = {
      ...rec,
      customerName: rec.customerName?.trim() || dir.customerName,
      taxId: rec.taxId?.trim() || dir.taxId,
      customerAddress: rec.customerAddress?.trim() || dir.customerAddress || '',
      representativeName: rec.representativeName?.trim() || dir.representativeName || '',
      representativeTitle: rec.representativeTitle?.trim() || dir.representativeTitle || '',
      representativeIdCard: rec.representativeIdCard?.trim() || dir.representativeIdCard || '',
      representativeIdDate: rec.representativeIdDate?.trim() || dir.representativeIdDate || '',
      representativeIdPlace: rec.representativeIdPlace?.trim() || dir.representativeIdPlace || '',
      customerPhone: rec.customerPhone?.trim() || dir.customerPhone || '',
      customerEmail: rec.customerEmail?.trim() || dir.customerEmail || '',
      handoverContactName: rec.handoverContactName?.trim() || dir.handoverContactName || '',
      handoverContactTitle: rec.handoverContactTitle?.trim() || dir.handoverContactTitle || '',
      handoverContactPhone: rec.handoverContactPhone?.trim() || dir.handoverContactPhone || '',
      handoverContactEmail: rec.handoverContactEmail?.trim() || dir.handoverContactEmail || '',
      updatedAt: new Date().toISOString(),
    };
    setRecords((prev) =>
      prev.map((r) => (r.id === updated.id ? updated : r)).sort(compareRecordsByContractDateAsc)
    );
    await executeCloudMutation({ type: 'upsertRecord', record: updated });
    showToast(`Đã đồng bộ thông tin Bên A từ Danh bạ cho "${updated.customerName}".`, 'success');
  };

  const handleBulkSyncFromDirectory = async (
    items: Array<{ record: ContractRecord; dir: CustomerDirectoryItem }>
  ) => {
    const updatedList: ContractRecord[] = [];
    const nowIso = new Date().toISOString();

    items.forEach(({ record: rec, dir }) => {
      if (isRecordLocked(rec, lockedPeriods)) return;
      updatedList.push({
        ...rec,
        customerName: rec.customerName?.trim() || dir.customerName,
        taxId: rec.taxId?.trim() || dir.taxId,
        customerAddress: rec.customerAddress?.trim() || dir.customerAddress || '',
        representativeName: rec.representativeName?.trim() || dir.representativeName || '',
        representativeTitle: rec.representativeTitle?.trim() || dir.representativeTitle || '',
        representativeIdCard: rec.representativeIdCard?.trim() || dir.representativeIdCard || '',
        representativeIdDate: rec.representativeIdDate?.trim() || dir.representativeIdDate || '',
        representativeIdPlace: rec.representativeIdPlace?.trim() || dir.representativeIdPlace || '',
        customerPhone: rec.customerPhone?.trim() || dir.customerPhone || '',
        customerEmail: rec.customerEmail?.trim() || dir.customerEmail || '',
        handoverContactName: rec.handoverContactName?.trim() || dir.handoverContactName || '',
        handoverContactTitle: rec.handoverContactTitle?.trim() || dir.handoverContactTitle || '',
        handoverContactPhone: rec.handoverContactPhone?.trim() || dir.handoverContactPhone || '',
        handoverContactEmail: rec.handoverContactEmail?.trim() || dir.handoverContactEmail || '',
        updatedAt: nowIso,
      });
    });

    if (updatedList.length === 0) {
      showToast('Không có hồ sơ mở khóa nào cần đồng bộ.', 'info');
      return;
    }

    const updatedMap = new Map(updatedList.map((u) => [u.id, u]));
    setRecords((prev) =>
      prev.map((r) => updatedMap.get(r.id) || r).sort(compareRecordsByContractDateAsc)
    );
    for (const upd of updatedList) {
      await executeCloudMutation({ type: 'upsertRecord', record: upd });
    }
    showToast(`Đã đồng bộ thông tin Bên A cho ${updatedList.length} hồ sơ từ Danh bạ.`, 'success');
  };

  const handleOpenAiAssistantTab = (tab: AiHubTab = 'zalo') => {
    const safeTab: AiHubTab = !isAdminUser && tab === 'telegram' ? 'zalo' : tab;
    setAiHubInitialTab(safeTab);
    setAiHubTabRequestKey((k) => k + 1);
    setWorkspaceMenu('aiAssistant');
  };

  const buildDraftFromRoutedItem = (item: TelegramInboxItem): AiIntakeFormDraft => {
    const p = item.parsed;
    const tax = item.taxLookup;
    const normalizeLoose = (s: string) =>
      String(s || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
    const parsedTax = (p.taxId || tax?.taxId || '').trim();
    const parsedTaxDigits = parsedTax.replace(/[\s-]+/g, '').toLowerCase();
    const parsedLooseName = normalizeLoose(p.customerName || tax?.customerName || '');
    const matchedSaved = savedCustomers.find((c) => {
      const cTax = String(c.taxId || '').replace(/[\s-]+/g, '').toLowerCase();
      if (parsedTaxDigits && cTax && parsedTaxDigits === cTax) return true;
      if (!parsedLooseName || parsedLooseName.length < 3) return false;
      const cName = normalizeLoose(c.customerName || '');
      if (!cName) return false;
      return cName === parsedLooseName || cName.includes(parsedLooseName) || parsedLooseName.includes(cName);
    });

    const resolvedTax = (parsedTax || matchedSaved?.taxId || '').trim();
    const resolvedSvcs =
      Array.isArray(p.services) && p.services.length > 0
        ? p.services
        : p.serviceName
          ? [p.serviceName]
          : services[0]
            ? [services[0]]
            : [];
    const cleanTaxDigits = resolvedTax.replace(/[\s-]+/g, '');
    const existingContractCount = resolvedTax
      ? records.filter(
          (r) => String(r.taxId || '').replace(/[\s-]+/g, '').toLowerCase() === cleanTaxDigits.toLowerCase()
        ).length
      : 0;
    return {
      zaloRawText: item.rawText || '',
      aiSummaryNote: p.summaryNote || '',
      customerMatchMode: matchedSaved ? 'EXISTING' : tax?.found ? 'NEW_TAX_FOUND' : 'NEW_MANUAL',
      existingContractCount,
      taxId: resolvedTax,
      customerName: (matchedSaved?.customerName || p.customerName || tax?.customerName || '').trim(),
      customerAddress: (p.customerAddress || tax?.address || matchedSaved?.customerAddress || '').trim(),
      representativeName: (p.representativeName || tax?.representativeName || matchedSaved?.representativeName || '').trim(),
      representativeTitle: (p.representativeTitle || matchedSaved?.representativeTitle || '').trim(),
      representativeIdCard: (p.representativeIdCard || matchedSaved?.representativeIdCard || '').trim(),
      representativeIdDate: (matchedSaved?.representativeIdDate || '').trim(),
      representativeIdPlace: (matchedSaved?.representativeIdPlace || '').trim(),
      customerPhone: (p.phone || matchedSaved?.customerPhone || '').trim(),
      customerEmail: (p.email || matchedSaved?.customerEmail || '').trim(),
      customerCategory:
        matchedSaved?.customerCategory || (/^\d{12}$/.test(cleanTaxDigits) ? 'INDIVIDUAL' : 'ORG'),
      handoverContactName: (p.handoverContactName || matchedSaved?.handoverContactName || '').trim(),
      handoverContactTitle: (matchedSaved?.handoverContactTitle || '').trim(),
      handoverContactIdCard: (matchedSaved?.handoverContactIdCard || '').trim(),
      handoverContactIdDate: (matchedSaved?.handoverContactIdDate || '').trim(),
      handoverContactPhone: (p.handoverContactPhone || matchedSaved?.handoverContactPhone || '').trim(),
      handoverContactEmail: (matchedSaved?.handoverContactEmail || '').trim(),
      services: resolvedSvcs,
      registrationType: p.registrationType === 'RENEW' ? 'RENEW' : 'NEW',
      packageName: (p.packageName || '').trim(),
      cycleMonths: String(p.cycleMonths || 12),
      serviceQty: String(p.serviceQty || 1),
      feePreTax: String(Math.max(0, Math.round(Number(p.feePreTax) || 0))),
      taxRatePct: String(DEFAULT_TAX_RATE_PCT),
      serviceTaxOverride: '',
      equipmentFee: String(Math.max(0, Math.round(Number(p.equipmentFee) || 0))),
      equipmentQty: String(Math.max(0, Math.round(Number(p.equipmentQty) || 0))),
      contractDate: getTodayISODate(),
      contractNumber: '',
      note: (p.note || p.summaryNote || '').trim(),
      saveToCustomerDirectory: true,
    };
  };

  const handleActionRoutedPersonalContract = async (
    item: TelegramInboxItem,
    mode: 'saveWord' | 'modal' | 'complete' | 'delete' | 'reject' | 'restore',
    reasonText?: string
  ) => {
    const cleanReason = String(reasonText || '').trim();
    if (mode === 'reject' && !cleanReason) {
      showToast('Vui lòng nhập lý do từ chối trước khi xác nhận.', 'warning');
      return;
    }
    setRoutedContractBusyId(item.id);
    try {
      if (mode === 'restore') {
        const updated = await updateTelegramInboxStatus(item.id, 'NEW', '');
        setAllSubAccountChatbotItems((prev) =>
          prev.map((it) => (it.id === updated.id ? updated : it))
        );
        showToast('Đã khôi phục yêu cầu về mục Chưa hoàn tất.', 'info');
        return;
      }
      if (mode === 'complete' || mode === 'delete' || mode === 'reject') {
        const res = await dismissTelegramInboxItem(item.id, {
          action: mode,
          ...(cleanReason ? { reason: cleanReason } : {}),
        });
        const nextStatus: TelegramInboxItem['status'] =
          mode === 'complete' ? 'LINKED' : mode === 'reject' ? 'REJECTED' : 'DELETED';
        setAllSubAccountChatbotItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? res.item || {
                  ...it,
                  status: nextStatus,
                  ...(cleanReason ? { dismissedReason: cleanReason } : {}),
                  dismissedAt: new Date().toISOString(),
                }
              : it
          )
        );
        setInProgressRoutedIds((prev) => {
          if (!prev[item.id]) return prev;
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
        if (rejectingContractId === item.id) {
          setRejectingContractId('');
          setRejectReasonDraft('');
        }
        if (mode === 'complete') {
          showToast(
            res.telegramNotified
              ? 'Đã xác nhận hoàn thành và báo về Bot Telegram.'
              : 'Đã xác nhận hoàn thành yêu cầu hợp đồng.',
            'success'
          );
        } else if (mode === 'reject') {
          showToast(
            res.telegramNotified
              ? 'Đã từ chối, lưu thống kê và gửi lý do về Bot Telegram.'
              : 'Đã từ chối và lưu thống kê yêu cầu hợp đồng.',
            'info'
          );
        } else {
          showToast(
            res.telegramNotified
              ? 'Đã xóa khỏi chờ xử lý và thông báo về Bot Telegram.'
              : 'Đã xóa khỏi danh sách chờ xử lý.',
            'info'
          );
        }
        return;
      }

      // Opening form or generating Word keeps the item in the pending list
      // until the user explicitly confirms "Đã hoàn thành", "Từ chối", or "Xóa".
      const draft = buildDraftFromRoutedItem(item);
      await handleAiCreateWorkRecord(draft, {
        openFullModal: mode === 'modal',
        openWordExportAfterSave: mode === 'saveWord',
      });
      setInProgressRoutedIds((prev) => ({
        ...prev,
        [item.id]:
          mode === 'saveWord' ? 'Đã tạo & xuất Word — bấm Đã hoàn thành để đóng' : 'Đang xử lý',
      }));
      if (mode === 'modal') {
        showToast(
          'Đã mở form hợp đồng. Nếu thoát giữa chừng bạn vẫn có thể mở lại; bấm "Đã hoàn thành" khi xử lý xong.',
          'info'
        );
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể xử lý hợp đồng này.', 'error');
    } finally {
      setRoutedContractBusyId('');
    }
  };

  const handleApplyTaxFix = async (
    payload: ApplyTaxFixPayload
  ): Promise<ApplyTaxFixOutcome> => {
    const normTargetTax = normalizeEnterpriseTaxInput(payload.taxId);
    const nowIso = new Date().toISOString();
    let updatedDirectory = false;
    let updatedRecords = 0;
    let skippedLocked = 0;

    // 1. Update matching saved customer directory entry (preserve all existing legal/contact fields)
    const matchingSaved = savedCustomers.find(
      (c) => normalizeEnterpriseTaxInput(c.taxId || '') === normTargetTax
    );
    if (matchingSaved) {
      await handleUpsertSavedCustomer({
        ...matchingSaved,
        customerName: payload.officialName,
        customerAddress:
          payload.updateAddress && payload.officialAddress
            ? payload.officialAddress
            : matchingSaved.customerAddress || '',
        attachments: matchingSaved.attachments || [],
        replaceEmptyFields: true,
      });
      updatedDirectory = true;
    }

    // 2. Update unlocked matching contract records
    const toUpdate: ContractRecord[] = [];
    for (const rec of records) {
      if (normalizeEnterpriseTaxInput(rec.taxId || '') !== normTargetTax) continue;
      if (isRecordLocked(rec, lockedPeriods)) {
        skippedLocked += 1;
        continue;
      }
      toUpdate.push({
        ...rec,
        customerName: payload.officialName,
        ...(payload.updateAddress && payload.officialAddress
          ? { customerAddress: payload.officialAddress }
          : {}),
        updatedAt: nowIso,
      });
    }

    if (toUpdate.length > 0) {
      const updateMap = new Map(toUpdate.map((u) => [u.id, u]));
      setRecords((prev) =>
        prev.map((r) => updateMap.get(r.id) || r).sort(compareRecordsByContractDateAsc)
      );
      for (const upd of toUpdate) {
        await executeCloudMutation({ type: 'upsertRecord', record: upd });
      }
      updatedRecords = toUpdate.length;
    }

    return {
      updatedRecords,
      updatedDirectory,
      skippedLocked,
    };
  };

  const handleSaveCustomerFromOldDoc = async (draft: OldContractImportDraft) => {
    const cleanName = draft.customerName.trim();
    const cleanTax = draft.taxId.trim();
    if (!cleanName && !cleanTax) {
      showToast('Vui lòng điền Tên đơn vị hoặc Mã số thuế trước khi lưu Danh bạ.', 'warning');
      return;
    }
    await handleUpsertSavedCustomer({
      customerName: cleanName || cleanTax,
      taxId: cleanTax,
      customerAddress: draft.customerAddress.trim(),
      representativeName: draft.representativeName.trim(),
      representativeTitle: draft.representativeTitle.trim(),
      representativeIdCard: draft.representativeIdCard.trim(),
      representativeIdDate: draft.representativeIdDate.trim(),
      representativeIdPlace: draft.representativeIdPlace.trim(),
      customerPhone: draft.customerPhone.trim(),
      customerEmail: draft.customerEmail.trim(),
      customerCategory: draft.customerCategory,
      handoverContactName: draft.handoverContactName.trim(),
      handoverContactTitle: draft.handoverContactTitle.trim(),
      handoverContactIdCard: draft.handoverContactIdCard.trim(),
      handoverContactPhone: draft.handoverContactPhone.trim(),
      handoverContactEmail: draft.handoverContactEmail.trim(),
      attachments: [],
    });
    showToast(`Đã lưu "${cleanName || cleanTax}" vào Danh bạ khách hàng.`, 'success');
  };

  const handleImportOldContractRecord = async (
    draft: OldContractImportDraft,
    options: { openFullModal: boolean }
  ) => {
    const cleanName = draft.customerName.trim();
    const cleanTax = draft.taxId.trim();
    if (draft.saveToCustomerDirectory && (cleanName || cleanTax)) {
      await handleUpsertSavedCustomer({
        customerName: cleanName || cleanTax,
        taxId: cleanTax,
        customerAddress: draft.customerAddress.trim(),
        representativeName: draft.representativeName.trim(),
        representativeTitle: draft.representativeTitle.trim(),
        representativeIdCard: draft.representativeIdCard.trim(),
        representativeIdDate: draft.representativeIdDate.trim(),
        representativeIdPlace: draft.representativeIdPlace.trim(),
        customerPhone: draft.customerPhone.trim(),
        customerEmail: draft.customerEmail.trim(),
        customerCategory: draft.customerCategory,
        handoverContactName: draft.handoverContactName.trim(),
        handoverContactTitle: draft.handoverContactTitle.trim(),
        handoverContactIdCard: draft.handoverContactIdCard.trim(),
        handoverContactPhone: draft.handoverContactPhone.trim(),
        handoverContactEmail: draft.handoverContactEmail.trim(),
        attachments: [],
      });
    }

    const feeVal = Math.max(0, Number(draft.feePreTax) || 0);
    const targetContractDate = draft.contractDate || getTodayISODate();
    const targetMonth = getYearMonth(targetContractDate);

    if (
      !options.openFullModal &&
      cleanName &&
      draft.services.length > 0 &&
      feeVal > 0 &&
      !isPeriodLocked(targetMonth, lockedPeriods)
    ) {
      const payload: ContractRecord = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        contractDate: targetContractDate,
        docStatus: docStatuses[0] || 'Đủ hồ sơ',
        paymentCode: draft.paymentCode.trim(),
        subscriberCode: draft.subscriberCode.trim(),
        services: [...draft.services],
        service: draft.services.join(', '),
        taxId: cleanTax,
        customerName: cleanName,
        ...(draft.customerAddress.trim() ? { customerAddress: draft.customerAddress.trim() } : {}),
        ...(draft.representativeName.trim()
          ? { representativeName: draft.representativeName.trim() }
          : {}),
        ...(draft.representativeTitle.trim()
          ? { representativeTitle: draft.representativeTitle.trim() }
          : {}),
        ...(draft.representativeIdCard.trim()
          ? { representativeIdCard: draft.representativeIdCard.trim() }
          : {}),
        ...(draft.representativeIdDate.trim()
          ? { representativeIdDate: draft.representativeIdDate.trim() }
          : {}),
        ...(draft.representativeIdPlace.trim()
          ? { representativeIdPlace: draft.representativeIdPlace.trim() }
          : {}),
        ...(draft.customerPhone.trim() ? { customerPhone: draft.customerPhone.trim() } : {}),
        ...(draft.customerEmail.trim() ? { customerEmail: draft.customerEmail.trim() } : {}),
        ...(draft.contractNumber.trim() ? { contractNumber: draft.contractNumber.trim() } : {}),
        customerCategory: draft.customerCategory || 'INDIVIDUAL_IN_ORG',
        registrationType: draft.registrationType || 'NEW',
        ...(draft.handoverContactName.trim()
          ? { handoverContactName: draft.handoverContactName.trim() }
          : {}),
        ...(draft.handoverContactTitle.trim()
          ? { handoverContactTitle: draft.handoverContactTitle.trim() }
          : {}),
        ...(draft.handoverContactIdCard.trim()
          ? { handoverContactIdCard: draft.handoverContactIdCard.trim() }
          : {}),
        ...(draft.handoverContactPhone.trim()
          ? { handoverContactPhone: draft.handoverContactPhone.trim() }
          : {}),
        ...(draft.handoverContactEmail.trim()
          ? { handoverContactEmail: draft.handoverContactEmail.trim() }
          : {}),
        cycleMonths: Math.max(0, Math.round(Number(draft.cycleMonths) || 0)),
        serviceQty: parseVnIntegerInput(draft.serviceQty, 1, 1),
        packageName: draft.packageName.trim(),
        feePreTax: feeVal,
        taxRatePct: resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT),
        ...(draft.serviceTaxOverride.trim() !== ''
          ? { serviceTaxOverride: parseVnIntegerInput(draft.serviceTaxOverride, 0, 0) }
          : {}),
        equipmentFee: Math.max(0, Number(draft.equipmentFee) || 0),
        equipmentQty: Math.max(0, Math.round(Number(draft.equipmentQty) || 0)),
        invoiceDate: draft.invoiceDate.trim(),
        invoiceNo: draft.invoiceNo.trim(),
        paymentDate: '',
        unitSalaryPct: 10,
        commissionPct: 0,
        note: draft.note.trim(),
      };
      setWorkspaceMenu('records');
      await handleSaveRecord(payload, false);
      return;
    }

    if (isPeriodLocked(targetMonth, lockedPeriods)) {
      showToast(
        `Kỳ lương tháng ${formatPeriodLabel(targetMonth)} đã Chốt sổ. Vui lòng chọn ngày hợp đồng khác trong biểu mẫu.`,
        'warning'
      );
    } else if (!options.openFullModal && feeVal <= 0) {
      showToast(
        'Vui lòng bổ sung Phí DV trước thuế hoặc Dịch vụ trong biểu mẫu chi tiết.',
        'info'
      );
    }

    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal({
      displayName: cleanName || cleanTax,
      contractNumber: draft.contractNumber.trim() || undefined,
      contractDate: targetContractDate,
      customerName: cleanName,
      taxId: cleanTax,
      customerAddress: draft.customerAddress.trim() || undefined,
      representativeName: draft.representativeName.trim() || undefined,
      representativeTitle: draft.representativeTitle.trim() || undefined,
      representativeIdCard: draft.representativeIdCard.trim() || undefined,
      representativeIdDate: draft.representativeIdDate.trim() || undefined,
      representativeIdPlace: draft.representativeIdPlace.trim() || undefined,
      customerPhone: draft.customerPhone.trim() || undefined,
      customerEmail: draft.customerEmail.trim() || undefined,
      customerCategory: draft.customerCategory || 'INDIVIDUAL_IN_ORG',
      registrationType: draft.registrationType || 'NEW',
      handoverContactName: draft.handoverContactName.trim() || undefined,
      handoverContactTitle: draft.handoverContactTitle.trim() || undefined,
      handoverContactIdCard: draft.handoverContactIdCard.trim() || undefined,
      handoverContactPhone: draft.handoverContactPhone.trim() || undefined,
      handoverContactEmail: draft.handoverContactEmail.trim() || undefined,
      services: draft.services,
      serviceQty: parseVnIntegerInput(draft.serviceQty, 1, 1),
      packageName: draft.packageName.trim() || undefined,
      cycleMonths: Math.max(0, Math.round(Number(draft.cycleMonths) || 0)),
      feePreTax: feeVal,
      taxRatePct: resolveTaxRatePct(draft.taxRatePct, DEFAULT_TAX_RATE_PCT),
      ...(draft.serviceTaxOverride.trim() !== ''
        ? { serviceTaxOverride: parseVnIntegerInput(draft.serviceTaxOverride, 0, 0) }
        : {}),
      equipmentFee: Math.max(0, Number(draft.equipmentFee) || 0),
      equipmentQty: Math.max(0, Math.round(Number(draft.equipmentQty) || 0)),
      paymentCode: draft.paymentCode.trim() || undefined,
      subscriberCode: draft.subscriberCode.trim() || undefined,
      invoiceNo: draft.invoiceNo.trim() || undefined,
      invoiceDate: draft.invoiceDate.trim() || undefined,
      note: draft.note.trim() || undefined,
    });
    setRecordModalOpen(true);
  };

  const handleAiBulkMarkPaid = async (
    updates: Array<{ recordId: string; paymentDate: string }>
  ) => {
    const updateMap = new Map(updates.map((u) => [u.recordId, u.paymentDate]));
    const updatedList: ContractRecord[] = [];
    let skippedLockedCount = 0;
    const nowIso = new Date().toISOString();

    records.forEach((rec) => {
      const nextPayDate = updateMap.get(rec.id);
      if (!nextPayDate) return;
      if (isRecordLocked(rec, lockedPeriods) || isPeriodLocked(getYearMonth(nextPayDate), lockedPeriods)) {
        skippedLockedCount += 1;
        return;
      }
      updatedList.push({
        ...rec,
        paymentDate: nextPayDate,
        updatedAt: nowIso,
      });
    });

    if (updatedList.length === 0) {
      showToast(
        skippedLockedCount > 0
          ? 'Các hồ sơ được chọn thuộc kỳ lương đã Chốt sổ, không thể gạch nợ.'
          : 'Không có hồ sơ hợp lệ để gạch nợ.',
        'warning'
      );
      return;
    }

    const updatedRecordMap = new Map(updatedList.map((r) => [r.id, r]));
    setRecords((prev) =>
      prev.map((r) => updatedRecordMap.get(r.id) || r).sort(compareRecordsByContractDateAsc)
    );
    for (const upd of updatedList) {
      await executeCloudMutation({ type: 'upsertRecord', record: upd });
    }
    showToast(
      `Đã gạch nợ thành công ${updatedList.length} hồ sơ${
        skippedLockedCount > 0 ? ` (bỏ qua ${skippedLockedCount} hồ sơ đã khóa kỳ)` : ''
      }.`,
      'success'
    );
  };

  const handleAiCreateUpsellRecord = (params: {
    baseRecord: ContractRecord;
    serviceName: string;
    packageName?: string;
    feePreTax?: number;
    registrationType: 'NEW' | 'RENEW';
  }) => {
    const { baseRecord, serviceName, packageName, feePreTax, registrationType } = params;
    const today = getTodayISODate();
    const svcs = serviceName.trim() ? [serviceName.trim()] : parseRecordServices(baseRecord);
    const suggestedNo = suggestNextContractNumber(
      svcs,
      today,
      records,
      generatedContracts
    );
    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal({
      displayName: baseRecord.customerName,
      contractNumber: suggestedNo || undefined,
      contractDate: today,
      customerName: baseRecord.customerName,
      taxId: baseRecord.taxId,
      customerAddress: baseRecord.customerAddress || undefined,
      representativeName: baseRecord.representativeName || undefined,
      representativeTitle: baseRecord.representativeTitle || undefined,
      representativeIdCard: baseRecord.representativeIdCard || undefined,
      representativeIdDate: baseRecord.representativeIdDate || undefined,
      representativeIdPlace: baseRecord.representativeIdPlace || undefined,
      customerPhone: baseRecord.customerPhone || undefined,
      customerEmail: baseRecord.customerEmail || undefined,
      customerCategory: baseRecord.customerCategory || 'INDIVIDUAL_IN_ORG',
      registrationType,
      handoverContactName: baseRecord.handoverContactName || undefined,
      handoverContactTitle: baseRecord.handoverContactTitle || undefined,
      handoverContactIdCard: baseRecord.handoverContactIdCard || undefined,
      handoverContactIdDate: baseRecord.handoverContactIdDate || undefined,
      handoverContactPhone: baseRecord.handoverContactPhone || undefined,
      handoverContactEmail: baseRecord.handoverContactEmail || undefined,
      services: svcs,
      serviceQty: 1,
      packageName: packageName?.trim() || undefined,
      cycleMonths: 12,
      feePreTax: feePreTax && feePreTax > 0 ? feePreTax : undefined,
    });
    setRecordModalOpen(true);
  };

  const handleApplyAiQuotePlan = async (params: {
    plan: AiQuotePlanOption;
    customer?: CustomerDirectoryItem | null;
    customerNameInput: string;
    taxIdInput: string;
    openWordExportAfterSave: boolean;
  }) => {
    const { plan, customer, customerNameInput, taxIdInput, openWordExportAfterSave } = params;
    const today = getTodayISODate();
    const svcs = plan.services.length > 0 ? plan.services : [services[0] || 'VNPT-CA'];
    const cleanName = (customer?.customerName || customerNameInput || '').trim();
    const cleanTax = (customer?.taxId || taxIdInput || '').trim();
    const suggestedNo = suggestNextContractNumber(
      svcs,
      today,
      records,
      generatedContracts
    );

    if (
      openWordExportAfterSave &&
      cleanName &&
      plan.feePreTax > 0 &&
      !isPeriodLocked(getYearMonth(today), lockedPeriods)
    ) {
      const payload: ContractRecord = {
        id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        contractDate: today,
        docStatus: docStatuses[0] || 'Đủ hồ sơ',
        paymentCode: '',
        subscriberCode: '',
        services: svcs,
        service: svcs.join(', '),
        taxId: cleanTax,
        customerName: cleanName,
        ...(customer?.customerAddress ? { customerAddress: customer.customerAddress } : {}),
        ...(customer?.representativeName
          ? { representativeName: customer.representativeName }
          : {}),
        ...(customer?.representativeTitle
          ? { representativeTitle: customer.representativeTitle }
          : {}),
        ...(customer?.representativeIdCard
          ? { representativeIdCard: customer.representativeIdCard }
          : {}),
        ...(customer?.representativeIdDate
          ? { representativeIdDate: customer.representativeIdDate }
          : {}),
        ...(customer?.representativeIdPlace
          ? { representativeIdPlace: customer.representativeIdPlace }
          : {}),
        ...(customer?.customerPhone ? { customerPhone: customer.customerPhone } : {}),
        ...(customer?.customerEmail ? { customerEmail: customer.customerEmail } : {}),
        ...(suggestedNo ? { contractNumber: suggestedNo } : {}),
        customerCategory: customer?.customerCategory || 'INDIVIDUAL_IN_ORG',
        registrationType: 'NEW',
        ...(customer?.handoverContactName
          ? { handoverContactName: customer.handoverContactName }
          : {}),
        ...(customer?.handoverContactTitle
          ? { handoverContactTitle: customer.handoverContactTitle }
          : {}),
        ...(customer?.handoverContactPhone
          ? { handoverContactPhone: customer.handoverContactPhone }
          : {}),
        ...(customer?.handoverContactEmail
          ? { handoverContactEmail: customer.handoverContactEmail }
          : {}),
        cycleMonths: Math.max(0, plan.cycleMonths),
        serviceQty: Math.max(1, plan.serviceQty),
        packageName: plan.packageName,
        feePreTax: Math.max(0, plan.feePreTax),
        equipmentFee: Math.max(0, plan.equipmentFee),
        equipmentQty: Math.max(0, plan.equipmentQty),
        invoiceDate: '',
        invoiceNo: '',
        paymentDate: '',
        unitSalaryPct: 10,
        commissionPct: 0,
        note: plan.planName,
      };
      setWorkspaceMenu('records');
      await handleSaveRecord(payload, false, { openWordExport: true });
      return;
    }

    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal({
      displayName: cleanName || plan.planName,
      contractNumber: suggestedNo || undefined,
      contractDate: today,
      customerName: cleanName,
      taxId: cleanTax,
      customerAddress: customer?.customerAddress || undefined,
      representativeName: customer?.representativeName || undefined,
      representativeTitle: customer?.representativeTitle || undefined,
      representativeIdCard: customer?.representativeIdCard || undefined,
      representativeIdDate: customer?.representativeIdDate || undefined,
      representativeIdPlace: customer?.representativeIdPlace || undefined,
      customerPhone: customer?.customerPhone || undefined,
      customerEmail: customer?.customerEmail || undefined,
      customerCategory: customer?.customerCategory || 'INDIVIDUAL_IN_ORG',
      registrationType: 'NEW',
      handoverContactName: customer?.handoverContactName || undefined,
      handoverContactTitle: customer?.handoverContactTitle || undefined,
      handoverContactPhone: customer?.handoverContactPhone || undefined,
      handoverContactEmail: customer?.handoverContactEmail || undefined,
      services: svcs,
      serviceQty: Math.max(1, plan.serviceQty),
      packageName: plan.packageName,
      cycleMonths: Math.max(0, plan.cycleMonths),
      feePreTax: Math.max(0, plan.feePreTax),
      equipmentFee: Math.max(0, plan.equipmentFee),
      equipmentQty: Math.max(0, plan.equipmentQty),
      note: plan.planName,
    });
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

  const handleContractDateHeaderTouchEnd = (e: React.TouchEvent) => {
    const now = Date.now();
    if (now - lastContractDateHeaderTapRef.current < 350) {
      lastContractDateHeaderTapRef.current = 0;
      e.preventDefault();
      toggleContractDateSort();
    } else {
      lastContractDateHeaderTapRef.current = now;
    }
  };

  const handleToggleQuickPayment = async (recordId: string) => {
    const rec = records.find((r) => r.id === recordId);
    if (!rec) return;

    if (!canEditPaymentDate(rec, lockedPeriods)) {
      showToast(
        'Kỳ thanh toán của hợp đồng này đã Chốt sổ. Không thể đổi trạng thái thanh toán.',
        'warning'
      );
      return;
    }

    const currentlyPaid = Boolean(rec.paymentDate && rec.paymentDate.trim());
    const hasInvoiceDate = Boolean(rec.invoiceDate && rec.invoiceDate.trim());

    let nextPayDate = '';
    let nextInvoiceDate = rec.invoiceDate || '';
    if (!currentlyPaid) {
      const targetISO = getDefaultDateInPeriod(selectedPeriod);
      const targetPeriod = getYearMonth(targetISO);
      if (isPeriodLocked(targetPeriod, lockedPeriods)) {
        showToast(
          `Kỳ lương tháng ${formatPeriodLabel(targetPeriod)} đã Chốt sổ, không thể ghi nhận thanh toán mới.`,
          'error'
        );
        return;
      }
      if (!hasInvoiceDate) {
        if (!canEditInvoiceDate(rec, lockedPeriods)) {
          showToast('Chưa có ngày hóa đơn — không thể xác nhận thanh toán.', 'warning');
          return;
        }
        nextInvoiceDate = targetISO;
      }
      nextPayDate = targetISO;
      showToast(
        !hasInvoiceDate
          ? `Đã thu hôm nay (${formatDateVN(targetISO)}) & tự điền ngày xuất HĐ.`
          : `Đã chuyển sang Đã TT • Ngày thanh toán: ${formatDateVN(targetISO)} (Tính HH kỳ T${formatPeriodLabel(targetPeriod)})`,
        'success'
      );
    } else {
      showToast('Đã chuyển trạng thái về Chưa TT và xóa ngày thanh toán.', 'info');
    }

    const updatedRecord: ContractRecord = {
      ...rec,
      invoiceDate: nextInvoiceDate,
      paymentDate: nextPayDate,
      updatedAt: new Date().toISOString(),
    };
    const nextRecords = records
      .map((r) => (r.id === recordId ? updatedRecord : r))
      .sort(compareRecordsByContractDateAsc);
    setRecords(nextRecords);
    await executeCloudMutation({ type: 'upsertRecord', record: updatedRecord });
  };

  const handleQuickFillTodayInvoiceDate = (rec: ContractRecord): string | void => {
    if (!canEditInvoiceDate(rec, lockedPeriods)) {
      showToast('Kỳ hóa đơn của hợp đồng này đã Chốt sổ. Không thể chỉnh sửa trực tiếp.', 'warning');
      return;
    }
    const targetIso = getDefaultDateInPeriod(selectedPeriod);
    if (isPeriodLocked(getYearMonth(targetIso), lockedPeriods)) {
      showToast(
        `Ngày xuất hóa đơn thuộc kỳ lương tháng ${formatPeriodLabel(getYearMonth(targetIso))} đã Chốt sổ.`,
        'error'
      );
      return;
    }
    const targetVN = formatDateVN(targetIso);
    void handleInlineFieldUpdate(rec.id, 'invoiceDate', targetIso);
    return targetVN;
  };

  const handleQuickFillTodayPaymentDate = (rec: ContractRecord): string | void => {
    if (!canEditPaymentDate(rec, lockedPeriods)) {
      showToast('Kỳ thanh toán của hợp đồng này đã Chốt sổ. Không thể chỉnh sửa trực tiếp.', 'warning');
      return;
    }
    const hasInvoiceDate = Boolean(rec.invoiceDate && rec.invoiceDate.trim());
    if (!hasInvoiceDate && !canEditInvoiceDate(rec, lockedPeriods)) {
      showToast('Kỳ hóa đơn của hợp đồng này đã Chốt sổ — không thể tự điền ngày xuất hóa đơn.', 'warning');
      return;
    }
    const targetIso = getDefaultDateInPeriod(selectedPeriod);
    if (isPeriodLocked(getYearMonth(targetIso), lockedPeriods)) {
      showToast(
        `Kỳ lương tháng ${formatPeriodLabel(getYearMonth(targetIso))} đã Chốt sổ.`,
        'error'
      );
      return;
    }
    const targetVN = formatDateVN(targetIso);
    void handleInlineFieldUpdate(rec.id, 'paymentDate', targetIso);
    return targetVN;
  };

  const handlePruneExpiredTrash = useCallback(async () => {
    const validTrash = pruneExpiredTrashItems(latestWorkspaceRef.current.trashedRecords);
    if (validTrash.length !== latestWorkspaceRef.current.trashedRecords.length) {
      setTrashedRecords(validTrash);
      await executeCloudMutation({ type: 'pruneExpiredTrash' });
    }
  }, [executeCloudMutation]);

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
        await executeCloudMutation({
          type: 'moveRecordToTrash',
          recordId: rec.id,
          fallbackRecord: rec,
          deletedAt: nowIso,
        });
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
      await executeCloudMutation({ type: 'pruneExpiredTrash' });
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
    await executeCloudMutation({ type: 'restoreTrashRecord', recordId });
    showToast(`Đã khôi phục hợp đồng "${targetItem.record.customerName}".`, 'success');
  };

  const handleRestoreAllTrash = async () => {
    const nowMs = Date.now();
    const validTrash = pruneExpiredTrashItems(trashedRecords, nowMs);
    if (validTrash.length === 0) {
      setTrashedRecords([]);
      await executeCloudMutation({ type: 'pruneExpiredTrash' });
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
    await executeCloudMutation({ type: 'restoreAllTrash', lockedPeriods });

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
        await executeCloudMutation({ type: 'deleteTrashRecord', recordId });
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
        await executeCloudMutation({ type: 'emptyTrash' });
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
    await executeCloudMutation({ type: 'addService', value: serviceName });
    return serviceName;
  };

  const handleAddCustomOption = async (val: string) => {
    if (customOptionModalType === 'service') {
      const exists = services.some((s) => s.toLowerCase() === val.toLowerCase());
      if (!exists) {
        const nextServices = [...services, val];
        setServices(nextServices);
        await executeCloudMutation({ type: 'addService', value: val });
      }
      showToast(`Đã thêm dịch vụ "${val}" vào danh sách.`, 'success');
    } else if (customOptionModalType === 'docStatus') {
      const exists = docStatuses.some((st) => st.toLowerCase() === val.toLowerCase());
      if (!exists) {
        const nextDocs = [...docStatuses, val];
        setDocStatuses(nextDocs);
        await executeCloudMutation({ type: 'addDocStatus', value: val });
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
      await executeCloudMutation({ type: 'renameService', oldValue: oldVal, newValue: newVal });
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
      await executeCloudMutation({ type: 'renameDocStatus', oldValue: oldVal, newValue: newVal });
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
      await executeCloudMutation({ type: 'deleteService', value: removed });
      showToast(`Đã xóa mục "${removed}" khỏi danh sách.`, 'info');
    } else if (customOptionModalType === 'docStatus') {
      if (docStatuses.length <= 1) {
        showToast('Cần giữ lại ít nhất 1 mục trong danh mục.', 'warning');
        return;
      }
      const removed = docStatuses[index];
      const nextDocs = docStatuses.filter((_, idx) => idx !== index);
      setDocStatuses(nextDocs);
      await executeCloudMutation({ type: 'deleteDocStatus', value: removed });
      showToast(`Đã xóa mục "${removed}" khỏi danh sách.`, 'info');
    }
  };

  // KPI toggles
  const toggleSingleKpiMetric = (metricId: KpiMetricId) => {
    const validIds = new Set<KpiMetricId>(KPI_METRICS_CONFIG.map((m) => m.id));
    const currentValid = KPI_METRICS_CONFIG.filter((m) =>
      kpiVisibleIds.includes(m.id) && validIds.has(m.id)
    ).map((m) => m.id);

    if (currentValid.includes(metricId)) {
      if (currentValid.length <= 1) {
        showToast('Cần hiển thị ít nhất 1 chỉ số tổng quan.', 'warning');
        return;
      }
      const next = currentValid.filter((id) => id !== metricId);
      setKpiVisibleIds(next);
      safeStorage.setItem(KPI_VISIBLE_STORAGE_KEY, JSON.stringify(next));
    } else {
      const next = Array.from(new Set([...currentValid, metricId]));
      setKpiVisibleIds(next);
      safeStorage.setItem(KPI_VISIBLE_STORAGE_KEY, JSON.stringify(next));
    }
  };

  const selectAllKpiMetrics = () => {
    const allIds = KPI_METRICS_CONFIG.map((m) => m.id);
    setKpiVisibleIds(allIds);
    safeStorage.setItem(KPI_VISIBLE_STORAGE_KEY, JSON.stringify(allIds));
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
    setFilterCarryOverOnly(false);
    handleSelectPeriod('ALL');
    showToast('Đã đặt lại toàn bộ bộ lọc về mặc định.', 'info');
  };

  const handleToggleStatusBucket = (bucket: StatusBucketKey) => {
    const isSamePaid =
      bucket === 'PAID' && filterPaymentStatus === 'PAID' && filterInvoiceStatus === 'ALL';
    const isSameBilledUnpaid =
      bucket === 'BILLED_UNPAID' &&
      filterInvoiceStatus === 'BILLED' &&
      filterPaymentStatus === 'UNPAID';
    const isSameUnbilled =
      bucket === 'UNBILLED' && filterInvoiceStatus === 'UNBILLED' && filterPaymentStatus === 'ALL';

    if (isSamePaid || isSameBilledUnpaid || isSameUnbilled) {
      setFilterInvoiceStatus('ALL');
      setFilterPaymentStatus('ALL');
      return;
    }

    if (bucket === 'PAID') {
      setFilterInvoiceStatus('ALL');
      setFilterPaymentStatus('PAID');
    } else if (bucket === 'BILLED_UNPAID') {
      setFilterInvoiceStatus('BILLED');
      setFilterPaymentStatus('UNPAID');
    } else {
      setFilterInvoiceStatus('UNBILLED');
      setFilterPaymentStatus('ALL');
    }
  };

  const handleToggleRenewalBucket = (bucket: RenewalBucketKey) => {
    setFilterRenewalStatus((prev) => (prev === bucket ? 'ALL' : bucket));
  };

  const toggleContractDateSort = () => {
    setContractDateSortOrder((prev) => {
      const next = prev === 'asc' ? 'desc' : 'asc';
      safeStorage.setItem(CONTRACT_DATE_SORT_STORAGE_KEY, next);
      showToast(
        next === 'asc'
          ? 'Đã sắp xếp Ngày tạo HĐ: A-Z (Cũ đến mới).'
          : 'Đã sắp xếp Ngày tạo HĐ: Z-A (Mới đến cũ).',
        'info'
      );
      return next;
    });
  };

  // Payslip Lock / Inline Unit Header / Profile Save
  const handleToggleLockPeriod = async (ym: string) => {
    const currentlyLocked = isPeriodLocked(ym, lockedPeriods);
    const nextLocked = { ...lockedPeriods, [ym]: !currentlyLocked };
    setLockedPeriods(nextLocked);
    await executeCloudMutation({
      type: 'toggleLockPeriod',
      period: ym,
      locked: !currentlyLocked,
    });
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
    await executeCloudMutation({ type: 'updateFields', fields: { unitHeader: clean } });
    showToast('Đã cập nhật tên đơn vị trên phiếu lương!', 'success');
  };

  const handleSavePreparerSignature = async (patch: {
    preparerSignatureDataUrl?: string;
    preparerSignatureSigned?: boolean;
  }) => {
    const fields: Partial<UserAccountData> = {};
    if (patch.preparerSignatureDataUrl !== undefined) {
      fields.preparerSignatureDataUrl = patch.preparerSignatureDataUrl;
    }
    if (patch.preparerSignatureSigned !== undefined) {
      fields.preparerSignatureSigned = Boolean(patch.preparerSignatureSigned);
    }
    if (Object.keys(fields).length === 0) return;

    if (isViewingMember) {
      setViewedMemberProfile((prev) => ({ ...prev, ...fields }));
    } else {
      setActiveUserProfile((prev) => ({ ...prev, ...fields }));
    }

    await executeCloudMutation({ type: 'updateFields', fields });

    if (patch.preparerSignatureDataUrl === '') {
      showToast('Đã xóa chữ ký Người lập phiếu.', 'info');
    } else if (patch.preparerSignatureSigned === true) {
      showToast('Đã ký chữ ký vào mục Người lập phiếu!', 'success');
    } else if (patch.preparerSignatureSigned === false && patch.preparerSignatureDataUrl === undefined) {
      showToast('Đã bỏ ký khỏi phiếu lương (vẫn giữ chữ ký đã lưu).', 'info');
    } else {
      showToast('Đã lưu chữ ký Người lập phiếu!', 'success');
    }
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

    await executeCloudMutation({
      type: 'updateFields',
      fields: {
        displayName,
        employeeCode: cleanProfile.employeeCode,
        phoneNumber: cleanProfile.phoneNumber,
        jobTitle: cleanProfile.jobTitle,
        workplace: cleanProfile.workplace,
        unitHeader: cleanProfile.unitHeader,
        approverTitle: cleanProfile.approverTitle,
        approverJobTitle: cleanProfile.approverJobTitle,
        approverName: cleanProfile.approverName,
        preparerSignatureDataUrl: cleanProfile.preparerSignatureDataUrl || '',
        preparerSignatureSigned: Boolean(cleanProfile.preparerSignatureSigned),
      },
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
        phoneNumber: member.phoneNumber || '',
        jobTitle: member.jobTitle || '',
        workplace: member.workplace || '',
        unitHeader: member.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: member.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: member.approverJobTitle || '',
        approverName: member.approverName || '',
        preparerSignatureDataUrl: member.preparerSignatureDataUrl || '',
        preparerSignatureSigned: Boolean(member.preparerSignatureSigned),
      })
    );

    const sortedRecs = (Array.isArray(member.records) ? member.records : [])
      .slice()
      .sort(compareRecordsByContractDateAsc);
    setRecords(sortedRecs);
    setTrashedRecords(pruneExpiredTrashItems(member.trashedRecords));
    setSavedCustomers(Array.isArray(member.savedCustomers) ? member.savedCustomers : []);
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
    const resolvedMemberTarget = resolveMonthlyTargetValue(member.monthlyTarget, member.username);
    setMonthlyTarget(resolvedMemberTarget);
    safeStorage.setItem(`vnpt_rev_target_v1_${member.username}`, String(resolvedMemberTarget));
    setSelectedPeriod('ALL');
    const cur = latestWorkspaceRef.current;
    void appendAuditLog(member.username, {
      actorUsername: cur.activeUsername || 'admin',
      actorDisplayName: cur.activeProfileName || 'Quản trị viên',
      targetUsername: member.username,
      targetDisplayName: member.displayName || member.username,
      category: 'account',
      action: 'Admin truy cập giám sát bảng số liệu',
      summary: `Mở xem dữ liệu làm việc của @${member.username}`,
    });
    showToast(
      `Đang xem bảng số liệu của ${member.displayName || member.username} (@${member.username}).`,
      'info'
    );
  };

  const handleExitMemberView = async () => {
    setViewedMemberUsername('');
    setViewedMemberDisplayName('');
    setViewedMemberProfile(createDefaultProfile());
    setRecords([]);
    setTrashedRecords([]);
    setSavedCustomers([]);
    setServices([...DEFAULT_SERVICES]);
    setDocStatuses([...DEFAULT_DOC_STATUSES]);
    setLockedPeriods({});
    setSelectedPeriod('ALL');
    showToast('Đã quay về Cổng Điều Hành Quản Trị.', 'info');
  };

  // Excel Template, Import & Export
  const downloadExcelTemplate = async () => {
    try {
      const XLSX = await import('xlsx');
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
          SoLuongDichVu: 1,
          ThueGTGT_Pct: 8,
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
    } catch {
      showToast('Không thể tải bộ xuất Excel lúc này. Vui lòng thử lại.', 'error');
    }
  };

  const handleExcelImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const buffer = ev.target?.result;
        if (!buffer) return;
        const XLSX = await import('xlsx');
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
            serviceQty: parseVnIntegerInput(
              String(row['SoLuongDichVu'] || row['SL dịch vụ'] || row['SL DV'] || '1'),
              1,
              1
            ),
            feePreTax,
            taxRatePct: resolveTaxRatePct(
              String(
                row['ThueGTGT_Pct'] ??
                  row['Thuế (%)'] ??
                  row['ThueGTGT'] ??
                  row['Thuế GTGT'] ??
                  DEFAULT_TAX_RATE_PCT
              ),
              DEFAULT_TAX_RATE_PCT
            ),
            ...(row['TienThue_VND'] !== undefined && String(row['TienThue_VND']).trim() !== ''
              ? {
                  serviceTaxOverride: parseVnIntegerInput(
                    String(row['TienThue_VND']),
                    0,
                    0
                  ),
                }
              : {}),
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
          await executeCloudMutation({ type: 'bulkAddRecords', records: additions });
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

  const handleQuickInvoiceFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setQuickInvoiceParsing(true);
    try {
      const { parseEInvoiceFile } = await import('./utils/invoiceParser');
      const parsed = await parseEInvoiceFile(file);
      setEditingRecord(null);
      setPrefillCustomerForModal(null);
      setPrefillDraftForModal(null);
      setPrefillQuoteForModal(null);
      setPrefillInvoiceForModal(parsed);
      setRecordModalOpen(true);
      showToast(
        `Đã đọc hóa đơn ${parsed.sourceType === 'xml' ? 'XML' : 'PDF'}${
          parsed.invoiceNo ? ` số ${parsed.invoiceNo}` : ''
        }. Vui lòng kiểm tra & lưu hợp đồng.`,
        'success'
      );
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Không thể đọc file hóa đơn điện tử.';
      showToast(msg, 'error');
    } finally {
      setQuickInvoiceParsing(false);
    }
  };

  const handleExportToExcel = () => {
    setExcelExportModalOpen(true);
  };

  const buildBackupBlob = useCallback(() => {
    const backupPayload = {
      exportedAt: new Date().toISOString(),
      username: targetUsername,
      profile: targetProfile,
      records,
      trashedRecords: pruneExpiredTrashItems(trashedRecords),
      savedCustomers,
      services,
      docStatuses,
      lockedPeriods,
    };
    const blob = new Blob([JSON.stringify(backupPayload, null, 2)], {
      type: 'application/json',
    });
    return {
      blob,
      fileName: `VNPT_Backup_${targetUsername}_${getTodayISODate()}.json`,
    };
  }, [
    targetUsername,
    targetProfile,
    records,
    trashedRecords,
    savedCustomers,
    services,
    docStatuses,
    lockedPeriods,
  ]);

  const autoDriveBackupInFlightRef = useRef(false);
  useEffect(() => {
    if (
      !activeUsername ||
      isAdminPortalMode ||
      !driveConnected ||
      !targetUsername ||
      autoDriveBackupInFlightRef.current
    ) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (cancelled || autoDriveBackupInFlightRef.current) return;
      void loadGoogleDriveSafe().then((gd) => {
        if (cancelled || !gd || autoDriveBackupInFlightRef.current) return;
        if (!gd.shouldRunLoginDriveBackup(targetUsername)) return;
        autoDriveBackupInFlightRef.current = true;
        const { blob, fileName } = buildBackupBlob();
        void gd
          .uploadBlobToVnptDrive({
            blob,
            fileName,
            mimeType: 'application/json',
          })
          .then(() => {
            gd.markLoginDriveBackupDone(targetUsername);
            showToast(`Đã tự động đồng bộ sao lưu lên Drive VNPT (${fileName})`, 'success');
          })
          .catch(() => {
            // Silent skip on background auto-backup error
          })
          .finally(() => {
            autoDriveBackupInFlightRef.current = false;
          });
      });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    activeUsername,
    isAdminPortalMode,
    driveConnected,
    targetUsername,
    buildBackupBlob,
    showToast,
  ]);

  const handleDownloadBackupJson = () => {
    const { blob, fileName } = buildBackupBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã tạo file sao lưu dữ liệu thành công!', 'success');
  };

  const handleRestoreBackup = async (
    payload: WorkspaceBackupPayload,
    mode: BackupRestoreMode
  ) => {
    let nextRecords: ContractRecord[];
    let nextCustomers: SavedCustomerEntry[];
    let nextServices: string[];
    let nextDocStatuses: string[];
    let nextLockedPeriods: Record<string, boolean>;

    if (mode === 'replace') {
      nextRecords = [...payload.records].sort(compareRecordsByContractDateAsc);
      nextCustomers = [...payload.savedCustomers];
      nextServices = payload.services.length > 0 ? [...payload.services] : services;
      nextDocStatuses = payload.docStatuses.length > 0 ? [...payload.docStatuses] : docStatuses;
      nextLockedPeriods = { ...payload.lockedPeriods };
    } else {
      const recMap = new Map<string, ContractRecord>();
      records.forEach((r) => recMap.set(r.id, r));
      payload.records.forEach((r) => {
        if (!recMap.has(r.id)) recMap.set(r.id, r);
      });
      nextRecords = Array.from(recMap.values()).sort(compareRecordsByContractDateAsc);

      const custMap = new Map<string, SavedCustomerEntry>();
      savedCustomers.forEach((c) => custMap.set(c.id, c));
      payload.savedCustomers.forEach((c) => {
        if (!custMap.has(c.id)) custMap.set(c.id, c);
      });
      nextCustomers = Array.from(custMap.values());

      nextServices = Array.from(new Set([...services, ...payload.services]));
      nextDocStatuses = Array.from(new Set([...docStatuses, ...payload.docStatuses]));
      nextLockedPeriods = { ...lockedPeriods, ...payload.lockedPeriods };
    }

    setRecords(nextRecords);
    setSavedCustomers(nextCustomers);
    setServices(nextServices);
    setDocStatuses(nextDocStatuses);
    setLockedPeriods(nextLockedPeriods);

    await executeCloudMutation({
      type: 'updateFields',
      fields: {
        records: nextRecords,
        savedCustomers: nextCustomers,
        services: nextServices,
        docStatuses: nextDocStatuses,
        lockedPeriods: nextLockedPeriods,
      },
    });

    showToast(
      mode === 'replace'
        ? `Đã khôi phục nguyên trạng ${nextRecords.length} hợp đồng & ${nextCustomers.length} khách hàng!`
        : `Đã gộp an toàn dữ liệu sao lưu (tổng ${nextRecords.length} hợp đồng & ${nextCustomers.length} khách hàng)!`,
      'success'
    );
  };

  const handleCreateContractFromVatCalc = (prefill: QuickVatCalcDraftPrefill) => {
    setEditingRecord(null);
    setPrefillCustomerForModal(null);
    setPrefillInvoiceForModal(null);
    setPrefillQuoteForModal(null);
    setPrefillDraftForModal({
      customerName: '',
      taxId: '',
      serviceQty: Math.max(1, prefill.serviceQty),
      feePreTax: Math.max(0, prefill.feePreTax),
      equipmentFee: Math.max(0, prefill.equipmentFee),
      equipmentQty: prefill.equipmentFee > 0 ? 1 : 0,
      note: `Tính từ máy tính VAT (${prefill.taxRatePct}%)`,
    });
    setRecordModalOpen(true);
  };

  const toggleMobileCard = useCallback((id: string) => {
    setExpandedCardIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  const allMobileCardsExpanded =
    filteredRecords.length > 0 && filteredRecords.every((r) => Boolean(expandedCardIds[r.id]));

  const toggleAllMobileCards = useCallback(() => {
    if (filteredRecords.length === 0) return;
    if (allMobileCardsExpanded) {
      setExpandedCardIds({});
    } else {
      const next: Record<string, boolean> = {};
      filteredRecords.forEach((r) => {
        next[r.id] = true;
      });
      setExpandedCardIds(next);
    }
  }, [filteredRecords, allMobileCardsExpanded]);

  const PRIMARY_KPI_IDS = useMemo(
    () =>
      new Set<KpiMetricId>([
        'totalFeePreTax',
        'unbilledAmount',
        'unpaidAmount',
        'netSalaryTotal',
      ]),
    []
  );

  const getRecordStatusTextClass = (hasInvoiceDate: boolean, isPaid: boolean) => {
    if (!hasInvoiceDate && !isPaid) {
      return 'text-rose-700';
    }
    if (!hasInvoiceDate && isPaid) {
      return 'text-teal-700';
    }
    if (hasInvoiceDate && !isPaid) {
      return 'text-amber-700';
    }
    return 'text-emerald-700';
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
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-slate-900',
    },
    indigo: {
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-[#005aab]',
    },
    red: {
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-rose-700',
    },
    amber: {
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-amber-700',
    },
    emerald: {
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-emerald-700',
    },
    purple: {
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-slate-800',
    },
    slate: {
      card: 'bg-white',
      title: 'text-slate-500',
      val: 'text-slate-900',
    },
  };

  const visibleKpiConfigs = KPI_METRICS_CONFIG.filter((c) => kpiVisibleIds.includes(c.id));
  const kpiColsClass =
    visibleKpiConfigs.length <= 2
      ? 'grid-cols-2'
      : visibleKpiConfigs.length === 3
      ? 'grid-cols-2 sm:grid-cols-3'
      : visibleKpiConfigs.length === 4
      ? 'grid-cols-2 lg:grid-cols-4'
      : visibleKpiConfigs.length === 5
      ? 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5'
      : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-5 2xl:grid-cols-6';

  const userMetaText = [activeUserProfile.employeeCode, activeUserProfile.jobTitle]
    .filter(Boolean)
    .join(' • ');

  const isSelectedPeriodLocked =
    selectedPeriod !== 'ALL' && isPeriodLocked(selectedPeriod, lockedPeriods);
  const activeTrashCount = useMemo(
    () => pruneExpiredTrashItems(trashedRecords).length,
    [trashedRecords]
  );

  const detailRecord = useMemo(
    () => (detailRecordId ? records.find((r) => r.id === detailRecordId) || null : null),
    [detailRecordId, records]
  );
  const detailRecordFilteredIndex = useMemo(
    () => (detailRecord ? filteredRecords.findIndex((r) => r.id === detailRecord.id) : -1),
    [detailRecord, filteredRecords]
  );

  const handleUpdateMonthlyTarget = useCallback(
    async (rawVal: number) => {
      const val = Math.round(rawVal);
      if (!Number.isFinite(val) || val <= 0) return;

      const cur = latestWorkspaceRef.current;
      const owner = (
        (cur.isAdminUser && cur.viewedMemberUsername
          ? cur.viewedMemberUsername
          : cur.activeUsername) || 'default'
      )
        .trim()
        .toLowerCase();

      setMonthlyTarget(val);
      safeStorage.setItem(`vnpt_rev_target_v1_${owner}`, String(val));
      safeStorage.setItem('vnpt_rev_target_v1_default', String(val));

      if (owner && owner !== 'default') {
        const store = getLocalUsersStore();
        if (store[owner]) {
          store[owner] = {
            ...store[owner],
            monthlyTarget: val,
            updatedAt: new Date().toISOString(),
          };
          setLocalUsersStore(store);
        }
        await executeCloudMutation({
          type: 'updateFields',
          fields: { monthlyTarget: val },
        });
      }
      showToast(`Đã lưu chỉ tiêu tháng: ${formatVND(val)}`, 'success');
    },
    [executeCloudMutation, showToast]
  );

  useEffect(() => {
    const owner = (viewedMemberUsername || activeUsername || 'default').trim().toLowerCase();
    const resolved = resolveMonthlyTargetValue(undefined, owner);
    setMonthlyTarget(resolved);
  }, [viewedMemberUsername, activeUsername]);

  useEffect(() => {
    if (!activeUsername || isRestoringSession || mustChangePassword) return;
    const handleGlobalShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
      } else if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setQuickVatCalcOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', handleGlobalShortcut);
    return () => window.removeEventListener('keydown', handleGlobalShortcut);
  }, [activeUsername, isRestoringSession, mustChangePassword]);

  useEffect(() => {
    if (displayMode !== 'table' || isAdminPortalMode || !activeUsername) return;
    const containerEl = tableScrollRef.current;
    if (!containerEl) return;

    // Attach non-passive wheel interceptor ONLY while Shift is held so normal scrolling
    // stays 100% on the browser compositor thread without main-thread wheel blocking.
    let wheelAttached = false;
    const handleShiftWheel = (e: WheelEvent) => {
      if (!e.shiftKey) return;
      if (containerEl.scrollWidth <= containerEl.clientWidth + 2) return;
      const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta !== 0) {
        e.preventDefault();
        containerEl.scrollLeft += delta;
      }
    };
    const attachWheel = () => {
      if (!wheelAttached) {
        wheelAttached = true;
        containerEl.addEventListener('wheel', handleShiftWheel, { passive: false });
      }
    };
    const detachWheel = () => {
      if (wheelAttached) {
        wheelAttached = false;
        containerEl.removeEventListener('wheel', handleShiftWheel);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') attachWheel();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Shift') detachWheel();
    };

    window.addEventListener('keydown', onKeyDown, { passive: true });
    window.addEventListener('keyup', onKeyUp, { passive: true });
    window.addEventListener('blur', detachWheel, { passive: true });

    return () => {
      detachWheel();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', detachWheel);
    };
  }, [displayMode, isAdminPortalMode, activeUsername]);

  const isZenTableActive =
    zenTableMode &&
    displayMode === 'table' &&
    workspaceMenu === 'records' &&
    !isAdminPortalMode &&
    Boolean(activeUsername && !isRestoringSession);

  const tableHScroll = useTableHorizontalScroll(
    tableScrollRef,
    `${displayMode}-${filteredRecords.length}-${workspaceMenu}-${isKpiCollapsed}-${compactFocusMode}-${isZenTableActive}`
  );

  return (
    <div className={`min-h-screen flex flex-col ${compactFocusMode ? 'compact-smooth-mode' : ''}`}>
      <ToastContainer toasts={toasts} />
      <OfflineIndicator />

      <Suspense fallback={null}>
        {confirmState.open && (
          <ConfirmModal
            open={confirmState.open}
            title={confirmState.title}
            message={confirmState.message}
            mode={confirmState.mode || 'confirm'}
            onCancel={() =>
              setConfirmState({ open: false, title: '', message: '', mode: 'confirm', onConfirm: null })
            }
            onConfirm={async () => {
              const cb = confirmState.onConfirm;
              setConfirmState({ open: false, title: '', message: '', mode: 'confirm', onConfirm: null });
              if (cb) await cb();
            }}
          />
        )}

        {!activeUsername && !isRestoringSession && (
          <AuthScreen
            onLoginSuccess={enterWorkspace}
            idleLogoutMessage={idleLogoutNotice}
            onClearIdleLogoutMessage={() => setIdleLogoutNotice('')}
            themeMode={themeMode}
            onToggleThemeMode={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            accentTheme={accentTheme}
            onChangeAccentTheme={(next) => setAccentTheme(next)}
          />
        )}

        {sidebarOpen && (
          <LeftSidebarDrawer
            open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        activeUsername={activeUsername}
        activeDisplayName={activeProfileName}
        userMetaText={userMetaText}
        isAdminUser={isAdminUser}
        isAdminPortalMode={isAdminPortalMode}
        adminActiveTab={adminPortalTab}
        onSelectAdminTab={(tab) => setAdminPortalTab(tab)}
        selectedPeriod={selectedPeriod}
        availablePeriods={availablePeriods}
        lockedPeriods={lockedPeriods}
        onSelectPeriod={(ym) => setSelectedPeriod(ym)}
        onToggleLockPeriod={(ym) => void handleToggleLockPeriod(ym)}
        displayMode={displayMode}
        onToggleDisplayMode={() => {
          const next = displayMode === 'table' ? 'card' : 'table';
          setDisplayMode(next);
          safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, next);
        }}
        contractDateSortOrder={contractDateSortOrder}
        onToggleSortOrder={toggleContractDateSort}
        records={records}
        filteredRecords={filteredRecords}
        totals={totals}
        isKpiCollapsed={isKpiCollapsed}
        onToggleKpiCollapsed={() => {
          const next = !isKpiCollapsed;
          setIsKpiCollapsed(next);
          safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, String(next));
        }}
        dashboardChartsOpen={dashboardChartsOpen}
        renewalNeedActionCount={renewalNeedActionCount}
        activeTrashCount={activeTrashCount}
        autoSaveStatus={autoSaveStatus}
        onToggleDashboardCharts={() => {
          if (isKpiCollapsed) {
            setIsKpiCollapsed(false);
            safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, 'false');
            setDashboardChartsOpen(true);
            safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, 'true');
          } else {
            const next = !dashboardChartsOpen;
            setDashboardChartsOpen(next);
            safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, String(next));
          }
        }}
        onQuickFilterStatusBucket={(bucket) => {
          handleToggleStatusBucket(bucket);
          showToast('Đã lọc bảng theo trạng thái hóa đơn / thu tiền.', 'info');
        }}
        onQuickFilterRenewal={() => {
          setFilterRenewalStatus((prev) => (prev === 'NEED_RENEWAL' ? 'ALL' : 'NEED_RENEWAL'));
          showToast('Đã lọc danh sách hợp đồng cần gia hạn.', 'info');
        }}
        onQuickFilterIncompleteDocs={() => {
          setFilterDocStatus((prev) => (prev === 'INCOMPLETE' ? 'ALL' : 'INCOMPLETE'));
          showToast('Đã lọc danh sách hợp đồng chưa đủ hồ sơ.', 'info');
        }}
        onResetQuickFilters={resetAllFilters}
        hasActiveQuickFilter={activeFilterCount > 0}
        onOpenNewRecord={() => {
          setEditingRecord(null);
          setPrefillCustomerForModal(null);
          setPrefillInvoiceForModal(null);
          setPrefillDraftForModal(null);
          setPrefillQuoteForModal(null);
          setRecordModalOpen(true);
        }}
        onTriggerQuickInvoiceImport={() => quickInvoiceInputRef.current?.click()}
        onOpenCustomerDirectory={() => setCustomerDirModalOpen(true)}
        onOpenDebtModal={() => setDebtModalOpen(true)}
        onOpenRenewalModal={() => setRenewalModalOpen(true)}
        onOpenPayslipModal={() => setPayslipModalOpen(true)}
        onOpenChatbotContracts={
          !isAdminUser
            ? () => {
                setChatbotContractsModalOpen(true);
                void refreshSubAccountChatbotItems({ showLoading: true });
              }
            : undefined
        }
        chatbotPendingCount={!isAdminUser ? routedPersonalContracts.length : 0}
        onOpenServiceCatalog={() => setCustomOptionModalType('service')}
        onOpenDocStatusCatalog={() => setCustomOptionModalType('docStatus')}
        onOpenApproverSettings={() => setProfileModalState({ open: true, focus: 'approver' })}
        onDownloadExcelTemplate={downloadExcelTemplate}
        onTriggerExcelImport={() => excelImportInputRef.current?.click()}
        onExportExcel={handleExportToExcel}
        onDownloadBackupJson={handleDownloadBackupJson}
        onOpenDriveModal={() => setDriveModalOpen(true)}
        onOpenTrashModal={() => setTrashModalOpen(true)}
        onForceCloudSync={() => {
          if (!targetUsername) return;
          void syncTargetFromCloud(targetUsername, true).then(() => {
            showToast('Đã đồng bộ dữ liệu đám mây mới nhất.', 'success');
          });
        }}
        onOpenProfileModal={() => setProfileModalState({ open: true, focus: 'personal' })}
        onOpenChangePasswordModal={() => setChangePwdModalState({ open: true, forced: false })}
        onOpenAuthorModal={() => setAuthorModalOpen(true)}
        onLogout={handleLogout}
        monthlyTarget={monthlyTarget}
        onUpdateMonthlyTarget={(val) => void handleUpdateMonthlyTarget(val)}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        workspaceMenu={workspaceMenu}
        onSelectWorkspaceMenu={(menu) => setWorkspaceMenu(menu)}
        quotesCount={quotes.length}
        generatedContractsCount={generatedContracts.length}
        wordTemplatesCount={contractWordTemplatesCount}
        draftInvoiceTemplatesCount={draftInvoiceTemplatesCount}
        compactFocusMode={compactFocusMode}
        onToggleCompactFocusMode={toggleCompactFocusMode}
        onOpenQuickVatCalc={() => setQuickVatCalcOpen(true)}
        onOpenDigitalCard={() => setDigitalCardModalOpen(true)}
        onOpenBackupSnapshots={() => setBackupSnapshotModalOpen(true)}
      />
        )}
      </Suspense>

      {/* Hidden Excel File Input (triggered from Left Sidebar Drawer) */}
      <input
        ref={excelImportInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={handleExcelImport}
      />

      {/* MAIN WORKSPACE HEADER (Unified Single-Row Navigation on Desktop; hidden in Zen Table Mode) */}
      {!isZenTableActive && (
      <header
        ref={headerRef}
        className="workspace-header sticky top-0 z-30"
      >
        <div className="relative z-10 max-w-[2400px] mx-auto px-2.5 sm:px-4 lg:px-5 2xl:px-6 h-12 flex items-center justify-between gap-2 sm:gap-2.5">
          {/* Brand + Drawer Trigger */}
          <div className="flex items-center gap-2 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              title="Mở menu điều hướng, báo cáo & biểu đồ phân tích"
              aria-label="Mở menu điều hướng"
              className="boat-rail-btn relative w-8 h-8 rounded-lg header-action-btn flex items-center justify-center shrink-0 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
              {!isAdminPortalMode && renewalNeedActionCount > 0 && (
                <span
                  className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-rose-500 ring-2 ring-[#004b93]"
                  aria-hidden="true"
                />
              )}
            </button>

            <div className="vnpt-header-logo-badge w-8 h-8 rounded-lg bg-white border border-white/80 shadow-xs flex items-center justify-center shrink-0 p-1">
              <VnptLogo />
            </div>

            <div className="min-w-0">
              <h1 className="text-[13px] font-bold text-white tracking-tight leading-tight whitespace-nowrap truncate">
                Quản Lý VNPT
              </h1>
              <div className="flex items-center gap-1 text-[10px] text-sky-100 leading-tight whitespace-nowrap">
                <span className="truncate max-w-[115px] sm:max-w-[160px] font-medium text-white">
                  {activeProfileName || activeUsername || 'Tài khoản'}
                </span>
                <span className="text-sky-300 hidden xl:inline" aria-hidden="true">·</span>
                <span className="text-sky-100/90 truncate max-w-[140px] hidden xl:inline">
                  {isAdminPortalMode
                    ? 'Quản trị hệ thống'
                    : targetProfile.jobTitle || 'Chuyên viên kinh doanh'}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Integrated Workspace Navigation (Single Row — Eliminates Double Bar) */}
          {Boolean(activeUsername && !isRestoringSession && !isAdminPortalMode) && (
            <nav
              aria-label="Điều hướng chính"
              className="hidden lg:flex items-center gap-1 min-w-0"
            >
              <button
                type="button"
                data-active={workspaceMenu === 'records'}
                onClick={() => {
                  setContractMenuOpen(false);
                  setToolsMenuOpen(false);
                  setWorkspaceMenu('records');
                }}
                className={`boat-nav-link-header h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  workspaceMenu === 'records'
                    ? 'bg-white/15 text-white'
                    : 'text-sky-100/90 hover:text-white'
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0 opacity-90" />
                <span>Bảng công việc</span>
                <span className="text-[11px] opacity-75 tabular-nums hidden xl:inline">
                  · {records.length}
                </span>
              </button>

              <div ref={contractMenuRef} className="relative">
                <button
                  type="button"
                  data-active={
                    workspaceMenu === 'quotes' ||
                    workspaceMenu === 'templates' ||
                    workspaceMenu === 'generatedContracts'
                  }
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setContractMenuOpen((prev) => !prev);
                  }}
                  aria-expanded={contractMenuOpen}
                  aria-haspopup="menu"
                  className={`boat-nav-link-header h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    workspaceMenu === 'quotes' ||
                    workspaceMenu === 'templates' ||
                    workspaceMenu === 'generatedContracts'
                      ? 'bg-white/15 text-white'
                      : 'text-sky-100/90 hover:text-white'
                  }`}
                >
                  <FileSignature className="w-3.5 h-3.5 shrink-0 opacity-90" />
                  <span>
                    {workspaceMenu === 'quotes'
                      ? 'Báo giá'
                      : workspaceMenu === 'templates'
                        ? 'Hợp đồng mẫu'
                        : workspaceMenu === 'generatedContracts'
                          ? 'Hợp đồng đã tạo'
                          : 'Hợp đồng & Báo giá'}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-300 ${
                      contractMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {contractMenuOpen && (
                  <div
                    role="menu"
                    className="animate-collapse-reveal absolute left-0 mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 space-y-0.5 text-slate-800"
                  >
                    <div className="px-2.5 py-1 text-[10.5px] font-semibold text-slate-400">
                      Hợp đồng &amp; Chứng từ
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setWorkspaceMenu('quotes');
                        setContractMenuOpen(false);
                      }}
                      className={`boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                        workspaceMenu === 'quotes'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <ReceiptText className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-xs font-semibold truncate">Báo giá</span>
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                        {quotes.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setWorkspaceMenu('templates');
                        setContractMenuOpen(false);
                      }}
                      className={`boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                        workspaceMenu === 'templates'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileSignature className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-xs font-semibold truncate">Hợp đồng mẫu</span>
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                        {contractWordTemplatesCount}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setWorkspaceMenu('generatedContracts');
                        setContractMenuOpen(false);
                      }}
                      className={`boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                        workspaceMenu === 'generatedContracts'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FolderArchive className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-xs font-semibold truncate">Hợp đồng đã tạo</span>
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                        {generatedContracts.length}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setWorkspaceMenu('draftInvoice');
                        setContractMenuOpen(false);
                      }}
                      className={`boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                        workspaceMenu === 'draftInvoice'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-slate-500 shrink-0" />
                        <span className="text-xs font-semibold truncate">Xuất hóa đơn nháp</span>
                      </span>
                      <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                        {draftInvoiceTemplatesCount}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                data-active={workspaceMenu === 'aiAssistant'}
                onClick={() => {
                  setContractMenuOpen(false);
                  setToolsMenuOpen(false);
                  setWorkspaceMenu('aiAssistant');
                }}
                className={`boat-nav-link-header h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                  workspaceMenu === 'aiAssistant'
                    ? 'bg-white/15 text-white'
                    : 'text-sky-100/90 hover:text-white'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0 opacity-90" />
                <span>Trợ lý AI</span>
              </button>

              <div ref={toolsMenuRef} className="relative">
                <button
                  type="button"
                  data-active={toolsMenuOpen || workspaceMenu === 'draftInvoice'}
                  onClick={() => {
                    setContractMenuOpen(false);
                    setToolsMenuOpen((prev) => !prev);
                  }}
                  aria-expanded={toolsMenuOpen}
                  aria-haspopup="menu"
                  className={`boat-nav-link-header h-8 px-2.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    toolsMenuOpen || workspaceMenu === 'draftInvoice'
                      ? 'bg-white/15 text-white'
                      : 'text-sky-100/90 hover:text-white'
                  }`}
                >
                  {quickInvoiceParsing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  ) : (
                    <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 opacity-90" />
                  )}
                  <span>Công cụ</span>
                  {renewalNeedActionCount > 0 && (
                    <span className="text-[11px] font-bold text-amber-300 tabular-nums">
                      ({renewalNeedActionCount})
                    </span>
                  )}
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform duration-300 ${
                      toolsMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {toolsMenuOpen && (
                  <div
                    role="menu"
                    className="animate-collapse-reveal absolute right-0 mt-1.5 w-64 rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 space-y-0.5 text-slate-800"
                  >
                    <div className="px-2.5 py-1 text-[10.5px] font-semibold text-slate-400">
                      Nghiệp vụ hàng ngày
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setWorkspaceMenu('draftInvoice');
                      }}
                      className={`boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                        workspaceMenu === 'draftInvoice'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span className="text-xs font-semibold truncate">Xuất hóa đơn nháp</span>
                      </span>
                      {draftInvoiceTemplatesCount > 0 && (
                        <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                          {draftInvoiceTemplatesCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setCustomerDirModalOpen(true);
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Contact className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Danh bạ khách hàng</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setRenewalModalOpen(true);
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <BellRing className={`w-4 h-4 shrink-0 ${renewalNeedActionCount > 0 ? 'text-rose-600' : 'text-slate-500'}`} />
                        <span className="text-xs font-semibold truncate">Gia hạn thuê bao</span>
                      </span>
                      {renewalNeedActionCount > 0 && (
                        <span className="text-xs font-bold text-rose-600 tabular-nums">
                          {renewalNeedActionCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setDebtModalOpen(true);
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Wallet className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Theo dõi Công nợ</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setPayslipModalOpen(true);
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <ReceiptText className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Phiếu lương &amp; Chốt sổ</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setContractRegistryModalOpen(true);
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Hash className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Sổ Mã hợp đồng</span>
                    </button>

                    {!isAdminUser && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setToolsMenuOpen(false);
                          setChatbotContractsModalOpen(true);
                          void refreshSubAccountChatbotItems({ showLoading: true });
                        }}
                        className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-blue-50/70 text-slate-700 cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Bot className="w-4 h-4 text-[#005aab] shrink-0" />
                          <span className="text-xs font-semibold truncate">Hợp đồng từ ChatBot</span>
                        </span>
                        {routedPersonalContracts.length > 0 && (
                          <span className="text-xs font-bold text-[#005aab] tabular-nums shrink-0">
                            {routedPersonalContracts.length}
                          </span>
                        )}
                      </button>
                    )}

                    <div className="my-1 border-t border-slate-100" />
                    <div className="px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-400">
                      Nhập / Xuất &amp; Đồng bộ
                    </div>

                    <button
                      type="button"
                      role="menuitem"
                      disabled={quickInvoiceParsing}
                      onClick={() => {
                        setToolsMenuOpen(false);
                        quickInvoiceInputRef.current?.click();
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-60"
                    >
                      <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">
                        {quickInvoiceParsing ? 'Đang đọc hóa đơn...' : 'Đọc Hóa đơn XML / PDF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setDriveModalOpen(true);
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <HardDrive className={`w-4 h-4 shrink-0 ${driveConnected ? 'text-emerald-600' : 'text-slate-500'}`} />
                        <span className="text-xs font-semibold truncate">Google Drive (VNPT)</span>
                      </span>
                      <span className={`text-[11px] font-medium shrink-0 ${driveConnected ? 'text-emerald-600' : 'text-slate-400'}`}>
                        {driveConnected ? 'Đã bật' : driveLinkedEmail ? 'Tự động' : 'Kết nối'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        handleExportToExcel();
                      }}
                      className="boat-menu-item w-full px-2.5 py-1.5 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Xuất bảng kê Excel</span>
                    </button>
                  </div>
                )}
              </div>
            </nav>
          )}

          {/* Right Header Utilities (Search, Theme, Install, Primary CTA, Admin Exit) */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              title="Tìm nhanh khách hàng & lệnh tắt (Ctrl + K)"
              aria-label="Tìm nhanh và lệnh tắt"
              className="boat-nav-link-header hidden md:inline-flex h-8 items-center gap-1.5 px-2 xl:px-2.5 rounded-lg header-action-btn text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-sky-200" />
              <span className="hidden xl:inline">Tìm</span>
              <kbd className="hidden 2xl:inline px-1 py-0.5 rounded bg-white/15 text-[10px] font-mono text-sky-100 leading-none">
                Ctrl K
              </kbd>
            </button>

            {Boolean(activeUsername && !isRestoringSession) && (
              <Suspense fallback={null}>
                <div className="sm:hidden">
                  <PWAInstallButton compact />
                </div>
                <div className="hidden sm:block">
                  <PWAInstallButton compact />
                </div>
              </Suspense>
            )}

            {Boolean(activeUsername && !isRestoringSession && !isAdminPortalMode) && (
              <button
                type="button"
                onClick={toggleCompactFocusMode}
                title={
                  compactFocusMode
                    ? 'Đang ở chế độ Giao diện Gọn (nhẹ, mượt, ẩn cột phụ & biểu đồ) — Nhấn để mở Đầy đủ'
                    : 'Đang ở chế độ Đầy đủ — Nhấn để chuyển sang Giao diện Gọn cho nhẹ & mượt hơn'
                }
                aria-pressed={compactFocusMode}
                className={`h-8 px-2 sm:px-2.5 inline-flex items-center justify-center gap-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 border transition-colors ${
                  compactFocusMode
                    ? 'bg-emerald-400/20 hover:bg-emerald-400/30 text-emerald-100 border-emerald-300/40'
                    : 'header-action-btn border-transparent'
                }`}
              >
                {compactFocusMode ? (
                  <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="hidden sm:inline">{compactFocusMode ? 'Gọn' : 'Đầy đủ'}</span>
              </button>
            )}

            {/* Curated Accent Theme Picker */}
            <div className="relative shrink-0" ref={accentPickerRef}>
              <button
                type="button"
                onClick={() => setAccentPickerOpen((v) => !v)}
                title="Chọn tông màu chủ đạo của giao diện"
                aria-label="Chọn tông màu chủ đạo"
                aria-expanded={accentPickerOpen}
                className="boat-nav-link-header h-8 w-8 inline-flex items-center justify-center rounded-lg header-action-btn cursor-pointer relative"
              >
                <Palette className="w-3.5 h-3.5 text-white/90" />
                <span
                  className="w-2 h-2 rounded-full border border-white/80 absolute bottom-1 right-1"
                  style={{
                    backgroundColor:
                      (themeMode === 'dark'
                        ? ACCENT_THEME_OPTIONS.find((o) => o.id === accentTheme)?.swatchDark
                        : ACCENT_THEME_OPTIONS.find((o) => o.id === accentTheme)?.swatch) || '#005aab',
                  }}
                />
              </button>

              {accentPickerOpen && (
                <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-white border border-slate-200 shadow-xl p-2.5 z-50 text-slate-800">
                  <div className="px-1.5 pb-2 mb-1.5 border-b border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-slate-700">Tông màu giao diện</span>
                    <span className="text-[10px] text-slate-400">4 bảng màu</span>
                  </div>
                  <div className="space-y-1">
                    {ACCENT_THEME_OPTIONS.map((opt) => {
                      const active = accentTheme === opt.id;
                      const dotColor = themeMode === 'dark' ? opt.swatchDark : opt.swatch;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setAccentTheme(opt.id);
                            setAccentPickerOpen(false);
                          }}
                          className={`w-full px-2 py-1.5 rounded-lg text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            active
                              ? 'bg-slate-100 font-bold text-slate-900'
                              : 'hover:bg-slate-50 text-slate-700 font-medium'
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-4 h-4 rounded-full shrink-0 border border-black/10 flex items-center justify-center"
                              style={{ backgroundColor: dotColor }}
                            >
                              {active && <Check className="w-2.5 h-2.5 text-white stroke-[3]" />}
                            </span>
                            <span className="truncate">{opt.label}</span>
                          </span>
                          {active && (
                            <span className="text-[10px] font-semibold accent-text shrink-0">
                              Đang dùng
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title="Chuyển đổi giao diện Sáng / Tối"
              aria-label="Chuyển đổi giao diện Sáng hoặc Tối"
              className="boat-nav-link-header h-8 w-8 2xl:w-auto 2xl:px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg header-action-btn text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
            >
              {themeMode === 'dark' ? (
                <>
                  <Sun className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-300" />
                  <span className="hidden 2xl:inline">Sáng</span>
                </>
              ) : (
                <>
                  <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-sky-200" />
                  <span className="hidden 2xl:inline">Tối</span>
                </>
              )}
            </button>

            {Boolean(activeUsername && !isRestoringSession && !isAdminPortalMode) && (
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setPrefillCustomerForModal(null);
                  setPrefillInvoiceForModal(null);
                  setPrefillDraftForModal(null);
                  setPrefillQuoteForModal(null);
                  setRecordModalOpen(true);
                }}
                className="boat-rail-btn hidden lg:inline-flex h-8 items-center gap-1.5 px-3 rounded-lg header-cta-primary text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
              >
                <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Thêm mới</span>
              </button>
            )}

            {isViewingMember && (
              <button
                type="button"
                onClick={handleExitMemberView}
                title="Quay về Cổng Điều Hành Quản Trị"
                className="h-9 sm:h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-slate-900" />
                <span className="hidden sm:inline">Cổng QT</span>
              </button>
            )}
          </div>
        </div>
      </header>
      )}

      {/* ADMIN VIEWING MEMBER BANNER */}
      {isViewingMember && !isZenTableActive && (
        <div className="bg-indigo-900 text-white border-b border-indigo-700">
          <div className="max-w-[2400px] mx-auto px-3 sm:px-5 lg:px-6 2xl:px-8 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-md bg-amber-400 text-slate-950 font-extrabold text-[11px]">
                CHẾ ĐỘ GIÁM SÁT
              </span>
              <span>
                Đang xem bảng số liệu tài khoản thành viên:{' '}
                <strong className="text-amber-300">
                  {viewedMemberDisplayName} (@{viewedMemberUsername})
                </strong>
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setAdminMembersModalState({ open: true, tab: 'active' })}
                className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 font-semibold transition cursor-pointer"
              >
                Chọn tài khoản khác
              </button>
              <button
                type="button"
                onClick={handleExitMemberView}
                className="px-3 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold transition cursor-pointer"
              >
                Quay về Cổng Quản Trị
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MAIN WORKSPACE BODY WITH PERSISTENT DESKTOP MINI-RAIL */}
      <div className="flex-1 flex min-w-0">
        {Boolean(activeUsername && !isRestoringSession) && !isZenTableActive && (
          <Suspense fallback={null}>
            <DesktopMiniRail
              visible={true}
          isAdminPortalMode={isAdminPortalMode}
          adminActiveTab={adminPortalTab}
          onSelectAdminTab={(tab) => setAdminPortalTab(tab)}
          isChartsVisible={!isKpiCollapsed && dashboardChartsOpen}
          renewalNeedActionCount={renewalNeedActionCount}
          activeTrashCount={activeTrashCount}
          autoSaveStatus={autoSaveStatus}
          onOpenFullSidebar={() => setSidebarOpen(true)}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenNewRecord={() => {
            setEditingRecord(null);
            setPrefillCustomerForModal(null);
            setPrefillInvoiceForModal(null);
            setPrefillDraftForModal(null);
            setPrefillQuoteForModal(null);
            setRecordModalOpen(true);
          }}
          onTriggerQuickInvoiceImport={() => quickInvoiceInputRef.current?.click()}
          onToggleDashboardCharts={() => {
            if (isKpiCollapsed) {
              setIsKpiCollapsed(false);
              safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, 'false');
              setDashboardChartsOpen(true);
              safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, 'true');
            } else {
              const next = !dashboardChartsOpen;
              setDashboardChartsOpen(next);
              safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, String(next));
            }
          }}
          onOpenDebtModal={() => setDebtModalOpen(true)}
          onOpenRenewalModal={() => setRenewalModalOpen(true)}
          onOpenPayslipModal={() => setPayslipModalOpen(true)}
          onOpenCustomerDirectory={() => setCustomerDirModalOpen(true)}
          onOpenChatbotContracts={
            !isAdminUser
              ? () => {
                  setChatbotContractsModalOpen(true);
                  void refreshSubAccountChatbotItems({ showLoading: true });
                }
              : undefined
          }
          chatbotPendingCount={!isAdminUser ? routedPersonalContracts.length : 0}
          workspaceMenu={workspaceMenu}
          onSelectWorkspaceMenu={(menu) => setWorkspaceMenu(menu)}
          quotesCount={quotes.length}
          generatedContractsCount={generatedContracts.length}
          wordTemplatesCount={contractWordTemplatesCount}
          draftInvoiceTemplatesCount={draftInvoiceTemplatesCount}
          driveConnected={driveConnected || Boolean(driveLinkedEmail)}
          onOpenDriveModal={() => setDriveModalOpen(true)}
          onExportExcel={handleExportToExcel}
          onOpenTrashModal={() => setTrashModalOpen(true)}
          onForceCloudSync={() => {
            if (!targetUsername) return;
            void syncTargetFromCloud(targetUsername, true).then(() => {
              showToast('Đã đồng bộ dữ liệu đám mây mới nhất.', 'success');
            });
          }}
          onOpenProfileModal={() => setProfileModalState({ open: true, focus: 'personal' })}
          onLogout={handleLogout}
          compactFocusMode={compactFocusMode}
          onToggleCompactFocusMode={toggleCompactFocusMode}
          onOpenQuickVatCalc={() => setQuickVatCalcOpen(true)}
          onOpenDigitalCard={() => setDigitalCardModalOpen(true)}
          onOpenBackupSnapshots={() => setBackupSnapshotModalOpen(true)}
        />
          </Suspense>
        )}

      {/* MAIN DASHBOARD & TABLE CONTENT */}
      <main
        className={
          isZenTableActive
            ? 'flex-1 min-w-0 flex flex-col w-full p-2 gap-0'
            : `flex-1 min-w-0 flex flex-col max-w-[2400px] w-full mx-auto px-2.5 sm:px-3.5 lg:px-4 pt-2 sm:py-2.5 ${
                isAdminPortalMode ? 'pb-20 lg:pb-3.5' : 'pb-20 lg:pb-3'
              } gap-2.5`
        }
      >
        {isRestoringSession && !activeUsername ? (
          <div className="space-y-3 animate-pulse" aria-label="Đang khôi phục phiên làm việc">
            <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
              <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="h-3.5 w-36 rounded bg-slate-200" />
                <div className="h-6 w-28 rounded bg-slate-200" />
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-slate-200">
                {[0, 1, 2, 3].map((k) => (
                  <div key={k} className="p-4 space-y-2">
                    <div className="h-3 w-28 rounded bg-slate-200" />
                    <div className="h-6 w-32 rounded bg-slate-200" />
                  </div>
                ))}
              </div>
            </div>
            <div className="bg-white rounded-lg border border-slate-200 p-3 flex items-center gap-2">
              <div className="h-8 w-32 rounded bg-slate-200" />
              <div className="h-8 w-48 rounded bg-slate-100" />
              <div className="h-8 w-36 rounded bg-slate-100" />
            </div>
            <div className="bg-white rounded-lg border border-slate-200 overflow-hidden">
              <div className="h-9 bg-slate-800/90" />
              <div className="divide-y divide-slate-100">
                {[0, 1, 2, 3, 4, 5].map((row) => (
                  <div key={row} className="px-4 py-3 flex items-center gap-4">
                    <div className="h-3.5 w-8 rounded bg-slate-200" />
                    <div className="h-3.5 w-24 rounded bg-slate-200" />
                    <div className="h-3.5 w-44 rounded bg-slate-200" />
                    <div className="h-3.5 flex-1 rounded bg-slate-100" />
                    <div className="h-3.5 w-24 rounded bg-slate-200" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : isAdminPortalMode ? (
          <div key="admin-portal" className="animate-dashboard-enter flex-1 flex flex-col gap-3">
            <Suspense fallback={<LazyViewFallback />}>
              <AdminDashboard
                adminDisplayName={activeProfileName || activeUsername}
                adminUsername={activeUsername}
                activeTab={adminPortalTab}
                onTabChange={setAdminPortalTab}
                savedPairedTelegramChats={pairedTelegramChats}
                onSavePairedTelegramChats={async (nextChats) => {
                  setPairedTelegramChats(nextChats);
                  await executeCloudMutation({
                    type: 'updateFields',
                    fields: { pairedTelegramChats: nextChats },
                  });
                }}
                onInspectMember={handleInspectMember}
                onRequestConfirm={requestConfirm}
                showToast={showToast}
              />
            </Suspense>
          </div>
        ) : (
          <div key="workspace-portal" className="flex-1 flex flex-col gap-1.5">
        {/* 0. COMPACT MOBILE/TABLET SWITCHER (Hidden on Desktop since Navigation Lives in Top Header) */}
        <input
          ref={quickInvoiceInputRef}
          type="file"
          accept=".xml,text/xml,application/xml,.pdf,application/pdf,image/*"
          onChange={handleQuickInvoiceFileImport}
          className="hidden"
        />
        <div ref={mobileToolsMenuRef} className="lg:hidden relative z-20 shrink-0">
        <nav
          aria-label="Menu điều hướng nhanh trên màn hình nhỏ"
          className="bg-white p-1 sm:px-2 rounded-xl border border-slate-200 shadow-xs flex items-center justify-between gap-1.5"
        >
          <div className="grid grid-cols-4 sm:flex sm:items-center gap-1 w-full sm:w-auto">
            <button
              type="button"
              data-active={workspaceMenu === 'records'}
              onClick={() => {
                setContractMenuOpen(false);
                setToolsMenuOpen(false);
                setWorkspaceMenu('records');
              }}
              className={`boat-nav-link h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap min-w-0 ${
                workspaceMenu === 'records'
                  ? 'text-[#005aab] bg-blue-50/90'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <LayoutDashboard className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
              <span className="truncate">Công việc</span>
              <span className="hidden sm:inline text-[11px] opacity-70 tabular-nums">· {records.length}</span>
            </button>

            <div ref={mobileContractMenuRef} className="relative min-w-0">
              <button
                type="button"
                data-active={
                  workspaceMenu === 'quotes' ||
                  workspaceMenu === 'templates' ||
                  workspaceMenu === 'generatedContracts'
                }
                onClick={() => {
                  setToolsMenuOpen(false);
                  setContractMenuOpen((prev) => !prev);
                }}
                aria-expanded={contractMenuOpen}
                aria-haspopup="menu"
                className={`boat-nav-link w-full h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap min-w-0 ${
                  workspaceMenu === 'quotes' ||
                  workspaceMenu === 'templates' ||
                  workspaceMenu === 'generatedContracts'
                    ? 'text-[#005aab] bg-blue-50/90'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                <FileSignature className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
                <span className="truncate">
                  {workspaceMenu === 'quotes'
                    ? 'Báo giá'
                    : workspaceMenu === 'templates'
                      ? 'HĐ mẫu'
                      : workspaceMenu === 'generatedContracts'
                        ? 'HĐ đã tạo'
                        : 'Hợp đồng'}
                </span>
                <ChevronDown
                  className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                    contractMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {contractMenuOpen && (
                <div
                  role="menu"
                  className="animate-collapse-reveal fixed inset-x-3 top-26 sm:inset-auto sm:absolute sm:left-0 sm:top-auto sm:mt-1.5 sm:w-56 rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMenu('quotes');
                      setContractMenuOpen(false);
                    }}
                    className={`boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                      workspaceMenu === 'quotes'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ReceiptText className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Báo giá</span>
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                      {quotes.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMenu('templates');
                      setContractMenuOpen(false);
                    }}
                    className={`boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                      workspaceMenu === 'templates'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileSignature className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Hợp đồng mẫu</span>
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                      {contractWordTemplatesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMenu('generatedContracts');
                      setContractMenuOpen(false);
                    }}
                    className={`boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                      workspaceMenu === 'generatedContracts'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FolderArchive className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Hợp đồng đã tạo</span>
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                      {generatedContracts.length}
                    </span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setWorkspaceMenu('draftInvoice');
                      setContractMenuOpen(false);
                    }}
                    className={`boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 cursor-pointer ${
                      workspaceMenu === 'draftInvoice'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileSpreadsheet className="w-4 h-4 text-slate-500 shrink-0" />
                      <span className="text-xs font-semibold truncate">Xuất hóa đơn nháp</span>
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-slate-400">
                      {draftInvoiceTemplatesCount}
                    </span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              data-active={workspaceMenu === 'aiAssistant'}
              onClick={() => {
                setContractMenuOpen(false);
                setToolsMenuOpen(false);
                setWorkspaceMenu('aiAssistant');
              }}
              className={`boat-nav-link h-8 px-1.5 sm:px-2.5 rounded-lg text-[11px] sm:text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap min-w-0 ${
                workspaceMenu === 'aiAssistant'
                  ? 'text-[#005aab] bg-blue-50/90'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 hidden sm:inline shrink-0" />
              <span className="truncate">Trợ lý AI</span>
            </button>

            <div className="relative min-w-0 sm:hidden">
              <button
                type="button"
                data-active={toolsMenuOpen}
                onClick={() => {
                  setContractMenuOpen(false);
                  setToolsMenuOpen((prev) => !prev);
                }}
                aria-expanded={toolsMenuOpen}
                aria-haspopup="menu"
                className="boat-nav-link w-full h-9 inline-flex items-center justify-center gap-1 px-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
              >
                <span className="truncate">Công cụ</span>
                <ChevronDown
                  className={`w-3 h-3 shrink-0 transition-transform duration-300 ${
                    toolsMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
            </div>
          </div>

          <div className="hidden sm:flex items-center gap-1.5 shrink-0">
            <div className="relative">
              <button
                type="button"
                data-active={toolsMenuOpen}
                onClick={() => {
                  setContractMenuOpen(false);
                  setToolsMenuOpen((prev) => !prev);
                }}
                aria-expanded={toolsMenuOpen}
                aria-haspopup="menu"
                className="boat-nav-link relative h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <RichMenuBadge icon={SlidersHorizontal} tone="sky" size="xs" />
                <span>Công cụ</span>
                <ChevronDown
                  className={`w-3.5 h-3.5 transition-transform duration-300 ${
                    toolsMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {toolsMenuOpen && (
                <div
                  role="menu"
                  className="animate-collapse-reveal boat-menu-stagger absolute right-0 mt-1.5 w-64 rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 z-50 space-y-0.5"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setWorkspaceMenu('draftInvoice');
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-emerald-50/70 text-slate-700 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <RichMenuBadge icon={FileSpreadsheet} tone="emerald" size="xs" />
                      <span className="text-xs font-semibold truncate">Xuất hóa đơn nháp</span>
                    </span>
                    {draftInvoiceTemplatesCount > 0 && (
                      <span className="text-xs font-bold text-emerald-700 tabular-nums">
                        {draftInvoiceTemplatesCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setCustomerDirModalOpen(true);
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <RichMenuBadge icon={Contact} tone="blue" size="xs" />
                    <span className="text-xs font-semibold truncate">Danh bạ khách hàng</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setRenewalModalOpen(true);
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <RichMenuBadge
                        icon={BellRing}
                        tone={renewalNeedActionCount > 0 ? 'rose' : 'amber'}
                        size="xs"
                      />
                      <span className="text-xs font-semibold truncate">Gia hạn thuê bao</span>
                    </span>
                    {renewalNeedActionCount > 0 && (
                      <span className="text-xs font-bold text-rose-600 tabular-nums">
                        {renewalNeedActionCount}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setDebtModalOpen(true);
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <RichMenuBadge icon={ReceiptText} tone="amber" size="xs" />
                    <span className="text-xs font-semibold truncate">Theo dõi Công nợ</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setPayslipModalOpen(true);
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <IllustratedEmblem kind="finance" size={20} rounded="md" />
                    <span className="text-xs font-semibold truncate">Phiếu lương &amp; Chốt sổ</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setContractRegistryModalOpen(true);
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <RichMenuBadge icon={Hash} tone="indigo" size="xs" />
                    <span className="text-xs font-semibold truncate">Sổ Mã hợp đồng</span>
                  </button>
                  {!isAdminUser && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setToolsMenuOpen(false);
                        setChatbotContractsModalOpen(true);
                        void refreshSubAccountChatbotItems({ showLoading: true });
                      }}
                      className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-blue-50/70 text-slate-700 cursor-pointer"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <RichMenuBadge icon={Bot} tone="sky" size="xs" />
                        <span className="text-xs font-semibold truncate">Hợp đồng từ ChatBot</span>
                      </span>
                      {routedPersonalContracts.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#005aab] text-white text-[10px] font-bold tabular-nums shrink-0">
                          {routedPersonalContracts.length}
                        </span>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    disabled={quickInvoiceParsing}
                    onClick={() => {
                      setToolsMenuOpen(false);
                      quickInvoiceInputRef.current?.click();
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer disabled:opacity-60"
                  >
                    <RichMenuBadge icon={FileCode2} tone="sky" size="xs" />
                    <span className="text-xs font-semibold truncate">Đọc Hóa đơn XML / PDF</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setDriveModalOpen(true);
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <RichMenuBadge icon={HardDrive} tone={driveConnected ? 'emerald' : 'slate'} size="xs" />
                    <span className="text-xs font-semibold truncate">Google Drive (VNPT)</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      handleExportToExcel();
                    }}
                    className="boat-menu-item w-full px-2.5 py-2 rounded-lg text-left flex items-center gap-2 hover:bg-slate-50 text-slate-700 cursor-pointer"
                  >
                    <RichMenuBadge icon={Download} tone="emerald" size="xs" />
                    <span className="text-xs font-semibold truncate">Xuất bảng kê Excel</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setEditingRecord(null);
                setPrefillCustomerForModal(null);
                setPrefillInvoiceForModal(null);
                setPrefillDraftForModal(null);
                setPrefillQuoteForModal(null);
                setRecordModalOpen(true);
              }}
              className="hidden sm:inline-flex h-8 items-center gap-1.5 px-3 rounded-lg btn-primary-vnpt text-xs font-semibold cursor-pointer whitespace-nowrap shadow-xs"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>Thêm mới</span>
            </button>
          </div>

          {/* Mobile Viewport-Safe Tools Sheet (< sm) */}
          {toolsMenuOpen && (
            <div className="sm:hidden">
              <div
                className="fixed inset-0 bg-slate-900/35 z-40"
                onClick={() => setToolsMenuOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                className="animate-collapse-reveal fixed inset-x-3 top-28 max-h-[70vh] overflow-y-auto rounded-xl bg-white border border-slate-200 shadow-2xl p-2 z-50 space-y-0.5"
              >
                <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100 mb-1">
                  <span className="text-xs font-bold text-slate-800">Công cụ nhanh</span>
                  <button
                    type="button"
                    onClick={() => setToolsMenuOpen(false)}
                    className="p-1 rounded-md text-slate-400 hover:text-slate-700"
                    aria-label="Đóng"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setWorkspaceMenu('draftInvoice');
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-emerald-50/70 text-slate-700 text-xs font-semibold"
                >
                  <span className="flex items-center gap-2.5">
                    <RichMenuBadge icon={FileSpreadsheet} tone="emerald" size="xs" />
                    <span>Xuất hóa đơn nháp</span>
                  </span>
                  {draftInvoiceTemplatesCount > 0 && (
                    <span className="text-xs font-bold text-emerald-700 tabular-nums">
                      {draftInvoiceTemplatesCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setCustomerDirModalOpen(true);
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <RichMenuBadge icon={Contact} tone="blue" size="xs" />
                  <span>Danh bạ khách hàng</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setRenewalModalOpen(true);
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <span className="flex items-center gap-2.5">
                    <RichMenuBadge icon={BellRing} tone={renewalNeedActionCount > 0 ? 'rose' : 'amber'} size="xs" />
                    <span>Gia hạn thuê bao</span>
                  </span>
                  {renewalNeedActionCount > 0 && (
                    <span className="text-xs font-bold text-rose-600 tabular-nums">{renewalNeedActionCount}</span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setDebtModalOpen(true);
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <RichMenuBadge icon={ReceiptText} tone="amber" size="xs" />
                  <span>Theo dõi Công nợ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setPayslipModalOpen(true);
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <IllustratedEmblem kind="finance" size={20} rounded="md" />
                  <span>Phiếu lương &amp; Chốt sổ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setContractRegistryModalOpen(true);
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <RichMenuBadge icon={Hash} tone="indigo" size="xs" />
                  <span>Sổ Mã hợp đồng</span>
                </button>
                {!isAdminUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setToolsMenuOpen(false);
                      setChatbotContractsModalOpen(true);
                      void refreshSubAccountChatbotItems({ showLoading: true });
                    }}
                    className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center justify-between gap-2 hover:bg-blue-50/70 text-slate-700 text-xs font-semibold"
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <RichMenuBadge icon={Bot} tone="sky" size="xs" />
                      <span className="truncate">Hợp đồng từ ChatBot</span>
                    </span>
                    {routedPersonalContracts.length > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#005aab] text-white text-[10px] font-bold tabular-nums shrink-0">
                        {routedPersonalContracts.length}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  disabled={quickInvoiceParsing}
                  onClick={() => {
                    setToolsMenuOpen(false);
                    quickInvoiceInputRef.current?.click();
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold disabled:opacity-60"
                >
                  <RichMenuBadge icon={FileCode2} tone="sky" size="xs" />
                  <span>Đọc Hóa đơn XML / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    setDriveModalOpen(true);
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <RichMenuBadge icon={HardDrive} tone={driveConnected ? 'emerald' : 'slate'} size="xs" />
                  <span>Google Drive (VNPT)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToolsMenuOpen(false);
                    handleExportToExcel();
                  }}
                  className="w-full px-2.5 py-2.5 rounded-lg text-left flex items-center gap-2.5 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                >
                  <RichMenuBadge icon={Download} tone="emerald" size="xs" />
                  <span>Xuất bảng kê Excel</span>
                </button>
              </div>
            </div>
          )}
        </nav>
        </div>

        <div key={workspaceMenu} className="animate-tab-panel flex-1 flex flex-col gap-1.5">
        {/* PERSONAL ROUTED CONTRACTS BANNER (Visible across all tabs to a sub-account ONLY when explicitly targeted) */}
        {!isAdminUser && routedPersonalContracts.length > 0 && (
          <section className="shrink-0 rounded-xl border border-blue-200 bg-blue-50/90 p-3 space-y-2 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#005aab]">
                <Inbox className="w-4 h-4 shrink-0" />
                <span>
                  Hợp đồng mới gửi riêng cho tài khoản @{activeUsername} ({routedPersonalContracts.length})
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className="text-[11px] text-slate-500 hidden md:inline">
                  Giữ lại đến khi bạn xác nhận Đã hoàn thành, Từ chối hoặc Xóa
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setChatbotContractsModalOpen(true);
                    void refreshSubAccountChatbotItems({ showLoading: true });
                  }}
                  className="h-6 px-2 rounded-md bg-white hover:bg-blue-100/70 border border-blue-200 text-[11px] font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Bot className="w-3 h-3" />
                  <span>Thống kê ({allSubAccountChatbotItems.length})</span>
                </button>
              </div>
            </div>
            <div className="space-y-1.5">
              {routedPersonalContracts.slice(0, 5).map((item) => {
                const custName =
                  item.parsed.customerName ||
                  item.taxLookup?.customerName ||
                  item.parsed.taxId ||
                  'Khách hàng mới';
                const svcLabel =
                  item.parsed.services.join(', ') || item.parsed.serviceName || 'Dịch vụ VNPT';
                const busy = routedContractBusyId === item.id;
                const isHighlighted = initialTelegramItemId && initialTelegramItemId === item.id;
                const isRejectOpen = rejectingContractId === item.id;
                const progressNote = inProgressRoutedIds[item.id] || '';
                const quickRejectReasons = [
                  'Khách tạm hoãn / đổi ý',
                  'Sai thông tin dịch vụ / gói cước',
                  'Hợp đồng đã tạo trước đó',
                ];
                return (
                  <div
                    key={item.id}
                    className={`rounded-lg border bg-white px-3 py-2 space-y-2 ${
                      isHighlighted ? 'border-[#005aab] ring-1 ring-[#005aab]/30' : 'border-blue-100'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-xs">
                          <span className="font-bold text-slate-900 truncate">{custName}</span>
                          {item.parsed.taxId && (
                            <span className="font-mono text-[11px] text-slate-500">
                              MST: {item.parsed.taxId}
                            </span>
                          )}
                          <span className="text-[#005aab] font-semibold">• {svcLabel}</span>
                          {item.parsed.packageName && (
                            <span className="text-slate-600 font-medium">
                              ({item.parsed.packageName})
                            </span>
                          )}
                          {item.parsed.feePreTax > 0 && (
                            <span className="font-bold text-emerald-700 tabular-nums">
                              • {formatVND(item.parsed.feePreTax)}
                            </span>
                          )}
                          {progressNote && (
                            <span className="px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-[10px] font-semibold text-[#005aab]">
                              {progressNote}
                            </span>
                          )}
                        </div>
                        {item.parsed.summaryNote && (
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {item.parsed.summaryNote}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleActionRoutedPersonalContract(item, 'saveWord')}
                          className="h-7 px-2.5 rounded-md btn-primary-vnpt text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {busy ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <FileSignature className="w-3 h-3" />
                          )}
                          <span>Tạo &amp; Xuất Word</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleActionRoutedPersonalContract(item, 'modal')}
                          className="h-7 px-2.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <PlusCircle className="w-3 h-3" />
                          <span>{progressNote ? 'Mở lại form' : 'Mở form'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleActionRoutedPersonalContract(item, 'complete')}
                          title="Xác nhận đã hoàn thành hợp đồng và báo về Bot Telegram"
                          className="h-7 px-2.5 rounded-md border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Đã hoàn thành</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            if (isRejectOpen) {
                              setRejectingContractId('');
                              setRejectReasonDraft('');
                            } else {
                              setRejectingContractId(item.id);
                              setRejectReasonDraft('');
                            }
                          }}
                          title="Từ chối kèm lý do và báo về Bot Telegram"
                          className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                            isRejectOpen
                              ? 'border-amber-400 bg-amber-100 text-amber-800'
                              : 'border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-700'
                          }`}
                        >
                          <Ban className="w-3 h-3" />
                          <span>Từ chối</span>
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleActionRoutedPersonalContract(item, 'delete')}
                          title="Xóa yêu cầu này và báo về Bot Telegram"
                          className="h-7 px-2 rounded-md border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Xóa</span>
                        </button>
                      </div>
                    </div>

                    {isRejectOpen && (
                      <div className="pt-2 border-t border-amber-100 space-y-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-amber-800">
                            Chọn nhanh lý do:
                          </span>
                          {quickRejectReasons.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              disabled={busy}
                              onClick={() => setRejectReasonDraft(preset)}
                              className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] text-amber-800 cursor-pointer"
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                          <input
                            type="text"
                            value={rejectReasonDraft}
                            disabled={busy}
                            maxLength={300}
                            onChange={(e) => setRejectReasonDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && rejectReasonDraft.trim()) {
                                e.preventDefault();
                                void handleActionRoutedPersonalContract(
                                  item,
                                  'reject',
                                  rejectReasonDraft
                                );
                              }
                            }}
                            placeholder="Nhập lý do từ chối (sẽ xóa và báo ngay về Bot Telegram)..."
                            className="flex-1 h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-amber-500"
                          />
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={busy || !rejectReasonDraft.trim()}
                              onClick={() =>
                                void handleActionRoutedPersonalContract(
                                  item,
                                  'reject',
                                  rejectReasonDraft
                                )
                              }
                              className="h-8 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            >
                              {busy ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <Ban className="w-3 h-3" />
                              )}
                              <span>Xác nhận từ chối &amp; Báo bot</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejectingContractId('');
                                setRejectReasonDraft('');
                              }}
                              className="h-8 px-2.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-medium cursor-pointer"
                            >
                              Hủy
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        )}
        {workspaceMenu === 'aiAssistant' ? (
          <Suspense fallback={<LazyViewFallback />}>
          <AiZaloIntakeView
            records={records}
            savedCustomers={savedCustomers}
            generatedContracts={generatedContracts}
            services={services}
            quotes={quotes}
            wordTemplates={wordTemplates}
            ownerUsername={targetUsername}
            isAdminUser={isAdminUser}
            initialTab={isAdminUser ? aiHubInitialTab : aiHubInitialTab === 'telegram' ? 'zalo' : aiHubInitialTab}
            initialTabRequestKey={aiHubTabRequestKey}
            initialTelegramItemId={isAdminUser ? initialTelegramItemId : ''}
            savedPairedTelegramChats={isAdminUser ? pairedTelegramChats : []}
            onSavePairedTelegramChats={
              isAdminUser
                ? async (nextChats) => {
                    setPairedTelegramChats(nextChats);
                    await executeCloudMutation({
                      type: 'updateFields',
                      fields: { pairedTelegramChats: nextChats },
                    });
                  }
                : undefined
            }
            lockedPeriods={lockedPeriods}
            selectedPeriod={selectedPeriod}
            monthlyTarget={monthlyTarget}
            senderName={targetProfile.displayName || targetUsername}
            senderPhone={targetProfile.phoneNumber || ''}
            unitName={targetProfile.unitHeader || ''}
            onBackToRecords={() => setWorkspaceMenu('records')}
            onQuickAddService={handleQuickAddService}
            onCreateWorkRecord={handleAiCreateWorkRecord}
            onExportContractOnly={handleAiExportContractOnly}
            onEditRecord={handleOpenEditModal}
            onExportWordRecord={(rec) => setWordExportRecord(rec)}
            onSyncRecordFromDirectory={handleSyncRecordFromDirectory}
            onBulkSyncFromDirectory={handleBulkSyncFromDirectory}
            onSaveCustomerFromOldDoc={handleSaveCustomerFromOldDoc}
            onImportOldContractRecord={handleImportOldContractRecord}
            onBulkMarkPaid={handleAiBulkMarkPaid}
            onCreateUpsellRecord={handleAiCreateUpsellRecord}
            onApplyAiQuotePlan={handleApplyAiQuotePlan}
            onRefreshWordTemplates={reloadWordTemplates}
            onOpenTemplatesLibrary={() => setWorkspaceMenu('templates')}
            onApplyTaxFix={handleApplyTaxFix}
            showToast={showToast}
          />
          </Suspense>
        ) : workspaceMenu === 'quotes' ? (
          <Suspense fallback={<LazyViewFallback />}>
          <QuotesView
            targetUsername={targetUsername}
            targetProfile={targetProfile}
            records={records}
            savedCustomers={savedCustomers}
            services={services}
            quotes={quotes}
            loading={quotesLoading}
            onRefresh={reloadQuotes}
            onBackToRecords={() => setWorkspaceMenu('records')}
            onCreateRecordFromQuote={handleCreateRecordFromQuote}
            showToast={showToast}
          />
          </Suspense>
        ) : workspaceMenu === 'templates' ? (
          <Suspense fallback={<LazyViewFallback />}>
          <ContractTemplatesView
            targetUsername={targetUsername}
            services={services}
            templates={wordTemplates}
            loading={wordTemplatesLoading}
            onRefresh={reloadWordTemplates}
            onBackToRecords={() => setWorkspaceMenu('records')}
            onOpenAiTemplateBuilder={() => handleOpenAiAssistantTab('templateBuilder')}
            showToast={showToast}
          />
          </Suspense>
        ) : workspaceMenu === 'generatedContracts' ? (
          <Suspense fallback={<LazyViewFallback />}>
          <GeneratedContractsView
            contracts={generatedContracts}
            loading={generatedContractsLoading}
            records={records}
            selectedPeriod={selectedPeriod}
            driveConnected={driveConnected || Boolean(driveLinkedEmail)}
            onOpenDriveModal={() => setDriveModalOpen(true)}
            onRefresh={reloadGeneratedContracts}
            onBackToRecords={() => setWorkspaceMenu('records')}
            onOpenNewRecord={() => {
              setEditingRecord(null);
              setPrefillCustomerForModal(null);
              setPrefillInvoiceForModal(null);
              setPrefillDraftForModal(null);
              setPrefillQuoteForModal(null);
              setRecordModalOpen(true);
            }}
            onReExportRecord={(rec) => setWordExportRecord(rec)}
            onInspectRecord={(rec) => setDetailRecordId(rec.id)}
            onConvertDraftToRecord={handleConvertGeneratedDraftToRecord}
            showToast={showToast}
          />
          </Suspense>
        ) : workspaceMenu === 'draftInvoice' ? (
          <Suspense fallback={<LazyViewFallback />}>
          <DraftInvoiceView
            targetUsername={targetUsername}
            targetProfile={targetProfile}
            records={records}
            savedCustomers={savedCustomers}
            services={services}
            templates={wordTemplates}
            loading={wordTemplatesLoading}
            onRefreshTemplates={reloadWordTemplates}
            onRefreshGeneratedContracts={reloadGeneratedContracts}
            onBackToRecords={() => setWorkspaceMenu('records')}
            showToast={showToast}
          />
          </Suspense>
        ) : (
          <>
        {/* 0. TODAY PRIORITY STRIP (hidden in Compact Focus Mode or Zen Table Mode) */}
        {Boolean(activeUsername && !isRestoringSession) && !compactFocusMode && !isZenTableActive && (
          <Suspense fallback={null}>
          <TodayFocusStrip
            records={records}
            collapsed={todayFocusCollapsed}
            onToggleCollapse={() => {
              setTodayFocusCollapsed((prev) => {
                const next = !prev;
                safeStorage.setItem('vnpt_today_focus_collapsed_v2', String(next));
                return next;
              });
            }}
            activeInvoiceFilter={filterInvoiceStatus}
            activePaymentFilter={filterPaymentStatus}
            pendingChatbotCount={routedPersonalContracts.length}
            isAdminUser={isAdminUser}
            onFilterUnbilled={() => {
              if (filterInvoiceStatus === 'UNBILLED') {
                setFilterInvoiceStatus('ALL');
              } else {
                setSelectedPeriod('ALL');
                setFilterInvoiceStatus('UNBILLED');
                setFilterPaymentStatus('ALL');
              }
            }}
            onFilterUnpaid={() => {
              if (filterInvoiceStatus === 'BILLED' && filterPaymentStatus === 'UNPAID') {
                setFilterInvoiceStatus('ALL');
                setFilterPaymentStatus('ALL');
              } else {
                setSelectedPeriod('ALL');
                setFilterInvoiceStatus('BILLED');
                setFilterPaymentStatus('UNPAID');
              }
            }}
            onOpenDebtModal={() => setDebtModalOpen(true)}
            onOpenRenewalModal={() => setRenewalModalOpen(true)}
            onOpenChatbotContracts={
              !isAdminUser ? () => setChatbotContractsModalOpen(true) : undefined
            }
          />
          </Suspense>
        )}

        {/* 1. KPI SUMMARY LEDGER STRIP (hidden in Zen Table Mode or collapsed Compact Mode) */}
        {!isZenTableActive && (!compactFocusMode || !isKpiCollapsed || dashboardChartsOpen) && (
        <div className="shrink-0">
        <section className="studio-surface relative shrink-0">
          <div
            onClick={(e) => {
              if (isBarBackgroundTarget(e.target, e.currentTarget)) {
                const next = !isKpiCollapsed;
                setIsKpiCollapsed(next);
                safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, String(next));
              }
            }}
            title={
              isKpiCollapsed
                ? 'Nhấn để mở rộng chỉ số'
                : 'Nhấn để thu gọn / mở rộng chỉ số'
            }
            className={`px-3.5 py-2 bg-[#f7f8fa]/85 flex flex-wrap items-center justify-between gap-2 cursor-pointer select-none ${
              isKpiCollapsed ? 'rounded-2xl' : 'rounded-t-2xl border-b border-slate-200/75'
            }`}
          >
            <div className="flex flex-wrap items-center gap-2 text-xs min-w-0">
              <span className="font-semibold text-slate-800 flex items-center gap-1.5 whitespace-nowrap">
                <BarChart3 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <span>Tổng quan chỉ số</span>
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
              <span className="font-semibold text-[#005aab] whitespace-nowrap">
                {selectedPeriod === 'ALL'
                  ? 'Tất cả các kỳ'
                  : `Kỳ ${formatPeriodLabel(selectedPeriod)}`}
              </span>

              {/* Direct Monthly Target Progress + Inline Editor */}
              {(() => {
                const targetPct =
                  monthlyTarget > 0
                    ? Math.min(999, Math.round((totals.totalFeePreTax / monthlyTarget) * 100))
                    : 0;
                const gap = monthlyTarget - totals.totalFeePreTax;
                const avgTicket =
                  totals.billedCount > 0 ? Math.round(totals.totalFeePreTax / totals.billedCount) : 0;
                return (
                  <div className="relative" ref={dashboardTargetPopoverRef} data-no-bar-toggle="true">
                    <button
                      type="button"
                      data-active={dashboardTargetEditOpen}
                      onClick={() => {
                        setDashboardTargetDraft(String(monthlyTarget));
                        setDashboardTargetEditOpen((v) => !v);
                      }}
                      title={`Chỉ tiêu doanh thu: ${formatVND(totals.totalFeePreTax)} / ${formatVND(monthlyTarget)} — Nhấn để chỉnh sửa`}
                      className="boat-nav-link inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white hover:bg-blue-50/70 border border-slate-200 text-[11px] font-medium text-slate-700 cursor-pointer whitespace-nowrap tabular-nums"
                    >
                      <Target className="w-3 h-3 text-[#005aab] shrink-0" />
                      <span className="hidden sm:inline">Chỉ tiêu:</span>
                      <strong
                        className={targetPct >= 100 ? 'text-emerald-700' : 'text-[#005aab]'}
                      >
                        {targetPct}%
                      </strong>
                      <span className="hidden lg:inline text-slate-400">
                        ({formatCompactMoney(totals.totalFeePreTax)}/{formatCompactMoney(monthlyTarget)})
                      </span>
                      <Pencil className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                    </button>

                    {dashboardTargetEditOpen && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="animate-collapse-reveal fixed inset-x-3 top-20 sm:inset-auto sm:absolute sm:left-0 sm:top-auto sm:mt-1.5 sm:w-72 bg-white rounded-xl shadow-2xl border border-slate-200 p-3 z-50 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                          <span className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
                            <Target className="w-3.5 h-3.5 text-[#005aab]" />
                            <span>Chỉnh sửa chỉ tiêu doanh thu</span>
                          </span>
                          <button
                            type="button"
                            onClick={() => setDashboardTargetEditOpen(false)}
                            className="p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={dashboardTargetDraft}
                            onChange={(e) => setDashboardTargetDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                const parsed = parseTargetMoneyInput(dashboardTargetDraft);
                                if (parsed) {
                                  void handleUpdateMonthlyTarget(parsed);
                                  setDashboardTargetEditOpen(false);
                                }
                              }
                            }}
                            placeholder="VD: 50tr hoặc 50000000"
                            className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-semibold tabular-nums"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const parsed = parseTargetMoneyInput(dashboardTargetDraft);
                              if (parsed) {
                                void handleUpdateMonthlyTarget(parsed);
                                setDashboardTargetEditOpen(false);
                              } else {
                                showToast('Vui lòng nhập số tiền hợp lệ (VD: 50tr hoặc 50000000).', 'warning');
                              }
                            }}
                            className="h-8 px-3 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Lưu</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1 flex-wrap">
                          {[20_000_000, 30_000_000, 50_000_000, 80_000_000, 100_000_000].map(
                            (preset) => (
                              <button
                                key={preset}
                                type="button"
                                onClick={() => {
                                  void handleUpdateMonthlyTarget(preset);
                                  setDashboardTargetEditOpen(false);
                                }}
                                className={`px-2 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                                  monthlyTarget === preset
                                    ? 'bg-[#005aab] text-white border-[#005aab]'
                                    : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border-slate-200'
                                }`}
                              >
                                {preset / 1_000_000}tr
                              </button>
                            )
                          )}
                        </div>

                        <div className="pt-1.5 border-t border-slate-100 text-[11px] text-slate-600 flex items-center justify-between tabular-nums">
                          <span>
                            {gap <= 0 ? (
                              <span className="font-semibold text-emerald-700">
                                Đã vượt +{formatCompactMoney(Math.abs(gap))}
                              </span>
                            ) : (
                              <span>
                                Còn thiếu{' '}
                                <strong className="text-slate-900">
                                  {formatCompactMoney(gap)}
                                </strong>
                              </span>
                            )}
                          </span>
                          {gap > 0 && avgTicket > 0 && (
                            <span className="text-slate-500">
                              ~{Math.ceil(gap / avgTicket)} HĐ nữa
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

              {isKpiCollapsed && (
                <span className="text-xs font-medium text-slate-600 tabular-nums hidden xl:inline">
                  {visibleKpiConfigs.slice(0, 2).map((cfg) => (
                    <React.Fragment key={cfg.id}>
                      <span className="text-slate-300 mx-1.5">·</span>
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

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  if (isKpiCollapsed) {
                    setIsKpiCollapsed(false);
                    safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, 'false');
                    setDashboardChartsOpen(true);
                    safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, 'true');
                  } else {
                    const next = !dashboardChartsOpen;
                    setDashboardChartsOpen(next);
                    safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, String(next));
                  }
                }}
                title="Bật / tắt bảng biểu đồ phân tích trực quan"
                data-active={!isKpiCollapsed && dashboardChartsOpen}
                className={`boat-nav-link inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                  !isKpiCollapsed && dashboardChartsOpen
                    ? 'bg-blue-50 border-blue-200 text-[#005aab] font-semibold'
                    : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                }`}
              >
                <BarChart3 className="w-3 h-3" />
                <span>Biểu đồ</span>
              </button>

              <div className="relative" ref={kpiCustomizeWrapperRef} data-no-bar-toggle="true">
                <button
                  type="button"
                  data-active={kpiCustomizeOpen}
                  onClick={() => setKpiCustomizeOpen((v) => !v)}
                  aria-expanded={kpiCustomizeOpen}
                  aria-haspopup="true"
                  className="boat-nav-link inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer whitespace-nowrap"
                >
                  <Sliders className="w-3 h-3 text-slate-500" />
                  <span>Tùy chỉnh ({visibleKpiConfigs.length})</span>
                </button>

                {kpiCustomizeOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="animate-collapse-reveal fixed inset-x-3 top-20 sm:inset-auto sm:absolute sm:right-0 sm:top-auto sm:mt-1.5 sm:w-72 bg-white rounded-xl shadow-2xl border border-slate-200 p-3 z-50"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
                      <span className="text-[11px] font-bold text-slate-800">
                        Chọn thẻ hiển thị ({visibleKpiConfigs.length}/{KPI_METRICS_CONFIG.length})
                      </span>
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={selectAllKpiMetrics}
                          className="text-[11px] font-semibold text-slate-600 hover:text-[#005aab] hover:underline cursor-pointer"
                        >
                          Chọn hết
                        </button>
                        <button
                          type="button"
                          onClick={resetKpiPreferences}
                          className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                        >
                          Mặc định
                        </button>
                      </div>
                    </div>
                    <div className="max-h-64 overflow-y-auto space-y-1">
                      {KPI_METRICS_CONFIG.map((item) => (
                        <label
                          key={item.id}
                          className="flex items-center justify-between gap-2 px-2.5 py-2 sm:py-1.5 rounded-lg hover:bg-slate-50 cursor-pointer text-xs select-none"
                        >
                          <span className="font-medium text-slate-700">{item.label}</span>
                          <input
                            type="checkbox"
                            checked={kpiVisibleIds.includes(item.id)}
                            onChange={() => toggleSingleKpiMetric(item.id)}
                            className="w-4 h-4 rounded text-[#005aab] focus:ring-[#005aab] cursor-pointer"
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
                className="boat-nav-link inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-[11px] font-medium cursor-pointer whitespace-nowrap"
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
            <div className="overflow-hidden rounded-b-2xl">
              <div className={`grid ${kpiColsClass} gap-2 p-2.5`}>
                {visibleKpiConfigs.map((cfg) => {
                  const st = kpiColorClasses[cfg.badgeColor] || kpiColorClasses.blue;
                  const isPrimary = PRIMARY_KPI_IDS.has(cfg.id);
                  const isFilterActive =
                    (cfg.id === 'unbilledAmount' &&
                      filterInvoiceStatus === 'UNBILLED' &&
                      filterPaymentStatus === 'ALL') ||
                    (cfg.id === 'unpaidAmount' &&
                      filterInvoiceStatus === 'BILLED' &&
                      filterPaymentStatus === 'UNPAID') ||
                    (cfg.id === 'paidAmount' &&
                      filterPaymentStatus === 'PAID' &&
                      filterInvoiceStatus === 'ALL');
                  const isFlashing = flashedKpiId === cfg.id;

                  const kpiHint =
                    cfg.id === 'unbilledAmount'
                      ? 'Nhấn để lọc nhanh hợp đồng chưa xuất hóa đơn (chưa tính doanh thu & công nợ)'
                      : cfg.id === 'unpaidAmount'
                        ? 'Nhấn để lọc nhanh công nợ chưa thanh toán (đã xuất hóa đơn)'
                        : cfg.id === 'paidAmount'
                          ? 'Nhấn để lọc nhanh hợp đồng đã thanh toán'
                          : cfg.id === 'netSalaryTotal' ||
                              cfg.id === 'unitSalaryTotal' ||
                              cfg.id === 'commissionTotal'
                            ? 'Nhấn để mở phiếu lương chi tiết'
                            : activeFilterCount > 0 &&
                                (cfg.id === 'totalFeePreTax' || cfg.id === 'totalFeeAfterTax')
                              ? 'Nhấn để bỏ lọc và xem tất cả hợp đồng'
                              : 'Nhấn để bật / tắt biểu đồ phân tích trực quan';

                  return (
                    <button
                      key={cfg.id}
                      type="button"
                      title={kpiHint}
                      onClick={() => {
                        if (kpiFlashTimerRef.current) {
                          window.clearTimeout(kpiFlashTimerRef.current);
                        }
                        setFlashedKpiId(cfg.id);
                        kpiFlashTimerRef.current = window.setTimeout(() => {
                          setFlashedKpiId(null);
                        }, 440);

                        if (cfg.id === 'unbilledAmount') {
                          handleToggleStatusBucket('UNBILLED');
                        } else if (cfg.id === 'unpaidAmount') {
                          handleToggleStatusBucket('BILLED_UNPAID');
                        } else if (cfg.id === 'paidAmount') {
                          handleToggleStatusBucket('PAID');
                        } else if (
                          cfg.id === 'netSalaryTotal' ||
                          cfg.id === 'unitSalaryTotal' ||
                          cfg.id === 'commissionTotal'
                        ) {
                          setPayslipModalOpen(true);
                        } else if (
                          activeFilterCount > 0 &&
                          (cfg.id === 'totalFeePreTax' || cfg.id === 'totalFeeAfterTax')
                        ) {
                          resetAllFilters();
                        } else {
                          const next = !dashboardChartsOpen;
                          setDashboardChartsOpen(next);
                          safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, String(next));
                        }
                      }}
                      className={`studio-kpi-card group text-left px-3.5 py-2.5 cursor-pointer ${
                        isFilterActive ? 'studio-kpi-card--active' : ''
                      } ${isFlashing ? 'tile-click-flash' : ''}`}
                    >
                      <div
                        className={`leading-tight line-clamp-1 text-[11px] font-medium transition-colors group-hover:text-[#005aab] ${st.title}`}
                      >
                        {cfg.label}
                      </div>
                      <div
                        className={`tabular-nums tracking-tight ${st.val} mt-1 truncate ${
                          isPrimary
                            ? 'text-[15px] sm:text-[18px] font-bold'
                            : 'text-[13px] sm:text-[15px] font-semibold'
                        }`}
                      >
                        {kpiValueFormatters[cfg.id]()}
                      </div>
                    </button>
                  );
                })}
              </div>

              {dashboardChartsOpen && (
                <div>
                  <Suspense fallback={null}>
                    <WorkspaceDashboardCharts
                      username={targetUsername}
                      records={records}
                      filteredRecords={filteredRecords}
                      selectedPeriod={selectedPeriod}
                      filterService={filterService}
                      filterInvoiceStatus={filterInvoiceStatus}
                      filterPaymentStatus={filterPaymentStatus}
                      filterRenewalStatus={filterRenewalStatus}
                      filterDocStatus={filterDocStatus}
                      filterKeyword={filterKeyword}
                      onSelectPeriod={(ym) => handleSelectPeriod(ym)}
                      onSelectService={(svc) => setFilterService(svc)}
                      onSelectStatusBucket={handleToggleStatusBucket}
                      onSelectRenewalBucket={handleToggleRenewalBucket}
                      onSelectDocStatus={(st) => setFilterDocStatus(st)}
                      onFilterByCustomerKeyword={(kw) => setFilterKeyword(kw)}
                      onOpenRenewalModal={() => setRenewalModalOpen(true)}
                      onOpenDebtModal={() => setDebtModalOpen(true)}
                      onResetAllFilters={resetAllFilters}
                      onHideCharts={() => {
                        setDashboardChartsOpen(false);
                        safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, 'false');
                      }}
                      monthlyTarget={monthlyTarget}
                      onUpdateMonthlyTarget={(val) => void handleUpdateMonthlyTarget(val)}
                    />
                  </Suspense>
                </div>
              )}
            </div>
          )}
        </section>
        </div>
        )}

        {/* 2. CLEAN SEARCH, PERIOD & DISPLAY BAR */}
        {!isZenTableActive && (
        <div className="shrink-0">
        <section
          className="studio-surface px-3 py-2 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2 shrink-0"
        >
          {/* Group 1: Search & Single Month Selector */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full xl:w-auto xl:flex-1 min-w-0">
            <div className="relative flex items-center w-full sm:w-auto sm:flex-1 min-w-[180px] xl:max-w-[380px] 2xl:max-w-[460px]">
              <Search className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-400 absolute left-3 sm:left-3 pointer-events-none" />
              <input
                type="text"
                value={filterKeyword}
                onChange={(e) => setFilterKeyword(e.target.value)}
                placeholder="Tìm khách hàng, MST, mã TB..."
                className="studio-recessed h-10 sm:h-8 w-full pl-9 sm:pl-8.5 pr-8 sm:pr-7 rounded-xl text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#005aab]"
              />
              {filterKeyword && (
                <button
                  type="button"
                  onClick={() => setFilterKeyword('')}
                  title="Xóa từ khóa tìm kiếm"
                  className="absolute right-2 sm:right-1.5 p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto shrink-0">
              <div
                className={`h-10 sm:h-8 flex-1 sm:flex-initial flex items-center gap-1 border rounded-md px-1.5 min-w-0 ${
                  selectedPeriod !== 'ALL'
                    ? 'bg-blue-50 border-blue-200'
                    : 'bg-slate-50 border-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    const base =
                      selectedPeriod === 'ALL' ? getTodayISODate().slice(0, 7) : selectedPeriod;
                    handleSelectPeriod(shiftYearMonth(base, -1));
                  }}
                  title="Tháng trước"
                  className="h-7 sm:h-6 w-6 inline-flex items-center justify-center rounded text-slate-600 hover:bg-white hover:text-[#005aab] cursor-pointer shrink-0"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <CalendarRange
                  className={`w-3.5 h-3.5 shrink-0 ${
                    selectedPeriod !== 'ALL' ? 'text-[#005aab]' : 'text-slate-500'
                  }`}
                />
                <select
                  aria-label="Chọn tháng làm việc"
                  value={selectedPeriod}
                  onChange={(e) => handleSelectPeriod(e.target.value)}
                  className="w-full sm:w-auto bg-white border border-slate-300 rounded px-2 py-1 sm:py-0.5 text-xs font-semibold text-slate-800 truncate cursor-pointer"
                >
                  <option value="ALL">Tất cả các kỳ</option>
                  {availablePeriods.map((ym) => (
                    <option key={ym} value={ym}>
                      Tháng {formatPeriodLabel(ym)}
                      {isPeriodLocked(ym, lockedPeriods) ? ' · Đã chốt' : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const base =
                      selectedPeriod === 'ALL' ? getTodayISODate().slice(0, 7) : selectedPeriod;
                    handleSelectPeriod(shiftYearMonth(base, 1));
                  }}
                  title="Tháng sau"
                  className="h-7 sm:h-6 w-6 inline-flex items-center justify-center rounded text-slate-600 hover:bg-white hover:text-[#005aab] cursor-pointer shrink-0"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>

                {selectedPeriod !== 'ALL' && (
                  <div className="hidden 2xl:flex items-center gap-1.5 pl-2 ml-1 border-l border-blue-200 whitespace-nowrap">
                    <span className="text-[11px] font-medium text-slate-600">Lương nhận:</span>
                    <span className="text-xs font-bold text-emerald-700 tabular-nums">
                      {formatVND(totals.netSalaryTotal)}
                    </span>
                  </div>
                )}
              </div>

              {/* Mobile-inline view switcher right beside Period selector */}
              <div
                className="flex sm:hidden h-10 items-center bg-slate-100 p-0.5 rounded-md border border-slate-200 shrink-0"
                role="group"
                aria-label="Chế độ hiển thị"
              >
                <button
                  type="button"
                  onClick={() => {
                    setDisplayMode('table');
                    safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, 'table');
                  }}
                  className={`h-full inline-flex items-center gap-1 px-2.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                    displayMode === 'table'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  <TableIcon className="w-3.5 h-3.5" />
                  <span>Bảng</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDisplayMode('card');
                    safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, 'card');
                  }}
                  className={`h-full inline-flex items-center gap-1 px-2.5 rounded text-[11px] font-semibold transition cursor-pointer ${
                    displayMode === 'card'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span>Thẻ</span>
                </button>
              </div>
            </div>
          </div>

          {/* Group 2: Table Filter & View Switcher (keep filterWrapperRef mounted on mobile so bottom-bar Filter works!) */}
          <div className="flex items-center justify-between xl:justify-end gap-2 shrink-0 sm:pt-2 sm:border-t sm:border-slate-100 xl:pt-0 xl:border-t-0 empty:hidden">
            <div className="flex items-center gap-1.5 flex-wrap">
              <div className="relative" ref={filterWrapperRef}>
                <button
                  type="button"
                  data-active={filterPopoverOpen || activeFilterCount > 0}
                  onClick={() => setFilterPopoverOpen((v) => !v)}
                  className="boat-nav-link hidden sm:inline-flex h-8 items-center gap-1.5 px-2.5 rounded-md bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium border border-slate-300 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Bộ lọc</span>
                  {activeFilterCount > 0 && (
                    <span className="font-semibold text-[#005aab] tabular-nums">
                      ({activeFilterCount})
                    </span>
                  )}
                  <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {filterPopoverOpen && (
                  <>
                    <div
                      className="fixed inset-0 bg-slate-900/40 z-40 sm:hidden"
                      onClick={() => setFilterPopoverOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="animate-collapse-reveal fixed inset-x-3 top-16 bottom-20 sm:bottom-auto sm:inset-auto sm:absolute sm:left-0 xl:left-auto xl:right-0 sm:top-auto sm:mt-2 w-auto sm:w-[440px] sm:max-h-[75vh] overflow-y-auto bg-white rounded-xl shadow-2xl border border-slate-200 p-4 z-50 space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                    <span className="text-xs font-bold text-slate-800">
                      Bộ lọc dữ liệu &amp; Kỳ lương
                    </span>
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                    >
                      Đặt lại mặc định
                    </button>
                  </div>

                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                        <CalendarCheck className="w-3.5 h-3.5 text-slate-500" />
                        <span>Kỳ lương (Tháng/Năm):</span>
                      </label>
                      <select
                        value={selectedPeriod}
                        onChange={(e) => handleSelectPeriod(e.target.value)}
                        className="bg-white border border-slate-300 rounded-md px-2.5 py-1 text-xs font-semibold text-slate-800"
                      >
                        <option value="ALL">Tất cả các kỳ</option>
                        {availablePeriods.map((ym) => (
                          <option key={ym} value={ym}>
                            Tháng {formatPeriodLabel(ym)}
                            {isPeriodLocked(ym, lockedPeriods) ? ' · Đã chốt' : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-slate-200 text-[11px] tabular-nums">
                      <div>
                        <div className="text-slate-500 text-[10px]">Lương đơn giá</div>
                        <div className="font-semibold text-slate-900">
                          {formatVND(totals.unitSalaryTotal)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Hoa hồng</div>
                        <div className="font-semibold text-emerald-700">
                          {formatVND(totals.commissionTotal)}
                        </div>
                      </div>
                      <div>
                        <div className="text-slate-500 text-[10px]">Tổng nhận</div>
                        <div className="font-bold text-[#005aab]">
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
                        className="w-full px-3 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Loại dịch vụ
                      </label>
                      <select
                        value={filterService}
                        onChange={(e) => setFilterService(e.target.value)}
                        className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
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
                        className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả hồ sơ</option>
                        <option value="INCOMPLETE">Chưa đủ hồ sơ / Chờ ký</option>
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
                        className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả (Đã &amp; Chưa xuất)</option>
                        <option value="UNBILLED">Chưa xuất hóa đơn</option>
                        <option value="BILLED">Đã xuất hóa đơn</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Tình trạng thanh toán
                      </label>
                      <select
                        value={filterPaymentStatus}
                        onChange={(e) => setFilterPaymentStatus(e.target.value)}
                        className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả thanh toán</option>
                        <option value="UNPAID">Chưa thanh toán</option>
                        <option value="PAID">Đã thanh toán</option>
                      </select>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Tình trạng hạn sử dụng / Gia hạn
                      </label>
                      <select
                        value={filterRenewalStatus}
                        onChange={(e) => setFilterRenewalStatus(e.target.value)}
                        className="w-full px-2.5 py-2 sm:py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="ALL">Tất cả trạng thái gia hạn</option>
                        <option value="NEED_RENEWAL">Cần gia hạn (Hết hạn &amp; ≤ 60 ngày)</option>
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
                      className="px-4 py-2 sm:py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      Đóng bộ lọc
                    </button>
                  </div>
                    </div>
                  </>
                )}
              </div>
            </div>

            <div
              className="hidden sm:inline-flex h-8 items-center studio-recessed p-0.5 rounded-xl shrink-0"
              role="group"
              aria-label="Chế độ hiển thị"
            >
              <button
                type="button"
                data-active={displayMode === 'table'}
                onClick={() => {
                  setDisplayMode('table');
                  safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, 'table');
                }}
                className={`h-full inline-flex items-center gap-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'table'
                    ? 'studio-pill-active text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <TableIcon className="w-3.5 h-3.5" />
                <span>Bảng</span>
              </button>
              <button
                type="button"
                data-active={displayMode === 'card'}
                onClick={() => {
                  setDisplayMode('card');
                  safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, 'card');
                }}
                className={`h-full inline-flex items-center gap-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  displayMode === 'card'
                    ? 'studio-pill-active text-slate-900'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span>Thẻ</span>
              </button>
            </div>
          </div>
        </section>
        </div>
        )}

        {/* Active Payroll Period Rule Banner */}
        {selectedPeriod !== 'ALL' && !isZenTableActive && (
          <div className="bg-blue-50/85 border border-blue-200/80 rounded-2xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="text-xs text-slate-700 flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
              <span>
                Kỳ lương <strong className="text-[#005aab]">T{formatPeriodLabel(selectedPeriod)}</strong>
              </span>
              {isSelectedPeriodLocked && (
                <span className="text-[11px] font-semibold text-emerald-700">· Đã chốt sổ</span>
              )}
              <span className="text-[11px] text-slate-600 tabular-nums">
                · Trong tháng: <strong>{periodBreakdown.inMonthCount}</strong>
              </span>
              {periodBreakdown.carryOverUnpaidCount > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterCarryOverOnly((v) => !v)}
                  title="Lọc nhanh các hợp đồng tồn từ các tháng trước chưa thanh toán"
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold tabular-nums cursor-pointer ${
                    filterCarryOverOnly
                      ? 'bg-amber-500 text-white border-amber-500'
                      : 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                  }`}
                >
                  Tồn kỳ trước: {periodBreakdown.carryOverUnpaidCount}
                </button>
              )}
              {periodBreakdown.priorPaidNowCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-800 border border-purple-200 text-[11px] font-semibold tabular-nums">
                  Thu tồn (HH): {periodBreakdown.priorPaidNowCount}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 tabular-nums">
              <span className="text-[11px] text-slate-600 hidden sm:inline">
                {formatVND(totals.unitSalaryTotal)} + {formatVND(totals.commissionTotal)} =
              </span>
              <span className="text-xs sm:text-sm font-bold text-emerald-700">
                {formatVND(totals.netSalaryTotal)}
              </span>
              <button
                type="button"
                onClick={() => setPreCloseAuditOpen(true)}
                title="Rà soát tự động trùng số HĐ, thiếu số hóa đơn, công nợ quá hạn trước khi chốt sổ"
                className={`h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md border text-[11px] font-semibold transition cursor-pointer whitespace-nowrap ${
                  preCloseAuditReport.errorCount > 0
                    ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                    : preCloseAuditReport.warningCount > 0
                      ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-200'
                      : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {preCloseAuditReport.errorCount > 0
                    ? `Rà soát (${preCloseAuditReport.errorCount} lỗi)`
                    : preCloseAuditReport.warningCount > 0
                      ? `Rà soát (${preCloseAuditReport.warningCount} lưu ý)`
                      : 'Dữ liệu sạch'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPayslipModalOpen(true)}
                className="h-7 inline-flex items-center gap-1.5 px-2.5 rounded-md btn-primary-vnpt text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Phiếu lương / Chốt sổ</span>
              </button>
            </div>
          </div>
        )}

        {/* 3A. DESKTOP MAIN DATA TABLE */}
        {displayMode === 'table' ? (
          <section
            className={`studio-surface flex-1 flex flex-col overflow-hidden ${
              isZenTableActive ? 'zen-table-shell' : 'min-h-[460px]'
            }`}
          >
            {/* Compact Ledger Status & Controls Strip */}
            <div className="px-3.5 py-2 bg-[#f7f8fa]/90 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-2 text-slate-600">
                <span className="font-semibold text-slate-800 tabular-nums">
                  Bảng kê hợp đồng ({filteredRecords.length})
                </span>
                {isZenTableActive && (
                  <>
                    <span className="text-slate-300" aria-hidden="true">·</span>
                    <span className="font-semibold accent-text whitespace-nowrap">
                      {selectedPeriod === 'ALL'
                        ? 'Tất cả các kỳ'
                        : `Kỳ T${formatPeriodLabel(selectedPeriod)}`}
                    </span>
                    <div className="relative flex items-center w-48 sm:w-56">
                      <Search className="w-3 h-3 text-slate-400 absolute left-2 pointer-events-none" />
                      <input
                        type="text"
                        value={filterKeyword}
                        onChange={(e) => setFilterKeyword(e.target.value)}
                        placeholder="Lọc nhanh khách hàng, MST..."
                        className="h-6.5 w-full pl-6.5 pr-6 rounded-md bg-white border border-slate-300 text-[11px] text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-[#005aab]"
                      />
                      {filterKeyword && (
                        <button
                          type="button"
                          onClick={() => setFilterKeyword('')}
                          aria-label="Xóa từ khóa"
                          className="absolute right-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </>
                )}
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={toggleContractDateSort}
                  className="inline-flex items-center gap-1 text-slate-600 hover:text-[#005aab] font-medium transition cursor-pointer"
                  title="Đảo chiều sắp xếp theo ngày tạo hợp đồng"
                >
                  {contractDateSortOrder === 'asc' ? (
                    <ArrowUp className="w-3 h-3 text-[#005aab]" />
                  ) : (
                    <ArrowDown className="w-3 h-3 text-[#005aab]" />
                  )}
                  <span>
                    {contractDateSortOrder === 'asc' ? 'Cũ đến mới' : 'Mới đến cũ'}
                  </span>
                </button>
                <span className="text-slate-300" aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={toggleCompactFocusMode}
                  title={
                    compactFocusMode
                      ? 'Đang ẩn các cột phụ để cuộn nhanh hơn — nhấn để hiện đủ 25 cột'
                      : 'Đang hiển thị đủ 25 cột — nhấn để thu gọn còn 13 cột chính'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                    compactFocusMode
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {compactFocusMode ? (
                    <Minimize2 className="w-3 h-3 shrink-0" />
                  ) : (
                    <Maximize2 className="w-3 h-3 shrink-0" />
                  )}
                  <span>{compactFocusMode ? 'Bảng gọn (13 cột)' : 'Đầy đủ (25 cột)'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setZenTableMode((v) => !v)}
                  title={
                    isZenTableActive
                      ? 'Thoát chế độ Toàn màn hình (hoặc nhấn phím Esc)'
                      : 'Mở rộng bảng hợp đồng ra toàn màn hình, tạm ẩn thanh tiêu đề & KPI'
                  }
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer transition-colors ${
                    isZenTableActive
                      ? 'accent-btn-primary border-transparent'
                      : 'bg-white hover:bg-blue-50 border-slate-200 text-slate-700 hover:text-[#005aab]'
                  }`}
                >
                  {isZenTableActive ? (
                    <>
                      <Shrink className="w-3 h-3 shrink-0" />
                      <span>Thoát toàn màn hình (Esc)</span>
                    </>
                  ) : (
                    <>
                      <Expand className="w-3 h-3 shrink-0 text-[#005aab]" />
                      <span>Toàn màn hình</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickVatCalcOpen(true)}
                  title="Máy tính nhanh tách VAT ngược 8%/10% và ước tính hoa hồng (Phím tắt Alt+C)"
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-[10.5px] font-semibold text-slate-700 hover:text-[#005aab] cursor-pointer"
                >
                  <Calculator className="w-3 h-3 shrink-0 text-[#005aab]" />
                  <span>Tính VAT</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDigitalCardModalOpen(true)}
                  title="Mở Danh thiếp điện tử VNPT kèm mã QR Lưu Danh bạ vCard"
                  className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-[10.5px] font-semibold text-slate-700 hover:text-[#005aab] cursor-pointer"
                >
                  <IdCard className="w-3 h-3 shrink-0 text-[#005aab]" />
                  <span>Danh thiếp QR</span>
                </button>
                {selectedPeriod === 'ALL' && (
                  <button
                    type="button"
                    onClick={() => setPreCloseAuditOpen(true)}
                    title="Quét nhanh trùng số HĐĐT, trùng số hợp đồng, thiếu thông tin"
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10.5px] font-semibold cursor-pointer ${
                      preCloseAuditReport.errorCount > 0
                        ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                        : preCloseAuditReport.warningCount > 0
                          ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                    }`}
                  >
                    <ShieldCheck className="w-3 h-3 shrink-0" />
                    <span>
                      {preCloseAuditReport.errorCount > 0
                        ? `Rà soát (${preCloseAuditReport.errorCount} lỗi)`
                        : preCloseAuditReport.warningCount > 0
                          ? `Rà soát (${preCloseAuditReport.warningCount})`
                          : 'Rà soát sạch'}
                    </span>
                  </button>
                )}
                {compactFocusMode && isKpiCollapsed && !dashboardChartsOpen && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsKpiCollapsed(false);
                      safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, 'false');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-[10.5px] font-semibold text-[#005aab] cursor-pointer"
                  >
                    <BarChart3 className="w-3 h-3 shrink-0" />
                    <span>Hiện KPI / Biểu đồ</span>
                  </button>
                )}
                <div
                  ref={tableHScroll.controlsWrapRef}
                  style={{ display: 'none' }}
                  className="hidden sm:inline-flex items-center gap-2"
                >
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <div className="inline-flex items-center gap-1 studio-recessed rounded-lg p-0.5">
                    <button
                      ref={tableHScroll.leftBtnRef}
                      type="button"
                      disabled
                      onClick={() => tableHScroll.scrollByDelta(-380)}
                      title="Cuộn bảng sang trái"
                      aria-label="Cuộn bảng sang trái"
                      className="w-5 h-5 rounded-md inline-flex items-center justify-center text-slate-600 hover:bg-white hover:text-[#005aab] disabled:opacity-35 transition cursor-pointer disabled:cursor-default"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <span
                      ref={tableHScroll.percentLabelRef}
                      className="text-[10px] font-medium text-slate-500 px-1 tabular-nums select-none"
                    >
                      0%
                    </span>
                    <button
                      ref={tableHScroll.rightBtnRef}
                      type="button"
                      disabled
                      onClick={() => tableHScroll.scrollByDelta(380)}
                      title="Cuộn bảng sang phải"
                      aria-label="Cuộn bảng sang phải"
                      className="w-5 h-5 rounded-md inline-flex items-center justify-center text-slate-600 hover:bg-white hover:text-[#005aab] disabled:opacity-35 transition cursor-pointer disabled:cursor-default"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-slate-600 whitespace-nowrap">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#ffe8ec] border border-rose-300 inline-block" />
                  <span>Chưa xuất HĐ</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-[#fef3c7] border border-amber-300 inline-block" />
                  <span>Chưa TT</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-[2px] bg-white border border-slate-300 inline-block" />
                  <span>Đã TT</span>
                </span>
              </div>
            </div>

            {/* Live Horizontal Scroll Progress Hairline */}
            <div
              ref={tableHScroll.hairlineWrapRef}
              style={{ display: 'none' }}
              className="h-[2px] w-full bg-slate-200/70 overflow-hidden shrink-0"
              aria-hidden="true"
            >
              <div
                ref={tableHScroll.hairlineBarRef}
                className="h-full bg-gradient-to-r from-[#005aab] to-sky-400 origin-left"
                style={{ transform: 'scaleX(0.06)' }}
              />
            </div>

            <div className="relative flex-1 flex flex-col min-h-0">
              {/* Dynamic Left/Right Scroll Edge Shadow Curtains */}
              <div
                ref={tableHScroll.leftShadowRef}
                aria-hidden="true"
                style={{ opacity: 0 }}
                className="table-edge-fade-left pointer-events-none absolute inset-y-0 left-0 w-5 z-20 transition-opacity duration-200"
              />
              <div
                ref={tableHScroll.rightShadowRef}
                aria-hidden="true"
                style={{ opacity: 0 }}
                className="table-edge-fade-right pointer-events-none absolute inset-y-0 right-0 w-6 z-20 transition-opacity duration-200"
              />

              <div
                ref={tableScrollRef}
                title="Giữ Shift + cuộn chuột để kéo ngang · Nhấn đúp STT để sửa nhanh"
                className={`table-scroll-container flex-1 overflow-auto min-h-[460px] ${
                  isKpiCollapsed ? 'max-h-[calc(100vh-116px)]' : 'max-h-[calc(100vh-158px)]'
                }`}
              >
              <table className="w-full text-left border-collapse text-[11px] font-sans tabular-nums">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="sticky-col-stt px-2 py-2.5 font-semibold text-center border-r border-slate-200/90 w-[44px] min-w-[44px]">
                      STT
                    </th>
                    <th
                      onDoubleClick={toggleContractDateSort}
                      onTouchEnd={handleContractDateHeaderTouchEnd}
                      title={
                        contractDateSortOrder === 'asc'
                          ? 'Đang sắp xếp A-Z (Cũ đến mới) • Nhấn 2 lần để đảo Z-A'
                          : 'Đang sắp xếp Z-A (Mới đến cũ) • Nhấn 2 lần để đảo A-Z'
                      }
                      className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 cursor-pointer select-none hover:text-[#005aab] transition-colors"
                    >
                      Ngày tạo HĐ
                    </th>
                    {!compactFocusMode && (
                      <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">
                        Trạng thái hồ sơ
                      </th>
                    )}
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">Mã thanh toán</th>
                    {!compactFocusMode && (
                      <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">Mã thuê bao</th>
                    )}
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 min-w-[130px] max-w-[185px]">
                      Loại dịch vụ
                    </th>
                    {!compactFocusMode && (
                      <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">MST / CCCD</th>
                    )}
                    <th className="sticky-col-customer px-2.5 py-2.5 font-semibold border-r border-slate-200/90 min-w-[175px] max-w-[250px]">
                      Tên khách hàng
                    </th>
                    {!compactFocusMode && (
                      <>
                        <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 min-w-[110px] max-w-[155px]">
                          Gói cước
                        </th>
                        <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-right">
                          Phí DV trước thuế
                        </th>
                        <th
                          title="Số lượng dịch vụ khách hàng sử dụng (có thể nhấn để sửa trực tiếp)"
                          className="px-2 py-2.5 font-semibold border-r border-slate-200/90 text-center"
                        >
                          SL dịch vụ
                        </th>
                        <th
                          title="Đơn giá trước thuế = Phí DV trước thuế × SL dịch vụ"
                          className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-right"
                        >
                          Đơn giá trước thuế
                        </th>
                      </>
                    )}
                    <th
                      title="Tổng tiền sau thuế = Đơn giá trước thuế + Thuế GTGT"
                      className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-right"
                    >
                      Tổng tiền sau thuế
                    </th>
                    {!compactFocusMode && (
                      <>
                        <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-right">
                          Phí thiết bị
                        </th>
                        <th className="px-2 py-2.5 font-semibold border-r border-slate-200/90 text-center">
                          SL TB
                        </th>
                      </>
                    )}
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">Ngày xuất HĐ</th>
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">Số hóa đơn</th>
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90">
                      Ngày thanh toán
                    </th>
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-center">
                      Xác nhận TT
                    </th>
                    {!compactFocusMode && (
                      <>
                        <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-center">
                          Chu kỳ / Hết hạn
                        </th>
                        <th className="px-2 py-2.5 font-semibold border-r border-slate-200/90 text-center">
                          % Lương ĐG
                        </th>
                      </>
                    )}
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-right">
                      Lương đơn giá
                    </th>
                    {!compactFocusMode && (
                      <th className="px-2 py-2.5 font-semibold border-r border-slate-200/90 text-center">
                        % Hoa hồng
                      </th>
                    )}
                    <th className="px-2.5 py-2.5 font-semibold border-r border-slate-200/90 text-right">
                      Hoa hồng
                    </th>
                    <th className="px-2.5 py-2.5 font-semibold text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredRecords.length === 0 ? (
                    <tr>
                      <td colSpan={compactFocusMode ? 13 : 25} className="py-8 text-center text-slate-400">
                        <div className="flex flex-col items-center justify-center gap-2.5 max-w-md mx-auto px-4">
                          <IllustratedEmblem kind="ledger" size={40} rounded="xl" />
                          <p className="text-sm font-semibold text-slate-700">
                            {records.length === 0
                              ? 'Chưa có hợp đồng nào được ghi nhận'
                              : 'Không tìm thấy hợp đồng nào phù hợp với bộ lọc'}
                          </p>
                          <p className="text-xs text-slate-500">
                            {records.length === 0
                              ? 'Bắt đầu thêm hợp đồng mới hoặc tải lên file hóa đơn điện tử XML/PDF để tự động trích xuất.'
                              : 'Thử thay đổi từ khóa tìm kiếm, kỳ lương hoặc đặt lại toàn bộ bộ lọc hiện tại.'}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            {records.length === 0 ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRecord(null);
                                    setPrefillCustomerForModal(null);
                                    setPrefillInvoiceForModal(null);
                                    setPrefillDraftForModal(null);
                                    setPrefillQuoteForModal(null);
                                    setRecordModalOpen(true);
                                  }}
                                  className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold cursor-pointer"
                                >
                                  <PlusCircle className="w-3.5 h-3.5" />
                                  <span>Thêm hợp đồng đầu tiên</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => quickInvoiceInputRef.current?.click()}
                                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-medium cursor-pointer"
                                >
                                  <FileCode2 className="w-3.5 h-3.5 text-[#005aab]" />
                                  <span>Đọc HĐ XML/PDF</span>
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                onClick={resetAllFilters}
                                className="h-8 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                                <span>Đặt lại bộ lọc</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredRecords.map((rec, index) => {
                      const m = computeRecordMetrics(rec, selectedPeriod);
                      const locked = isRecordLocked(rec, lockedPeriods);
                      const canEditInv = canEditInvoiceDate(rec, lockedPeriods);
                      const canEditPay = canEditPaymentDate(rec, lockedPeriods);
                      const recServices = parseRecordServices(rec);
                      const rInfo = computeRenewalInfo(rec);
                      const hasInvoiceNo = Boolean(rec.invoiceNo && rec.invoiceNo.trim());
                      const canShowPaymentQr = hasInvoiceNo && Boolean(rec.paymentCode && rec.paymentCode.trim());
                      const originMonth = getRecordOriginMonth(rec);

                      return (
                        <tr
                          key={rec.id}
                          onContextMenu={(e) => {
                            const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
                            if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
                            e.preventDefault();
                            setRowContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              record: rec,
                              metrics: m,
                              locked,
                              canEditPayment: canEditPay,
                            });
                          }}
                          className={`data-row ${m.rowClass} transition-colors`}
                        >
                          <td
                            onDoubleClick={() => handleOpenEditModal(rec)}
                            onTouchEnd={(e) => handleSttTouchEnd(e, rec)}
                            title={
                              locked
                                ? 'Kỳ đã chốt sổ'
                                : 'Chạm 2 lần vào STT để mở bảng chỉnh sửa hợp đồng'
                            }
                            className="sticky-col-stt px-2 py-2 text-center font-semibold border-r border-slate-200 select-none cursor-pointer group"
                          >
                            <div className="inline-flex items-center justify-center gap-1">
                              <span className="inline-flex items-center justify-center min-w-[22px] px-1 py-0.5 rounded group-hover:bg-blue-600/10 group-hover:text-[#005aab] transition">
                                {index + 1}
                              </span>
                              {locked && (
                                <span title="Kỳ đã chốt sổ">
                                  <Lock className="w-3 h-3 text-slate-500" />
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-2 py-2 2xl:px-2.5 whitespace-nowrap border-r border-slate-200">
                            <div className="font-medium text-slate-900">{formatDateVN(rec.contractDate)}</div>
                            <div
                              className={`text-[10px] font-semibold mt-0.5 ${getRecordStatusTextClass(
                                m.hasInvoiceDate,
                                m.isPaid
                              )}`}
                            >
                              {m.statusLabel}
                            </div>
                            {selectedPeriod !== 'ALL' &&
                              m.periodRole === 'PRIOR_MONTH_UNPAID' && (
                                <div
                                  title="Chuyển tự động từ tháng trước do khách chưa thanh toán — xác nhận TT trong tháng này để tự tính Hoa hồng"
                                  className="inline-block text-[9.5px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 rounded px-1 py-0.5 mt-0.5"
                                >
                                  Tồn từ T{formatPeriodLabel(originMonth)}
                                </div>
                              )}
                            {selectedPeriod !== 'ALL' &&
                              m.hasInvoiceDate &&
                              m.invoiceMonth === selectedPeriod &&
                              m.contractMonth !== selectedPeriod && (
                                <div className="text-[10px] font-medium text-indigo-700 mt-0.5">
                                  Xuất HĐ kỳ {formatPeriodLabel(m.invoiceMonth)}
                                </div>
                              )}
                            {selectedPeriod !== 'ALL' &&
                              m.periodRole === 'PRIOR_MONTH_PAID_NOW' && (
                                <div
                                  title="Hợp đồng tháng trước đã thanh toán trong tháng này — Hoa hồng được tính vào kỳ này"
                                  className="inline-block text-[9.5px] font-semibold text-purple-800 bg-purple-100 border border-purple-200 rounded px-1 py-0.5 mt-0.5"
                                >
                                  Thu từ T{formatPeriodLabel(m.invoiceMonth || m.contractMonth)} · Tính HH
                                </div>
                              )}
                          </td>
                          {!compactFocusMode && (
                            <td className="px-2 py-2 border-r border-slate-200">
                              <select
                                value={rec.docStatus || 'Đủ hồ sơ'}
                                disabled={locked}
                                onChange={(e) =>
                                  handleInlineFieldUpdate(rec.id, 'docStatus', e.target.value)
                                }
                                className="cell-input font-medium min-w-[110px]"
                              >
                                {docStatuses.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </td>
                          )}
                          <td className="px-2 py-2 2xl:px-2.5 font-medium whitespace-nowrap border-r border-slate-200">
                            {canShowPaymentQr ? (
                              <button
                                type="button"
                                onClick={() => handlePaymentCodeClick(rec)}
                                title={
                                  m.isPaid
                                    ? 'Khách đã thanh toán, không cần tạo mã'
                                    : `Nhấn để tạo mã QR thanh toán SHB (Số HĐ: ${rec.invoiceNo})`
                                }
                                className={
                                  m.isPaid
                                    ? 'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded hover:bg-emerald-50 text-emerald-700 border border-transparent hover:border-emerald-200 font-semibold transition cursor-pointer'
                                    : 'inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-blue-50/60 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200/70 hover:border-[#005aab] font-semibold transition cursor-pointer'
                                }
                              >
                                <span className="font-mono text-[10.5px]">{rec.paymentCode}</span>
                                {m.isPaid ? (
                                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                                ) : (
                                  <QrCode className="w-3.5 h-3.5 shrink-0" />
                                )}
                              </button>
                            ) : (
                              <span className="font-mono text-[10.5px] text-slate-700 px-1.5">
                                {rec.paymentCode || '-'}
                              </span>
                            )}
                          </td>
                          {!compactFocusMode && (
                            <td className="px-2 py-2 2xl:px-2.5 font-mono text-[10.5px] font-medium whitespace-nowrap border-r border-slate-200">
                              {rec.subscriberCode}
                            </td>
                          )}
                          <td
                            title={recServices.length > 0 ? recServices.join(', ') : undefined}
                            className="px-2 py-2 2xl:px-2.5 border-r border-slate-200 text-slate-700 font-medium min-w-[130px] max-w-[185px] leading-snug"
                          >
                            <div className="line-clamp-2">
                              {recServices.length > 0 ? recServices.join(', ') : '-'}
                            </div>
                          </td>
                          {!compactFocusMode && (
                            <td className="px-2 py-2 2xl:px-2.5 font-mono text-[10.5px] font-medium whitespace-nowrap border-r border-slate-200 text-slate-700">
                              {rec.taxId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCustomer360Target({
                                      taxId: rec.taxId,
                                      customerName: rec.customerName,
                                    })
                                  }
                                  title="Mở hồ sơ tổng hợp 360° của khách hàng này"
                                  className="hover:text-[#005aab] hover:underline cursor-pointer"
                                >
                                  {rec.taxId}
                                </button>
                              ) : (
                                '-'
                              )}
                            </td>
                          )}
                          <td
                            title={[rec.customerName, rec.note].filter(Boolean).join(' — ')}
                            className="sticky-col-customer px-2 py-2 2xl:px-2.5 font-semibold border-r border-slate-200 text-slate-900 min-w-[180px] max-w-[260px] leading-snug"
                          >
                            <div className="flex items-start justify-between gap-1">
                              <button
                                type="button"
                                onClick={() => setDetailRecordId(rec.id)}
                                title="Mở bảng chi tiết & cập nhật nhanh ở cạnh phải"
                                className="group/cust flex-1 min-w-0 text-left flex items-start justify-between gap-1 cursor-pointer hover:text-[#005aab] transition-colors"
                              >
                                <span className="line-clamp-2 flex-1">{rec.customerName}</span>
                                <PanelRightOpen className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400 opacity-0 group-hover/cust:opacity-100 group-hover/cust:text-[#005aab] transition-opacity" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomer360Target({
                                    taxId: rec.taxId,
                                    customerName: rec.customerName,
                                  })
                                }
                                title="Mở Hồ sơ Khách hàng 360° (lịch sử hợp đồng, doanh thu, công nợ)"
                                className="w-6 h-6 rounded-md text-slate-400 hover:text-[#005aab] hover:bg-blue-50 inline-flex items-center justify-center shrink-0 cursor-pointer"
                              >
                                <Building2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            {compactFocusMode && rec.taxId && (
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomer360Target({
                                    taxId: rec.taxId,
                                    customerName: rec.customerName,
                                  })
                                }
                                title="Mở Hồ sơ Khách hàng 360°"
                                className="text-[10px] font-mono font-normal text-slate-500 hover:text-[#005aab] hover:underline mt-0.5 block cursor-pointer"
                              >
                                MST: {rec.taxId}
                              </button>
                            )}
                            {rec.note && (
                              <div className="text-[10px] font-normal text-slate-500 mt-0.5 line-clamp-1">
                                {rec.note}
                              </div>
                            )}
                          </td>
                          {!compactFocusMode && (
                            <>
                              <td
                                title={rec.packageName || undefined}
                                className="px-2 py-2 2xl:px-2.5 font-medium border-r border-slate-200 text-slate-700 min-w-[110px] max-w-[160px] leading-snug"
                              >
                                <div className="line-clamp-2">{rec.packageName || '-'}</div>
                              </td>
                              <td className="px-2 py-2 2xl:px-2.5 text-right font-medium whitespace-nowrap border-r border-slate-200 tabular-nums">
                                {formatVND(m.unitFeePreTax)}
                              </td>
                              <td className="px-1.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
                                <InlineNumberCell
                                  value={m.serviceQty}
                                  min={1}
                                  max={100000000}
                                  step={1}
                                  formatThousands
                                  disabled={locked}
                                  title={locked ? 'Kỳ đã chốt sổ' : 'Nhập số lượng dịch vụ khách hàng sử dụng (VD: 20.000 hoặc 100.000)'}
                                  onCommit={(val) =>
                                    handleInlineFieldUpdate(rec.id, 'serviceQty', val)
                                  }
                                  className="cell-input w-[90px] min-w-[82px] text-center font-semibold tabular-nums"
                                />
                              </td>
                              <td className="px-2 py-2 2xl:px-2.5 text-right font-semibold whitespace-nowrap border-r border-slate-200 tabular-nums">
                                {formatVND(m.feePreTax)}
                              </td>
                            </>
                          )}
                          <td
                            title={`Thuế ${m.taxRatePct}%: ${formatVND(m.serviceTaxAmount)} (Sửa thuế trong bảng chi tiết hoặc Sửa hợp đồng)`}
                            className="px-2 py-2 2xl:px-2.5 text-right whitespace-nowrap border-r border-slate-200 tabular-nums"
                          >
                            <div className="font-bold text-[#005aab]">
                              {formatVND(m.serviceAfterTax)}
                            </div>
                            {m.equipFeePreTax > 0 && (
                              <div className="text-[10px] font-medium text-slate-500 mt-0.5">
                                Gồm TB: {formatVND(m.feeAfterTax)}
                              </div>
                            )}
                          </td>
                          {!compactFocusMode && (
                            <>
                              <td className="px-2 py-2 2xl:px-2.5 text-right font-medium whitespace-nowrap border-r border-slate-200 tabular-nums">
                                {formatVND(m.equipFeePreTax)}
                              </td>
                              <td className="px-2 py-2 text-center font-medium border-r border-slate-200">
                                {m.equipQty}
                              </td>
                            </>
                          )}
                          <td
                            title={!canEditInv ? 'Kỳ hóa đơn đã chốt sổ' : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'}
                            className="px-1.5 py-2 whitespace-nowrap border-r border-slate-200"
                          >
                            <InlineDateQuickCell
                              isoValue={rec.invoiceDate || ''}
                              placeholder="dd/mm/yyyy"
                              disabled={!canEditInv}
                              title={!canEditInv ? 'Kỳ hóa đơn đã chốt sổ' : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'}
                              onQuickToday={() => handleQuickFillTodayInvoiceDate(rec)}
                              onCommit={(val) =>
                                handleInlineFieldUpdate(rec.id, 'invoiceDate', val)
                              }
                              inputClassName="cell-input w-[104px] text-center"
                            />
                          </td>
                          <td className="px-1.5 py-2 whitespace-nowrap border-r border-slate-200">
                            <InlineTextCell
                              value={rec.invoiceNo || ''}
                              placeholder="Nhập số HĐ"
                              disabled={!canEditInv}
                              title={
                                !canEditInv
                                  ? 'Kỳ hóa đơn đã chốt sổ'
                                  : 'Nhập trực tiếp số hóa đơn (tự điền ngày xuất HĐ nếu chưa có)'
                              }
                              onCommit={(val) => handleInlineFieldUpdate(rec.id, 'invoiceNo', val)}
                              className="cell-input w-[92px] font-mono text-[11px]"
                            />
                          </td>
                          <td
                            title={!canEditPay ? 'Kỳ thanh toán đã chốt sổ' : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'}
                            className="px-1.5 py-2 whitespace-nowrap border-r border-slate-200"
                          >
                            <InlineDateQuickCell
                              isoValue={rec.paymentDate || ''}
                              placeholder="dd/mm/yyyy"
                              disabled={!canEditPay}
                              title={!canEditPay ? 'Kỳ thanh toán đã chốt sổ' : 'Nhập ngày, chọn lịch hoặc nháy đúp để điền hôm nay'}
                              onQuickToday={() => handleQuickFillTodayPaymentDate(rec)}
                              onCommit={(val) =>
                                handleInlineFieldUpdate(rec.id, 'paymentDate', val)
                              }
                              inputClassName="cell-input w-[104px] text-center"
                            />
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap border-r border-slate-200">
                            <button
                              type="button"
                              disabled={!canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)}
                              onClick={() => handleToggleQuickPayment(rec.id)}
                              title={
                                !canEditPay
                                  ? 'Kỳ thanh toán đã chốt sổ'
                                  : m.isPaid
                                    ? 'Nhấn để chuyển về Chưa TT'
                                    : selectedPeriod !== 'ALL'
                                      ? `Nhấn để xác nhận Đã TT trong T${formatPeriodLabel(selectedPeriod)} (tự tính Hoa hồng)`
                                      : 'Nhấn để xác nhận Đã TT hôm nay'
                              }
                              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition ${
                                !canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)
                                  ? 'bg-slate-100 text-slate-400 border border-dashed border-slate-300 cursor-not-allowed'
                                  : m.isPaid
                                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                    : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-300 cursor-pointer'
                              }`}
                            >
                              {m.isPaid ? 'Đã TT' : 'Chưa TT'}
                            </button>
                          </td>
                          {!compactFocusMode && (
                            <>
                              <td className="px-2.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
                                {!rInfo.hasCycle ? (
                                  <span className="text-[11px] text-slate-400">Không TH</span>
                                ) : rInfo.status === 'EXPIRED' ? (
                                  <div className="inline-flex flex-col items-center">
                                    <span className="text-[10.5px] font-semibold text-rose-700">
                                      Hết hạn ({Math.abs(rInfo.daysLeft ?? 0)}n)
                                    </span>
                                    <span className="text-[10px] text-slate-500 mt-0.5">
                                      {rInfo.expiryVN}
                                    </span>
                                  </div>
                                ) : rInfo.status === 'EXPIRING_60' ? (
                                  <div className="inline-flex flex-col items-center">
                                    <span className="text-[10.5px] font-semibold text-amber-700">
                                      Còn {rInfo.daysLeft} ngày
                                    </span>
                                    <span className="text-[10px] text-slate-500 mt-0.5">
                                      {rInfo.expiryVN}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="inline-flex flex-col items-center">
                                    <span className="text-[10.5px] font-medium text-emerald-700">
                                      {rec.cycleMonths}T · Còn {rInfo.daysLeft}n
                                    </span>
                                    <span className="text-[10px] text-slate-500 mt-0.5">
                                      {rInfo.expiryVN}
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td className="px-1.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
                                <InlineNumberCell
                                  value={Number(rec.unitSalaryPct) || 0}
                                  disabled={locked}
                                  onCommit={(val) =>
                                    handleInlineFieldUpdate(rec.id, 'unitSalaryPct', val)
                                  }
                                  className="cell-input w-[44px] text-center font-semibold"
                                />
                              </td>
                            </>
                          )}
                          <td className="px-2 py-2 2xl:px-2.5 text-right font-semibold whitespace-nowrap border-r border-slate-200">
                            {formatVND(m.unitSalaryAmount)}
                          </td>
                          {!compactFocusMode && (
                            <td className="px-1.5 py-2 text-center whitespace-nowrap border-r border-slate-200">
                              <InlineNumberCell
                                value={Number(rec.commissionPct) || 0}
                                disabled={locked}
                                onCommit={(val) =>
                                  handleInlineFieldUpdate(rec.id, 'commissionPct', val)
                                }
                                className="cell-input w-[44px] text-center font-semibold"
                              />
                            </td>
                          )}
                          <td className="px-2 py-2 2xl:px-2.5 text-right font-semibold whitespace-nowrap border-r border-slate-200">
                            {formatVND(m.commissionAmount)}
                          </td>
                          <td className="px-2 py-2 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => setNoticeRecord(rec)}
                                title="Xuất Giấy báo phí / Đề nghị thanh toán A4"
                                className="p-1.5 rounded-md bg-white hover:bg-[#005aab] text-[#005aab] hover:text-white border border-slate-200 transition cursor-pointer"
                              >
                                <FileText className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setWordExportRecord(rec)}
                                title="Xuất Hợp đồng / Biên bản bàn giao Word (.docx)"
                                className="p-1.5 rounded-md bg-white hover:bg-indigo-600 text-indigo-700 hover:text-white border border-slate-200 transition cursor-pointer"
                              >
                                <FileSignature className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setAttachmentRecord(rec)}
                                title={
                                  (rec.attachments?.length || 0) > 0
                                    ? `Xem / quản lý ${rec.attachments?.length} chứng từ (UNC)`
                                    : 'Đính kèm ảnh chuyển khoản (UNC) / chứng từ'
                                }
                                className={`inline-flex items-center gap-0.5 p-1.5 rounded-md border transition cursor-pointer ${
                                  (rec.attachments?.length || 0) > 0
                                    ? 'bg-white hover:bg-[#005aab] text-[#005aab] hover:text-white border-slate-200'
                                    : 'bg-white hover:bg-slate-100 text-slate-500 border-slate-200'
                                }`}
                              >
                                <Paperclip className="w-3.5 h-3.5" />
                                {(rec.attachments?.length || 0) > 0 && (
                                  <span className="text-[10px] font-bold tabular-nums">
                                    {rec.attachments?.length}
                                  </span>
                                )}
                              </button>
                              <button
                                type="button"
                                disabled={locked}
                                onClick={() => handleDeleteRecord(rec)}
                                className="p-1.5 rounded-md bg-white hover:bg-red-600 text-red-600 hover:text-white border border-slate-200 transition cursor-pointer disabled:opacity-40"
                                title="Xóa hợp đồng"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-slate-900 text-white font-semibold text-[11px] tabular-nums sticky bottom-0 z-20">
                  <tr>
                    <td className="sticky-col-stt px-2 py-2.5 text-center bg-slate-950 border-r border-slate-700 whitespace-nowrap">
                      {totals.count}
                    </td>
                    {compactFocusMode ? (
                      <>
                        <td
                          colSpan={4}
                          title="Chỉ cộng doanh thu từ các thuê bao đã xuất hóa đơn"
                          className="px-2.5 py-2.5 text-right text-slate-300 border-r border-slate-700"
                        >
                          Tổng cộng ({totals.count} HĐ
                          {totals.billedCount < totals.count
                            ? ` · tính DT ${totals.billedCount} đã xuất HĐ`
                            : ''}
                          ):
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-sky-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.totalFeeAfterTax)}
                        </td>
                        <td
                          colSpan={4}
                          className="px-2.5 py-2.5 text-right text-slate-300 border-r border-slate-700"
                        >
                          Tổng lương ĐG + Hoa hồng:
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-indigo-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.unitSalaryTotal)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-emerald-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.commissionTotal)}
                        </td>
                        <td className="px-2.5 py-2.5 text-center text-emerald-300 font-bold whitespace-nowrap">
                          {formatVND(totals.netSalaryTotal)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td
                          colSpan={8}
                          title="Chỉ cộng doanh thu từ các thuê bao đã xuất hóa đơn"
                          className="px-2.5 py-2.5 text-right text-slate-300 border-r border-slate-700"
                        >
                          Tổng cộng ({totals.count} HĐ
                          {totals.billedCount < totals.count
                            ? ` · tính DT ${totals.billedCount} đã xuất HĐ`
                            : ''}
                          ):
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-400 whitespace-nowrap border-r border-slate-700">
                          —
                        </td>
                        <td className="px-2 py-2.5 text-center text-sky-300 border-r border-slate-700">
                          {formatQtyVN(totals.totalServiceQty)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-amber-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.totalFeePreTax)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-sky-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.totalFeeAfterTax)}
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-slate-200 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.totalEquipFeePreTax)}
                        </td>
                        <td className="px-2 py-2.5 text-center text-sky-300 border-r border-slate-700">
                          {formatQtyVN(totals.totalEquipQty)}
                        </td>
                        <td
                          colSpan={6}
                          className="px-2.5 py-2.5 text-right text-slate-300 border-r border-slate-700"
                        >
                          Tổng lương ĐG + Hoa hồng:
                        </td>
                        <td className="px-2.5 py-2.5 text-right text-indigo-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.unitSalaryTotal)}
                        </td>
                        <td className="px-2 py-2.5 border-r border-slate-700" />
                        <td className="px-2.5 py-2.5 text-right text-emerald-300 whitespace-nowrap border-r border-slate-700">
                          {formatVND(totals.commissionTotal)}
                        </td>
                        <td className="px-2.5 py-2.5 text-center text-emerald-300 font-bold whitespace-nowrap">
                          {formatVND(totals.netSalaryTotal)}
                        </td>
                      </>
                    )}
                  </tr>
                </tfoot>
              </table>
              </div>
            </div>
          </section>
        ) : (
          /* 3B. MOBILE CARD VIEW SECTION */
          <section className="flex-1 flex flex-col gap-2.5">
            {filteredRecords.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <span className="text-[11px] font-medium text-slate-500">
                  Hiển thị <strong className="text-slate-800">{filteredRecords.length}</strong> hợp đồng
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={toggleContractDateSort}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                  >
                    {contractDateSortOrder === 'asc' ? (
                      <ArrowUp className="w-3.5 h-3.5 text-[#005aab]" />
                    ) : (
                      <ArrowDown className="w-3.5 h-3.5 text-[#005aab]" />
                    )}
                    <span>Ngày HĐ: {contractDateSortOrder === 'asc' ? 'A-Z' : 'Z-A'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={toggleAllMobileCards}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-700 transition cursor-pointer"
                  >
                    {allMobileCardsExpanded ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Thu gọn tất cả</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5" />
                        <span>Mở rộng tất cả</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 sm:gap-3">
              {filteredRecords.length === 0 ? (
                <div className="col-span-full bg-white rounded-lg border border-slate-200 p-6 text-center flex flex-col items-center gap-2.5">
                  <IllustratedEmblem kind="ledger" size={40} rounded="xl" />
                  <p className="text-sm font-semibold text-slate-700">
                    {records.length === 0
                      ? 'Chưa có hợp đồng nào'
                      : 'Không tìm thấy hợp đồng phù hợp'}
                  </p>
                  <p className="text-xs text-slate-500 max-w-xs">
                    {records.length === 0
                      ? 'Nhấn nút thêm mới bên dưới để ghi nhận hợp đồng đầu tiên.'
                      : 'Hãy thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc.'}
                  </p>
                  {records.length === 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingRecord(null);
                        setPrefillCustomerForModal(null);
                        setPrefillInvoiceForModal(null);
                        setPrefillDraftForModal(null);
                        setPrefillQuoteForModal(null);
                        setRecordModalOpen(true);
                      }}
                      className="h-9 inline-flex items-center gap-1.5 px-4 rounded-md btn-primary-vnpt text-xs font-semibold cursor-pointer mt-1"
                    >
                      <PlusCircle className="w-4 h-4" />
                      <span>Thêm hợp đồng đầu tiên</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="h-9 inline-flex items-center gap-1.5 px-4 rounded-md bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer mt-1"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Đặt lại bộ lọc</span>
                    </button>
                  )}
                </div>
              ) : (
                filteredRecords.map((rec, index) => {
                  const m = computeRecordMetrics(rec, selectedPeriod);
                  const locked = isRecordLocked(rec, lockedPeriods);
                  const canEditInv = canEditInvoiceDate(rec, lockedPeriods);
                  const canEditPay = canEditPaymentDate(rec, lockedPeriods);
                  const originMonth = getRecordOriginMonth(rec);
                  const recServices = parseRecordServices(rec);
                  const rInfo = computeRenewalInfo(rec);
                  const hasInvoiceNo = Boolean(rec.invoiceNo && rec.invoiceNo.trim());
                  const hasPaymentCode = Boolean(rec.paymentCode && rec.paymentCode.trim());
                  const customerPhoneNum = resolveCustomerPhone(rec);
                  const telHref = customerPhoneNum
                    ? `tel:${customerPhoneNum.replace(/[^\d+]/g, '')}`
                    : '';
                  const isExpanded = Boolean(expandedCardIds[rec.id]);
                  const serviceSummary =
                    recServices.length > 1
                      ? `${recServices[0]} +${recServices.length - 1}`
                      : recServices[0] || 'Chưa chọn dịch vụ';

                  return (
                    <div
                      key={rec.id}
                      className={`mobile-contract-card studio-card-item p-3 sm:p-3.5 border space-y-2.5 h-full ${m.cardClass}`}
                    >
                      {/* Compact Header Row: Meta + Customer Name + Amount */}
                      <div className="flex items-start justify-between gap-2 font-sans tabular-nums">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500">
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(rec)}
                              title={locked ? 'Kỳ đã chốt sổ' : 'Chạm để mở chỉnh sửa'}
                              className="font-mono font-semibold text-slate-700 hover:text-[#005aab] cursor-pointer"
                            >
                              #{index + 1}
                            </button>
                            <span>·</span>
                            <span className="font-medium text-slate-700">
                              {formatDateVN(rec.contractDate)}
                            </span>
                            <span>·</span>
                            <span
                              className={`font-semibold ${getRecordStatusTextClass(
                                m.hasInvoiceDate,
                                m.isPaid
                              )}`}
                            >
                              {m.statusLabel}
                            </span>
                            {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_UNPAID' && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                                Tồn từ T{formatPeriodLabel(originMonth)}
                              </span>
                            )}
                            {selectedPeriod !== 'ALL' && m.periodRole === 'PRIOR_MONTH_PAID_NOW' && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-semibold">
                                Thu từ T{formatPeriodLabel(m.invoiceMonth || m.contractMonth)} · HH
                              </span>
                            )}
                            {locked && <Lock className="w-3 h-3 text-slate-400" />}
                          </div>

                          <button
                            type="button"
                            onClick={() => setDetailRecordId(rec.id)}
                            title="Mở bảng chi tiết hợp đồng"
                            className="text-left block w-full text-[13.5px] font-bold text-slate-900 hover:text-[#005aab] mt-0.5 leading-snug cursor-pointer"
                          >
                            {rec.customerName}
                          </button>

                          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                            <span className="truncate">
                              {serviceSummary}
                              {rec.taxId ? ` · MST ${rec.taxId}` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setCustomer360Target({
                                  taxId: rec.taxId,
                                  customerName: rec.customerName,
                                })
                              }
                              title="Xem Hồ sơ Khách hàng 360°"
                              className="text-[10.5px] font-semibold text-[#005aab] hover:underline shrink-0 cursor-pointer"
                            >
                              · 360°
                            </button>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="font-bold text-[13.5px] text-[#005aab] leading-tight">
                            {formatVND(m.serviceAfterTax)}
                          </div>
                          <div className="text-[10.5px] font-semibold text-emerald-700 mt-0.5">
                            TN: {formatVND(m.netIncomeAmount)}
                          </div>
                        </div>
                      </div>

                      {/* Inline Quick Edit: Số HĐ & Ngày thanh toán directly on card */}
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100 text-[11px] tabular-nums">
                        <div>
                          <div className="text-[10px] font-medium text-slate-500 mb-0.5">
                            Số hóa đơn
                          </div>
                          <InlineTextCell
                            value={rec.invoiceNo || ''}
                            placeholder="Nhập số HĐ"
                            disabled={!canEditInv}
                            onCommit={(val) => handleInlineFieldUpdate(rec.id, 'invoiceNo', val)}
                            className="cell-input w-full h-8 px-2 font-mono text-[11.5px] bg-white"
                          />
                        </div>
                        <div>
                          <div className="text-[10px] font-medium text-slate-500 mb-0.5">
                            Ngày thanh toán
                          </div>
                          <InlineDateQuickCell
                            isoValue={rec.paymentDate || ''}
                            placeholder="dd/mm/yyyy"
                            disabled={!canEditPay}
                            onQuickToday={() => handleQuickFillTodayPaymentDate(rec)}
                            onCommit={(val) =>
                              handleInlineFieldUpdate(rec.id, 'paymentDate', val)
                            }
                            inputClassName="cell-input w-full h-8 px-2 text-[11.5px] bg-white"
                          />
                        </div>
                      </div>

                      {/* 1-Tap Field Action Bar: Đã thu | VietQR | Gọi | Chi tiết */}
                      <div className="grid grid-cols-4 gap-1.5 pt-2 border-t border-slate-100">
                        <button
                          type="button"
                          disabled={!canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)}
                          onClick={() => handleToggleQuickPayment(rec.id)}
                          className={`min-h-[38px] px-1.5 rounded-lg text-[11px] font-bold inline-flex items-center justify-center gap-1 transition ${
                            !canEditPay || (!m.isPaid && !m.hasInvoiceDate && !canEditInv)
                              ? 'bg-slate-100 text-slate-400 border border-dashed border-slate-300 cursor-not-allowed'
                              : m.isPaid
                                ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                                : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-300 cursor-pointer'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{m.isPaid ? 'Đã thu' : 'Thu tiền'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            if (!hasPaymentCode || !hasInvoiceNo) {
                              showToast(
                                !hasPaymentCode
                                  ? 'Hợp đồng chưa có Mã thanh toán để tạo mã VietQR.'
                                  : 'Vui lòng nhập Số hóa đơn ở ô trên để mở mã VietQR.',
                                'warning'
                              );
                              return;
                            }
                            handlePaymentCodeClick(rec);
                          }}
                          className={`min-h-[38px] px-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer ${
                            hasPaymentCode && hasInvoiceNo && !m.isPaid
                              ? 'bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border-blue-200'
                              : 'bg-white hover:bg-slate-50 text-slate-600 border-slate-200'
                          }`}
                        >
                          <QrCode className="w-3.5 h-3.5 shrink-0" />
                          <span>VietQR</span>
                        </button>

                        {telHref ? (
                          <a
                            href={telHref}
                            title={`Gọi khách hàng: ${customerPhoneNum}`}
                            className="min-h-[38px] px-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                          >
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            <span>Gọi</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              showToast(
                                'Khách hàng chưa lưu SĐT. Đang mở chỉnh sửa để bổ sung SĐT.',
                                'info'
                              );
                              handleOpenEditModal(rec);
                            }}
                            className="min-h-[38px] px-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-500 border border-slate-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Phone className="w-3.5 h-3.5 shrink-0" />
                            <span>Gọi</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => toggleMobileCard(rec.id)}
                          aria-expanded={isExpanded}
                          className="min-h-[38px] px-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-[11px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <span>{isExpanded ? 'Gọn' : 'Thêm'}</span>
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                          )}
                        </button>
                      </div>

                      {/* Expandable Full Details & Secondary Document Actions */}
                      {isExpanded && (
                        <div className="pt-2.5 border-t border-slate-100 text-[11px] tabular-nums space-y-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <div>
                              <div className="text-[10px] text-slate-500">Trước thuế (SL: {formatQtyVN(m.serviceQty)})</div>
                              <div className="font-semibold text-slate-800">{formatVND(m.feePreTax)}</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Mã thanh toán</div>
                              <div className="font-mono font-medium text-slate-800 truncate">{rec.paymentCode || '-'}</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Ngày xuất HĐ</div>
                              <div className="font-medium text-slate-800">
                                {rec.invoiceDate ? formatDateVN(rec.invoiceDate) : 'Chưa xuất HĐ'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Chu kỳ / Hết hạn</div>
                              <div className="font-medium text-slate-800">
                                {rInfo.hasCycle ? `${rec.cycleMonths}T · ${rInfo.expiryVN}` : 'Không thời hạn'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">SĐT liên hệ</div>
                              <div className="font-medium text-slate-800">{customerPhoneNum || 'Chưa lưu'}</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-slate-500">Hồ sơ</div>
                              <div className="font-medium text-slate-800">{rec.docStatus || 'Đủ hồ sơ'}</div>
                            </div>
                          </div>

                          {rec.note && (
                            <div className="text-[11px] text-slate-500 pt-1 border-t border-slate-100">
                              Ghi chú: {rec.note}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-100">
                            <button
                              type="button"
                              onClick={() => setNoticeRecord(rec)}
                              className="h-8 px-2.5 rounded-md bg-white text-[#005aab] hover:bg-blue-50 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" />
                              <span>Giấy báo phí</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setWordExportRecord(rec)}
                              className="h-8 px-2.5 rounded-md bg-white text-indigo-700 hover:bg-indigo-50 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileSignature className="w-3.5 h-3.5" />
                              <span>Word HĐ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setAttachmentRecord(rec)}
                              className="h-8 px-2.5 rounded-md bg-white text-slate-700 hover:bg-slate-50 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Paperclip className="w-3.5 h-3.5" />
                              <span>UNC ({rec.attachments?.length || 0})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEditModal(rec)}
                              className="h-8 px-2.5 rounded-md bg-white text-slate-700 hover:text-[#005aab] border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Sửa</span>
                            </button>
                            {!locked && (
                              <button
                                type="button"
                                onClick={() => handleDeleteRecord(rec)}
                                className="h-8 px-2 rounded-md bg-white text-red-600 hover:bg-red-50 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="bg-slate-900 text-white rounded-2xl p-3.5 text-xs tabular-nums shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  Tổng: <strong>{totals.count} HĐ</strong> ({formatQtyVN(totals.totalServiceQty)} SL) · Trước thuế:{' '}
                  <strong className="text-amber-300">{formatVND(totals.totalFeePreTax)}</strong> · Sau thuế:{' '}
                  <strong className="text-sky-300">{formatVND(totals.totalFeeAfterTax)}</strong>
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
          </>
        )}
        </div>
        </div>
        )}

        <footer className="py-1.5 text-center shrink-0">
          <p className="text-[11px] text-slate-500">
            © 2026 · Phát triển bởi{' '}
            <button
              type="button"
              onClick={() => setAuthorModalOpen(true)}
              className="font-semibold text-slate-700 hover:text-[#005aab] hover:underline transition cursor-pointer"
              title="Xem thông tin tác giả & bản quyền"
            >
              Đoàn Trung Kiên (Kiendt.stg)
            </button>{' '}
            · Viễn Thông Cần Thơ - VNPT Ngã Năm
          </p>
        </footer>
      </main>
      </div>

      {/* MOBILE THUMB-ZONE FIXED BOTTOM NAVIGATION BAR (4 Core Actions) */}
      {Boolean(activeUsername && !isRestoringSession) && (
      <Suspense fallback={null}>
      <MobileBottomNav
        visible={true}
        isAdminPortalMode={isAdminPortalMode}
        adminActiveTab={adminPortalTab}
        onSelectAdminTab={(tab) => setAdminPortalTab(tab)}
        workspaceMenu={workspaceMenu}
        isDebtOpen={debtModalOpen}
        isRenewalOpen={renewalModalOpen}
        unpaidDebtCount={records.filter((r) => Boolean(r.invoiceDate) && !r.paymentDate).length}
        renewalNeedActionCount={renewalNeedActionCount}
        onSelectRecords={() => {
          setDebtModalOpen(false);
          setRenewalModalOpen(false);
          if (workspaceMenu === 'records') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            setWorkspaceMenu('records');
          }
        }}
        onOpenNewRecord={() => {
          setEditingRecord(null);
          setPrefillCustomerForModal(null);
          setPrefillInvoiceForModal(null);
          setPrefillDraftForModal(null);
          setPrefillQuoteForModal(null);
          setAutoOpenCameraInModal(false);
          setRecordModalOpen(true);
        }}
        onQuickCameraScan={() => {
          setEditingRecord(null);
          setPrefillCustomerForModal(null);
          setPrefillInvoiceForModal(null);
          setPrefillDraftForModal(null);
          setPrefillQuoteForModal(null);
          setAutoOpenCameraInModal(true);
          setRecordModalOpen(true);
        }}
        onOpenDebtModal={() => {
          setRenewalModalOpen(false);
          setDebtModalOpen(true);
        }}
        onOpenRenewalModal={() => {
          setDebtModalOpen(false);
          setRenewalModalOpen(true);
        }}
      />
      </Suspense>
      )}

      {/* LAZY MODALS & DRAWERS (mounted only when open so initial load stays ultra-light) */}
      <Suspense fallback={null}>
      {recordModalOpen && (
      <RecordModal
        open={recordModalOpen}
        editingRecord={editingRecord}
        allRecords={records}
        generatedContracts={generatedContracts}
        savedCustomers={savedCustomers}
        prefillCustomer={prefillCustomerForModal}
        prefillInvoice={prefillInvoiceForModal}
        prefillDraft={prefillDraftForModal}
        prefillQuote={prefillQuoteForModal}
        targetUsername={targetUsername}
        services={services}
        docStatuses={docStatuses}
        lockedPeriods={lockedPeriods}
        wordTemplates={wordTemplates}
        quotes={quotes}
        onOpenTemplatesMenu={() => {
          setRecordModalOpen(false);
          setWorkspaceMenu('templates');
        }}
        onOpenQuotesMenu={() => {
          setRecordModalOpen(false);
          setWorkspaceMenu('quotes');
        }}
        onClose={() => {
          setRecordModalOpen(false);
          setAutoOpenCameraInModal(false);
          setEditingRecord(null);
          setPrefillCustomerForModal(null);
          setPrefillInvoiceForModal(null);
          setPrefillDraftForModal(null);
          setPrefillQuoteForModal(null);
        }}
        onSave={handleSaveRecord}
        onOpenCustomOption={(t) => setCustomOptionModalType(t)}
        onQuickAddService={handleQuickAddService}
        onLinkCustomer={handleUpsertSavedCustomer}
        autoOpenCamera={autoOpenCameraInModal}
        onAutoOpenCameraConsumed={() => setAutoOpenCameraInModal(false)}
        showToast={showToast}
      />
      )}

      {customOptionModalType !== null && (
      <CustomOptionModal
        open={customOptionModalType !== null}
        type={customOptionModalType || 'service'}
        items={customOptionModalType === 'service' ? services : docStatuses}
        onClose={() => setCustomOptionModalType(null)}
        onAdd={handleAddCustomOption}
        onRename={handleRenameCustomOption}
        onDelete={handleDeleteCustomOption}
      />
      )}

      {renewalModalOpen && (
      <RenewalCenterModal
        open={renewalModalOpen}
        records={records}
        onClose={() => setRenewalModalOpen(false)}
        showToast={showToast}
      />
      )}

      {debtModalOpen && (
      <DebtStatusModal
        open={debtModalOpen}
        records={records}
        onClose={() => setDebtModalOpen(false)}
        showToast={showToast}
      />
      )}

      {payslipModalOpen && (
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
        onSavePreparerSignature={handleSavePreparerSignature}
        onOpenProfileModal={(focusSection) =>
          setProfileModalState({ open: true, focus: focusSection || 'personal' })
        }
        showToast={showToast}
      />
      )}

      {profileModalState.open && (
      <ProfileInfoModal
        open={profileModalState.open}
        focusSection={profileModalState.focus}
        targetUsername={targetUsername}
        targetProfile={targetProfile}
        isViewingMember={isViewingMember}
        onClose={() => setProfileModalState({ open: false, focus: 'personal' })}
        onSave={handleSaveProfile}
      />
      )}

      {(changePwdModalState.open || mustChangePassword) && (
      <ChangePasswordModal
        open={changePwdModalState.open || mustChangePassword}
        isForced={changePwdModalState.forced || mustChangePassword}
        reason={forcePasswordReason}
        username={activeUsername}
        onClose={() => setChangePwdModalState({ open: false, forced: false })}
        onSuccess={() => {
          setMustChangePassword(false);
          setForcePasswordReason('');
          setChangePwdModalState({ open: false, forced: false });
          showToast('Đổi mật khẩu thành công!', 'success');
        }}
      />
      )}

      {adminMembersModalState.open && (
      <AdminMembersModal
        open={adminMembersModalState.open}
        initialTab={adminMembersModalState.tab}
        viewedMemberUsername={viewedMemberUsername}
        currentSessionStartedAt={currentSessionStartedAt}
        onClose={() => setAdminMembersModalState((prev) => ({ ...prev, open: false }))}
        onInspectMember={handleInspectMember}
        onExitMemberView={handleExitMemberView}
        onRequestConfirm={requestConfirm}
        showToast={showToast}
      />
      )}

      {driveModalOpen && (
      <DriveModal
        open={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        driveConnected={driveConnected}
        driveUserEmail={driveUserEmail}
        onDownloadBackup={handleDownloadBackupJson}
        buildBackupBlob={buildBackupBlob}
        showToast={showToast}
        onDriveStateChange={refreshDriveStatus}
      />
      )}

      {excelExportModalOpen && (
      <ExcelExportModal
        open={excelExportModalOpen}
        onClose={() => setExcelExportModalOpen(false)}
        allRecords={records}
        filteredRecords={filteredRecords}
        savedCustomers={savedCustomers}
        generatedContracts={generatedContracts}
        services={services}
        selectedPeriod={selectedPeriod}
        showToast={showToast}
      />
      )}

      {contractRegistryModalOpen && (
      <ContractCodeRegistryModal
        open={contractRegistryModalOpen}
        onClose={() => setContractRegistryModalOpen(false)}
        records={records}
        generatedContracts={generatedContracts}
        services={services}
        lockedPeriods={lockedPeriods}
        onUpdateContractNumber={handleUpdateContractNumberRegistry}
        onOpenWordExportForRecord={(rec) => setWordExportRecord(rec)}
        onOpenExcelExport={() => setExcelExportModalOpen(true)}
        showToast={showToast}
      />
      )}

      {trashModalOpen && (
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
      )}

      {Boolean(qrRecord) && (
      <PaymentQrModal
        open={Boolean(qrRecord)}
        record={qrRecord}
        onClose={() => setQrRecord(null)}
        showToast={showToast}
      />
      )}

      {Boolean(noticeRecord) && (
      <PaymentNoticeModal
        open={Boolean(noticeRecord)}
        record={noticeRecord}
        targetUsername={targetUsername}
        targetProfile={targetProfile}
        onClose={() => setNoticeRecord(null)}
        showToast={showToast}
      />
      )}

      {Boolean(wordExportRecord) && (
      <WordExportModal
        open={Boolean(wordExportRecord)}
        record={wordExportRecord}
        allRecords={records}
        generatedContracts={generatedContracts}
        savedCustomers={savedCustomers}
        availableServices={services}
        quotes={quotes}
        targetUsername={targetUsername}
        targetProfile={targetProfile}
        isLocked={isRecordLocked(wordExportRecord, lockedPeriods)}
        onSaveCustomerLegalInfo={handleSaveCustomerLegalInfo}
        onContractGenerated={(savedMeta) => {
          void reloadGeneratedContracts();
          if (
            savedMeta?.recordId &&
            !savedMeta.recordId.startsWith('draft_customer_') &&
            savedMeta.contractNumber?.trim()
          ) {
            const linkedRec = records.find((r) => r.id === savedMeta.recordId);
            if (
              linkedRec &&
              !isRecordLocked(linkedRec, lockedPeriods) &&
              (savedMeta.docKind === 'CONTRACT' || !linkedRec.contractNumber?.trim()) &&
              linkedRec.contractNumber !== savedMeta.contractNumber.trim()
            ) {
              const syncedRec: ContractRecord = {
                ...linkedRec,
                contractNumber: savedMeta.contractNumber.trim(),
                updatedAt: new Date().toISOString(),
              };
              setRecords((prev) =>
                prev
                  .map((r) => (r.id === syncedRec.id ? syncedRec : r))
                  .sort(compareRecordsByContractDateAsc)
              );
              setWordExportRecord((prev) =>
                prev && prev.id === syncedRec.id ? syncedRec : prev
              );
              void executeCloudMutation({ type: 'upsertRecord', record: syncedRec });
            }
          }
        }}
        onConvertDraftToRecord={handleConvertWordModalDraftToRecord}
        onTemplateLibraryChanged={() => void reloadWordTemplates()}
        onClose={() => {
          setWordExportRecord(null);
        }}
        showToast={showToast}
      />
      )}

      {Boolean(attachmentRecord) && (
      <RecordAttachmentsModal
        open={Boolean(attachmentRecord)}
        record={attachmentRecord}
        allRecords={records}
        isLocked={isRecordLocked(attachmentRecord, lockedPeriods)}
        onClose={() => setAttachmentRecord(null)}
        onSaveAttachments={handleSaveAttachments}
        onLinkCustomer={handleUpsertSavedCustomer}
        showToast={showToast}
      />
      )}

      {customerDirModalOpen && (
      <CustomerDirectoryModal
        open={customerDirModalOpen}
        records={records}
        savedCustomers={savedCustomers}
        onClose={() => setCustomerDirModalOpen(false)}
        onSaveCustomer={handleUpsertSavedCustomer}
        onDeleteSavedCustomer={handleDeleteSavedCustomer}
        onCreateContractFromCustomer={handleCreateContractFromCustomer}
        onExportDraftContractForCustomer={handleExportDraftContractForCustomer}
        onOpenCustomer360={(item) => {
          setCustomerDirModalOpen(false);
          setCustomer360Target({ taxId: item.taxId, customerName: item.customerName });
        }}
        onOpenAiTaxCheck={() => handleOpenAiAssistantTab('taxCheck')}
        showToast={showToast}
      />
      )}

      {Boolean(customer360Target) && (
      <Customer360Modal
        target={customer360Target}
        records={records}
        savedCustomers={savedCustomers}
        availableServices={services}
        lockedPeriods={lockedPeriods}
        onClose={() => setCustomer360Target(null)}
        onCreateContractForCustomer={handleCreateContractFromCustomer}
        onInspectRecord={(rec) => setDetailRecordId(rec.id)}
        onEditRecord={handleOpenEditModal}
        onOpenPaymentNotice={(rec) => setNoticeRecord(rec)}
        onOpenQr={(rec) => setQrRecord(rec)}
        onToggleQuickPayment={handleToggleQuickPayment}
        showToast={showToast}
      />
      )}

      {preCloseAuditOpen && (
      <PreCloseAuditModal
        open={preCloseAuditOpen}
        selectedPeriod={selectedPeriod}
        isSelectedPeriodLocked={isSelectedPeriodLocked}
        report={preCloseAuditReport}
        onClose={() => setPreCloseAuditOpen(false)}
        onEditRecord={handleOpenEditModal}
        onInspectRecord={(rec) => setDetailRecordId(rec.id)}
        onOpenPaymentNotice={(rec) => setNoticeRecord(rec)}
        onOpenCustomer360={(rec) =>
          setCustomer360Target({ taxId: rec.taxId, customerName: rec.customerName })
        }
        onToggleLockPeriod={handleToggleLockPeriod}
        onOpenPayslip={() => setPayslipModalOpen(true)}
      />
      )}

      {digitalCardModalOpen && (
      <DigitalCardModal
        open={digitalCardModalOpen}
        username={targetUsername || activeUsername}
        profile={targetProfile}
        onClose={() => setDigitalCardModalOpen(false)}
        showToast={showToast}
      />
      )}

      {quickVatCalcOpen && (
      <QuickVatCalcModal
        open={quickVatCalcOpen}
        onClose={() => setQuickVatCalcOpen(false)}
        onCreateContractFromCalc={handleCreateContractFromVatCalc}
        showToast={showToast}
      />
      )}

      {backupSnapshotModalOpen && (
      <BackupSnapshotModal
        open={backupSnapshotModalOpen}
        username={targetUsername || activeUsername}
        records={records}
        savedCustomers={savedCustomers}
        services={services}
        docStatuses={docStatuses}
        lockedPeriods={lockedPeriods}
        monthlyTarget={monthlyTarget}
        onClose={() => setBackupSnapshotModalOpen(false)}
        onRestoreBackup={handleRestoreBackup}
        showToast={showToast}
      />
      )}

      {authorModalOpen && (
      <AuthorInfoModal open={authorModalOpen} onClose={() => setAuthorModalOpen(false)} />
      )}

      {Boolean(detailRecord) && (
      <ContractDetailDrawer
        record={detailRecord}
        recordIndex={detailRecordFilteredIndex}
        totalCount={filteredRecords.length}
        canPrev={detailRecordFilteredIndex > 0}
        canNext={
          detailRecordFilteredIndex >= 0 &&
          detailRecordFilteredIndex < filteredRecords.length - 1
        }
        onPrev={() => {
          if (detailRecordFilteredIndex > 0) {
            setDetailRecordId(filteredRecords[detailRecordFilteredIndex - 1].id);
          }
        }}
        onNext={() => {
          if (
            detailRecordFilteredIndex >= 0 &&
            detailRecordFilteredIndex < filteredRecords.length - 1
          ) {
            setDetailRecordId(filteredRecords[detailRecordFilteredIndex + 1].id);
          }
        }}
        selectedPeriod={selectedPeriod}
        lockedPeriods={lockedPeriods}
        docStatuses={docStatuses}
        onClose={() => setDetailRecordId(null)}
        onEditFull={handleOpenEditModal}
        onInlineFieldUpdate={handleInlineFieldUpdate}
        onToggleQuickPayment={handleToggleQuickPayment}
        onOpenQr={(rec) => setQrRecord(rec)}
        onOpenPaymentNotice={(rec) => setNoticeRecord(rec)}
        onOpenWordExport={(rec) => setWordExportRecord(rec)}
        onOpenAttachments={(rec) => setAttachmentRecord(rec)}
        onOpenCustomer360={(rec) => {
          setDetailRecordId(null);
          setCustomer360Target({ taxId: rec.taxId, customerName: rec.customerName });
        }}
        onDeleteRecord={handleDeleteRecord}
        showToast={showToast}
      />
      )}

      {commandPaletteOpen && (
      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        isAdminPortalMode={isAdminPortalMode}
        onSelectAdminTab={(tab) => setAdminPortalTab(tab)}
        records={records}
        selectedPeriod={selectedPeriod}
        availablePeriods={availablePeriods}
        lockedPeriods={lockedPeriods}
        themeMode={themeMode}
        displayMode={displayMode}
        isChartsVisible={!isKpiCollapsed && dashboardChartsOpen}
        onSelectPeriod={(ym) => handleSelectPeriod(ym)}
        onInspectRecord={(rec) => setDetailRecordId(rec.id)}
        onOpenNewRecord={() => {
          setEditingRecord(null);
          setPrefillCustomerForModal(null);
          setPrefillInvoiceForModal(null);
          setPrefillDraftForModal(null);
          setPrefillQuoteForModal(null);
          setRecordModalOpen(true);
        }}
        onTriggerQuickInvoiceImport={() => quickInvoiceInputRef.current?.click()}
        onOpenDebtModal={() => setDebtModalOpen(true)}
        onOpenRenewalModal={() => setRenewalModalOpen(true)}
        onOpenPayslipModal={() => setPayslipModalOpen(true)}
        onOpenCustomerDirectory={() => setCustomerDirModalOpen(true)}
        onOpenQuotesMenu={() => setWorkspaceMenu('quotes')}
        quotesCount={quotes.length}
        onOpenTemplatesMenu={() => setWorkspaceMenu('templates')}
        wordTemplatesCount={contractWordTemplatesCount}
        onOpenGeneratedContracts={() => setWorkspaceMenu('generatedContracts')}
        generatedContractsCount={generatedContracts.length}
        onOpenDraftInvoice={() => setWorkspaceMenu('draftInvoice')}
        draftInvoiceTemplatesCount={draftInvoiceTemplatesCount}
        onOpenAiAssistant={() => setWorkspaceMenu('aiAssistant')}
        onOpenContractRegistry={() => setContractRegistryModalOpen(true)}
        onToggleDashboardCharts={() => {
          if (isKpiCollapsed) {
            setIsKpiCollapsed(false);
            safeStorage.setItem(KPI_COLLAPSED_STORAGE_KEY, 'false');
            setDashboardChartsOpen(true);
            safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, 'true');
          } else {
            const next = !dashboardChartsOpen;
            setDashboardChartsOpen(next);
            safeStorage.setItem(DASHBOARD_CHARTS_OPEN_KEY, String(next));
          }
        }}
        onToggleDisplayMode={() => {
          const next = displayMode === 'table' ? 'card' : 'table';
          setDisplayMode(next);
          safeStorage.setItem(DISPLAY_MODE_STORAGE_KEY, next);
        }}
        onToggleThemeMode={() => setThemeMode((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onExportExcel={handleExportToExcel}
        onOpenProfileModal={() => setProfileModalState({ open: true, focus: 'personal' })}
      />
      )}

      {!isAdminUser && chatbotContractsModalOpen && (
        <SubAccountChatbotContractsModal
          isOpen={chatbotContractsModalOpen}
          onClose={() => setChatbotContractsModalOpen(false)}
          username={activeUsername}
          items={allSubAccountChatbotItems}
          loading={chatbotContractsLoading}
          busyItemId={routedContractBusyId}
          inProgressNotes={inProgressRoutedIds}
          onRefresh={() => refreshSubAccountChatbotItems({ showLoading: true })}
          onActionItem={handleActionRoutedPersonalContract}
        />
      )}

      {Boolean(rowContextMenu) && (
      <RowContextMenu
        menu={rowContextMenu}
        onClose={() => setRowContextMenu(null)}
        onTogglePaidToday={(rec, currentlyPaid) => {
          void handleInlineFieldUpdate(rec.id, 'paymentDate', currentlyPaid ? '' : getTodayISODate());
        }}
        onOpenNotice={(rec) => setNoticeRecord(rec)}
        onOpenVietQr={(rec) => handlePaymentCodeClick(rec)}
        onOpenCustomer360={(rec) =>
          setCustomer360Target({ taxId: rec.taxId, customerName: rec.customerName })
        }
        onOpenDetailDrawer={(rec) => setDetailRecordId(rec.id)}
        onOpenWordExport={(rec) => setWordExportRecord(rec)}
        onOpenAttachments={(rec) => setAttachmentRecord(rec)}
        onOpenEditModal={(rec) => handleOpenEditModal(rec)}
        onDeleteRecord={(rec) => handleDeleteRecord(rec)}
      />
      )}
      </Suspense>

      {Boolean(activeUsername && !isRestoringSession) && !isZenTableActive && (
        <FloatingScrollToTop />
      )}
    </div>
  );
}
