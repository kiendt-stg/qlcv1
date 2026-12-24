import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Award,
  BarChart3,
  BellRing,
  Bot,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Contact,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  FileCheck2,
  FileCode2,
  FileDown,
  FileSpreadsheet,
  FolderArchive,
  HardDrive,
  History,
  IdCard,
  Keyboard,
  KeyRound,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  Pencil,
  PieChart,
  PlusCircle,
  Puzzle,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Send,
  Sparkles,
  Table2,
  Target,
  Trash2,
  Trophy,
  Unlock,
  Upload,
  UserCheck,
  UserCog,
  X,
} from 'lucide-react';
import { safeStorage } from '../services/storage';
import { ContractRecord, DisplayMode, KpiTotals, WorkspaceMenu } from '../types';
import {
  computeRecordMetrics,
  formatPeriodLabel,
  formatVND,
  isPeriodLocked,
  parseTargetMoneyInput,
} from '../utils/formatters';
import { VnptLogo } from './VnptLogo';
import type { StatusBucketKey } from './WorkspaceDashboardCharts';

export type AdminPortalTab =
  | 'members'
  | 'teamStats'
  | 'teamAlerts'
  | 'deleted'
  | 'auditLogs'
  | 'telegramBot';
type DrawerTab = 'workspace' | 'tools';

interface LeftSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  activeUsername: string;
  activeDisplayName: string;
  userMetaText: string;
  isAdminUser: boolean;
  isAdminPortalMode: boolean;
  adminActiveTab: AdminPortalTab;
  onSelectAdminTab: (tab: AdminPortalTab) => void;
  selectedPeriod: string;
  availablePeriods: string[];
  lockedPeriods: Record<string, boolean>;
  onSelectPeriod: (ym: string) => void;
  onToggleLockPeriod: (ym: string) => void;
  displayMode: DisplayMode;
  onToggleDisplayMode: () => void;
  contractDateSortOrder: 'asc' | 'desc';
  onToggleSortOrder: () => void;
  records: ContractRecord[];
  filteredRecords: ContractRecord[];
  totals: KpiTotals;
  isKpiCollapsed: boolean;
  onToggleKpiCollapsed: () => void;
  dashboardChartsOpen: boolean;
  renewalNeedActionCount: number;
  activeTrashCount: number;
  autoSaveStatus: 'saved' | 'saving' | 'local-only';
  onToggleDashboardCharts: () => void;
  onQuickFilterStatusBucket: (bucket: StatusBucketKey) => void;
  onQuickFilterRenewal: () => void;
  onQuickFilterIncompleteDocs: () => void;
  onResetQuickFilters: () => void;
  hasActiveQuickFilter: boolean;
  onOpenNewRecord: () => void;
  onTriggerQuickInvoiceImport: () => void;
  onOpenCustomerDirectory: () => void;
  onOpenTokenInventory?: () => void;
  tokenInStockCount?: number;
  onOpenOneBssExtension?: () => void;
  oneBssExtensionConnected?: boolean;
  onOpenDebtModal: () => void;
  onOpenRenewalModal: () => void;
  onOpenPayslipModal: () => void;
  onOpenChatbotContracts?: () => void;
  chatbotPendingCount?: number;
  onOpenServiceCatalog: () => void;
  onOpenDocStatusCatalog: () => void;
  onOpenApproverSettings: () => void;
  onDownloadExcelTemplate: () => void;
  onTriggerExcelImport: () => void;
  onExportExcel: () => void;
  onDownloadBackupJson: () => void;
  onOpenDriveModal: () => void;
  onOpenTrashModal: () => void;
  onForceCloudSync: () => void;
  onOpenProfileModal: () => void;
  onOpenChangePasswordModal: () => void;
  onOpenAuthorModal: () => void;
  onLogout: () => void;
  monthlyTarget?: number;
  onUpdateMonthlyTarget?: (val: number) => void;
  onOpenCommandPalette?: () => void;
  workspaceMenu?: WorkspaceMenu;
  onSelectWorkspaceMenu?: (menu: WorkspaceMenu) => void;
  quotesCount?: number;
  generatedContractsCount?: number;
  wordTemplatesCount?: number;
  draftInvoiceTemplatesCount?: number;
  compactFocusMode?: boolean;
  onToggleCompactFocusMode?: () => void;
  onOpenBackupSnapshots?: () => void;
}

export const LeftSidebarDrawer: React.FC<LeftSidebarDrawerProps> = ({
  open,
  onClose,
  activeUsername,
  activeDisplayName,
  userMetaText,
  isAdminUser,
  isAdminPortalMode,
  adminActiveTab,
  onSelectAdminTab,
  selectedPeriod,
  availablePeriods,
  lockedPeriods,
  onSelectPeriod,
  onToggleLockPeriod,
  displayMode,
  onToggleDisplayMode,
  contractDateSortOrder,
  onToggleSortOrder,
  filteredRecords,
  totals,
  isKpiCollapsed,
  onToggleKpiCollapsed,
  dashboardChartsOpen,
  renewalNeedActionCount,
  activeTrashCount,
  autoSaveStatus,
  onToggleDashboardCharts,
  onQuickFilterStatusBucket,
  onQuickFilterRenewal,
  onQuickFilterIncompleteDocs,
  onResetQuickFilters,
  hasActiveQuickFilter,
  onOpenNewRecord,
  onTriggerQuickInvoiceImport,
  onOpenCustomerDirectory,
  onOpenTokenInventory,
  tokenInStockCount = 0,
  onOpenOneBssExtension,
  oneBssExtensionConnected = false,
  onOpenDebtModal,
  onOpenRenewalModal,
  onOpenPayslipModal,
  onOpenChatbotContracts,
  chatbotPendingCount = 0,
  onOpenServiceCatalog,
  onOpenDocStatusCatalog,
  onOpenApproverSettings,
  onDownloadExcelTemplate,
  onTriggerExcelImport,
  onExportExcel,
  onDownloadBackupJson,
  onOpenDriveModal,
  onOpenTrashModal,
  onForceCloudSync,
  onOpenProfileModal,
  onOpenChangePasswordModal,
  onOpenAuthorModal,
  onLogout,
  monthlyTarget: controlledTarget,
  onUpdateMonthlyTarget,
  onOpenCommandPalette,
  workspaceMenu = 'records',
  onSelectWorkspaceMenu,
  quotesCount = 0,
  generatedContractsCount = 0,
  wordTemplatesCount = 0,
  draftInvoiceTemplatesCount = 0,
  compactFocusMode = true,
  onToggleCompactFocusMode,
  onOpenBackupSnapshots,
}) => {
  const targetStorageKey = `vnpt_rev_target_v1_${activeUsername || 'default'}`;
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('workspace');
  const [aiSubmenuOpen, setAiSubmenuOpen] = useState(workspaceMenu === 'aiAssistant');
  const [localTarget, setLocalTarget] = useState<number>(() => {
    const raw = Number(safeStorage.getItem(`vnpt_rev_target_v1_${activeUsername || 'default'}`));
    return Number.isFinite(raw) && raw > 0 ? raw : 30_000_000;
  });
  const monthlyTarget =
    typeof controlledTarget === 'number' && controlledTarget > 0 ? controlledTarget : localTarget;
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetDraft, setTargetDraft] = useState('');
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    const raw = Number(safeStorage.getItem(targetStorageKey));
    setLocalTarget(Number.isFinite(raw) && raw > 0 ? raw : 30_000_000);
    setEditingTarget(false);
  }, [targetStorageKey]);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, onClose]);

  const quickCounts = useMemo(() => {
    let unbilledCount = 0;
    let billedUnpaidCount = 0;
    let incompleteDocCount = 0;

    filteredRecords.forEach((rec) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      if (!m.hasInvoiceDate) unbilledCount += 1;
      else if (!m.isPaid) billedUnpaidCount += 1;
      const st = (rec.docStatus || 'Đủ hồ sơ').trim();
      if (st !== 'Đủ hồ sơ' && st !== 'Đã bàn giao') incompleteDocCount += 1;
    });

    return { unbilledCount, billedUnpaidCount, incompleteDocCount };
  }, [filteredRecords, selectedPeriod]);

  if (!open) return null;

  const totalAfterTax = totals.paidAmount + totals.unpaidAmount;
  const paidPct =
    totalAfterTax > 0 ? Math.round((totals.paidAmount / totalAfterTax) * 100) : 0;
  const targetPct =
    monthlyTarget > 0 ? Math.min(999, Math.round((totals.totalFeePreTax / monthlyTarget) * 100)) : 0;
  const targetBarPct = Math.min(100, targetPct);
  const isChartsVisible = !isKpiCollapsed && dashboardChartsOpen;
  const selectedPeriodLocked =
    selectedPeriod !== 'ALL' && isPeriodLocked(selectedPeriod, lockedPeriods);

  const saveTargetValue = (val: number) => {
    const clean = Math.max(1_000_000, Math.round(val));
    setLocalTarget(clean);
    safeStorage.setItem(targetStorageKey, String(clean));
    onUpdateMonthlyTarget?.(clean);
    setEditingTarget(false);
  };

  const handleSaveTargetDraft = () => {
    const parsed = parseTargetMoneyInput(targetDraft);
    if (parsed !== null && parsed > 0) saveTargetValue(parsed);
    else setEditingTarget(false);
  };

  const runAction = (fn: () => void) => {
    onClose();
    fn();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu điều hướng VNPT"
    >
      {/* Lightweight Overlay Backdrop */}
      <div
        className="fixed inset-0 bg-slate-900/45"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Clean Lightweight Sidebar Drawer */}
      <aside className="relative z-10 w-[308px] max-w-[88vw] h-full bg-white border-r border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Compact VNPT Header */}
        <div className="px-3 py-2.5 bg-[#005aab] text-white shrink-0 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0">
              <VnptLogo />
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-bold leading-tight truncate">
                {activeDisplayName || activeUsername || 'Quản Lý VNPT'}
              </div>
              <div className="text-[10px] text-sky-100 leading-tight truncate">
                {isAdminPortalMode
                  ? 'Cổng Quản Trị Hệ Thống'
                  : userMetaText || (isAdminUser ? 'Quản trị viên' : 'Chuyên viên kinh doanh')}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="w-7 h-7 rounded-md bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Workspace Tab Switcher */}
        {!isAdminPortalMode && (
          <div className="px-2.5 py-2 bg-slate-50 border-b border-slate-200 shrink-0 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setDrawerTab('workspace')}
              className={`h-7 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                drawerTab === 'workspace'
                  ? 'bg-[#005aab] text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              Điều hành
            </button>
            <button
              type="button"
              onClick={() => setDrawerTab('tools')}
              className={`h-7 rounded-md text-[11px] font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 ${
                drawerTab === 'tools'
                  ? 'bg-[#005aab] text-white shadow-xs'
                  : 'bg-white text-slate-600 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <span>Dữ liệu &amp; Cài đặt</span>
              {activeTrashCount > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-rose-500" aria-hidden="true" />
              )}
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-3 text-slate-800">
          {isAdminPortalMode ? (
            <>
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quản trị hệ thống
                </div>
                {(
                  [
                    { id: 'members' as AdminPortalTab, label: 'Tài khoản thành viên', icon: UserCheck },
                    { id: 'teamStats' as AdminPortalTab, label: 'Xếp hạng & Hiệu suất', icon: Trophy },
                    { id: 'teamAlerts' as AdminPortalTab, label: 'Cảnh báo công nợ', icon: AlertTriangle },
                    { id: 'deleted' as AdminPortalTab, label: 'Khôi phục (12h)', icon: RotateCcw },
                    { id: 'auditLogs' as AdminPortalTab, label: 'Nhật ký thao tác', icon: History },
                    { id: 'telegramBot' as AdminPortalTab, label: 'Bot Telegram', icon: Send },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = adminActiveTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => runAction(() => onSelectAdminTab(item.id))}
                      className={`w-full h-8 px-2.5 rounded-md text-[12px] font-semibold flex items-center gap-2 cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-50 text-[#005aab] border border-blue-200'
                          : 'text-slate-700 hover:bg-slate-100 border border-transparent'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-200 space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tài khoản
                </div>
                <button
                  type="button"
                  onClick={() => runAction(onOpenProfileModal)}
                  className="w-full h-8 px-2.5 rounded-md text-[12px] font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                >
                  <IdCard className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Hồ sơ cá nhân</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenChangePasswordModal)}
                  className="w-full h-8 px-2.5 rounded-md text-[12px] font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Đổi mật khẩu</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenAuthorModal)}
                  className="w-full h-8 px-2.5 rounded-md text-[12px] font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 cursor-pointer"
                >
                  <Award className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>Thông tin tác giả</span>
                </button>
              </div>
            </>
          ) : drawerTab === 'workspace' ? (
            <>
              {/* Workspace Navigation */}
              {onSelectWorkspaceMenu && (
                <div className="space-y-1">
                  <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Khu vực làm việc
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('records'))}
                      className={`h-8 px-2 rounded-md text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer border col-span-2 ${
                        workspaceMenu === 'records'
                          ? 'bg-blue-50 text-[#005aab] border-blue-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">Bảng công việc chính</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('quotes'))}
                      className={`h-8 px-2 rounded-md text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer border ${
                        workspaceMenu === 'quotes'
                          ? 'bg-blue-50 text-[#005aab] border-blue-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <ReceiptText className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">Báo giá</span>
                      </span>
                      {quotesCount > 0 && (
                        <span className="text-[10px] font-bold tabular-nums text-slate-400">
                          {quotesCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('templates'))}
                      className={`h-8 px-2 rounded-md text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer border ${
                        workspaceMenu === 'templates'
                          ? 'bg-blue-50 text-[#005aab] border-blue-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">HĐ mẫu</span>
                      </span>
                      {wordTemplatesCount > 0 && (
                        <span className="text-[10px] font-bold tabular-nums text-slate-400">
                          {wordTemplatesCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('generatedContracts'))}
                      className={`h-8 px-2 rounded-md text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer border ${
                        workspaceMenu === 'generatedContracts'
                          ? 'bg-blue-50 text-[#005aab] border-blue-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <FileCheck2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">HĐ đã tạo</span>
                      </span>
                      {generatedContractsCount > 0 && (
                        <span className="text-[10px] font-bold tabular-nums text-slate-400">
                          {generatedContractsCount}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('draftInvoice'))}
                      className={`h-8 px-2 rounded-md text-[11px] font-semibold flex items-center justify-between gap-1 cursor-pointer border ${
                        workspaceMenu === 'draftInvoice'
                          ? 'bg-blue-50 text-[#005aab] border-blue-200'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">HĐ nháp</span>
                      </span>
                      {draftInvoiceTemplatesCount > 0 && (
                        <span className="text-[10px] font-bold tabular-nums text-slate-400">
                          {draftInvoiceTemplatesCount}
                        </span>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Period & Monthly Target Card */}
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Kỳ lương &amp; Chỉ tiêu
                  </span>
                  <span className="text-[10px] font-bold text-emerald-700 tabular-nums">
                    Đã thu {paidPct}%
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <select
                    aria-label="Chọn kỳ đối soát"
                    value={selectedPeriod}
                    onChange={(e) => onSelectPeriod(e.target.value)}
                    className="flex-1 h-7 px-2 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="ALL">Tất cả các kỳ</option>
                    {availablePeriods.map((ym) => (
                      <option key={ym} value={ym}>
                        {formatPeriodLabel(ym)}
                        {isPeriodLocked(ym, lockedPeriods) ? ' (Đã khóa)' : ''}
                      </option>
                    ))}
                  </select>
                  {selectedPeriod !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => onToggleLockPeriod(selectedPeriod)}
                      title={selectedPeriodLocked ? 'Mở khóa kỳ' : 'Khóa kỳ'}
                      className={`w-7 h-7 rounded-md border flex items-center justify-center shrink-0 cursor-pointer ${
                        selectedPeriodLocked
                          ? 'bg-amber-50 border-amber-300 text-amber-700'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {selectedPeriodLocked ? (
                        <Lock className="w-3.5 h-3.5" />
                      ) : (
                        <Unlock className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <div className="p-1.5 rounded-md bg-white border border-slate-200">
                    <div className="text-[9.5px] text-slate-400">DT dịch vụ</div>
                    <div className="text-[11px] font-bold text-slate-900 tabular-nums truncate">
                      {formatVND(totals.totalFeePreTax)}
                    </div>
                  </div>
                  <div className="p-1.5 rounded-md bg-white border border-slate-200">
                    <div className="text-[9.5px] text-slate-400">Thực nhận</div>
                    <div className="text-[11px] font-bold text-emerald-700 tabular-nums truncate">
                      {formatVND(totals.netSalaryTotal)}
                    </div>
                  </div>
                </div>

                {/* Target Progress */}
                <div className="space-y-1 pt-1 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-1 text-[10.5px]">
                    <span className="flex items-center gap-1 font-semibold text-slate-700 min-w-0 truncate">
                      <Target className="w-3 h-3 text-[#005aab] shrink-0" />
                      <span className="truncate">Chỉ tiêu: {formatVND(monthlyTarget)}</span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      <span className="font-bold text-[#005aab] tabular-nums">{targetPct}%</span>
                      {!editingTarget && (
                        <button
                          type="button"
                          onClick={() => {
                            setTargetDraft(String(monthlyTarget));
                            setEditingTarget(true);
                          }}
                          title="Sửa chỉ tiêu"
                          className="p-0.5 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        targetPct >= 100 ? 'bg-emerald-500' : 'bg-[#005aab]'
                      }`}
                      style={{ width: `${targetBarPct}%` }}
                    />
                  </div>

                  {editingTarget && (
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={targetDraft}
                          onChange={(e) => setTargetDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveTargetDraft();
                            if (e.key === 'Escape') setEditingTarget(false);
                          }}
                          placeholder="VD: 50tr"
                          className="flex-1 h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-semibold"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={handleSaveTargetDraft}
                          className="w-7 h-7 rounded bg-[#005aab] text-white flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingTarget(false)}
                          className="w-7 h-7 rounded bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {[20_000_000, 30_000_000, 50_000_000, 100_000_000].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => saveTargetValue(preset)}
                            className="px-1.5 py-0.5 rounded bg-white border border-slate-200 hover:border-blue-300 text-[10px] font-semibold text-slate-600 cursor-pointer tabular-nums"
                          >
                            {preset / 1_000_000}tr
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Quick Filters */}
              <div className="space-y-1">
                <div className="flex items-center justify-between px-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Lọc nhanh
                  </span>
                  {hasActiveQuickFilter && (
                    <button
                      type="button"
                      onClick={() => runAction(onResetQuickFilters)}
                      className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                    >
                      Bỏ lọc
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => runAction(() => onQuickFilterStatusBucket('UNBILLED'))}
                    className="h-7 px-2 rounded-md bg-white border border-slate-200 hover:bg-rose-50 text-[11px] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>Chưa HĐ</span>
                    <span className="text-[10px] font-bold text-rose-600 tabular-nums">
                      {quickCounts.unbilledCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(() => onQuickFilterStatusBucket('BILLED_UNPAID'))}
                    className="h-7 px-2 rounded-md bg-white border border-slate-200 hover:bg-amber-50 text-[11px] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>Chờ thu</span>
                    <span className="text-[10px] font-bold text-amber-600 tabular-nums">
                      {quickCounts.billedUnpaidCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onQuickFilterRenewal)}
                    className="h-7 px-2 rounded-md bg-white border border-slate-200 hover:bg-blue-50 text-[11px] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>Gia hạn</span>
                    <span className="text-[10px] font-bold text-[#005aab] tabular-nums">
                      {renewalNeedActionCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onQuickFilterIncompleteDocs)}
                    className="h-7 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold flex items-center justify-between cursor-pointer"
                  >
                    <span>Hồ sơ</span>
                    <span className="text-[10px] font-bold text-slate-600 tabular-nums">
                      {quickCounts.incompleteDocCount}
                    </span>
                  </button>
                </div>
              </div>

              {/* Operations & Reports */}
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Nghiệp vụ &amp; Báo cáo
                </div>
                <button
                  type="button"
                  onClick={() => runAction(onOpenNewRecord)}
                  className="w-full h-8 px-2.5 rounded-md bg-[#005aab] hover:bg-[#00488a] text-white text-[12px] font-bold flex items-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4 shrink-0" />
                  <span>Thêm hợp đồng mới</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onTriggerQuickInvoiceImport)}
                  className="w-full h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[12px] font-medium text-slate-700 flex items-center gap-2 cursor-pointer"
                >
                  <FileCode2 className="w-4 h-4 text-[#005aab] shrink-0" />
                  <span>Đọc hóa đơn XML / PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenDebtModal)}
                  className="w-full h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[12px] font-medium text-slate-700 flex items-center gap-2 cursor-pointer"
                >
                  <PieChart className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Sổ công nợ</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenRenewalModal)}
                  className="w-full h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[12px] font-medium text-slate-700 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <BellRing className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Gia hạn thuê bao</span>
                  </span>
                  {renewalNeedActionCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                      {renewalNeedActionCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenPayslipModal)}
                  className="w-full h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[12px] font-medium text-slate-700 flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Phiếu lương tháng</span>
                </button>
              </div>

              {/* Collapsible Secondary AI & Analytics Submenu */}
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => setAiSubmenuOpen((prev) => !prev)}
                  aria-expanded={aiSubmenuOpen}
                  className={`w-full h-8 px-2.5 rounded-md border text-[12px] font-semibold flex items-center justify-between cursor-pointer ${
                    workspaceMenu === 'aiAssistant' || isChartsVisible
                      ? 'bg-blue-50/70 border-blue-200 text-[#005aab]'
                      : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#005aab] shrink-0" />
                    <span className="truncate">Công cụ AI &amp; Mở rộng</span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {chatbotPendingCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#005aab] text-white text-[10px] font-bold tabular-nums">
                        {chatbotPendingCount}
                      </span>
                    )}
                    {aiSubmenuOpen ? (
                      <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
                    )}
                  </span>
                </button>

                {aiSubmenuOpen && (
                  <div className="pl-2.5 ml-2 border-l border-slate-200 space-y-1 pt-0.5">
                    {onSelectWorkspaceMenu && (
                      <button
                        type="button"
                        onClick={() =>
                          runAction(() =>
                            onSelectWorkspaceMenu(
                              workspaceMenu === 'aiAssistant' ? 'records' : 'aiAssistant'
                            )
                          )
                        }
                        className={`w-full h-8 px-2.5 rounded-md border text-[11.5px] font-medium flex items-center justify-between cursor-pointer ${
                          workspaceMenu === 'aiAssistant'
                            ? 'bg-blue-50 border-blue-200 text-[#005aab] font-semibold'
                            : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                        }`}
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Sparkles className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                          <span className="truncate">Trợ lý AI (Zalo, Báo giá...)</span>
                        </span>
                      </button>
                    )}
                    {onOpenChatbotContracts && (
                      <button
                        type="button"
                        onClick={() => runAction(onOpenChatbotContracts)}
                        className="w-full h-8 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-slate-200 text-[11.5px] font-medium text-slate-700 flex items-center justify-between cursor-pointer"
                      >
                        <span className="flex items-center gap-2 truncate">
                          <Bot className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                          <span className="truncate">Hợp đồng từ ChatBot</span>
                        </span>
                        {chatbotPendingCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-[#005aab] text-white text-[10px] font-bold tabular-nums">
                            {chatbotPendingCount}
                          </span>
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => runAction(onToggleDashboardCharts)}
                      className={`w-full h-8 px-2.5 rounded-md border text-[11.5px] font-medium flex items-center justify-between cursor-pointer ${
                        isChartsVisible
                          ? 'bg-blue-50 border-blue-200 text-[#005aab] font-semibold'
                          : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <BarChart3 className="w-3.5 h-3.5 shrink-0" />
                        <span>Biểu đồ KPI</span>
                      </span>
                      <span className="text-[10px]">{isChartsVisible ? 'Bật' : 'Tắt'}</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Display Controls */}
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Hiển thị &amp; Tốc độ
                </div>
                {onToggleCompactFocusMode && (
                  <button
                    type="button"
                    onClick={onToggleCompactFocusMode}
                    className={`w-full h-8 px-2.5 rounded-md border text-[11.5px] font-semibold flex items-center justify-between cursor-pointer ${
                      compactFocusMode
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <span>Chế độ Giao diện Gọn</span>
                    <span className="text-[10.5px]">{compactFocusMode ? 'Đang bật' : 'Đầy đủ'}</span>
                  </button>
                )}
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={onToggleDisplayMode}
                    className="h-7 px-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {displayMode === 'table' ? (
                      <Table2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{displayMode === 'table' ? 'Bảng' : 'Thẻ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleSortOrder}
                    className="h-7 px-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
                    <span>{contractDateSortOrder === 'asc' ? 'Cũ→Mới' : 'Mới→Cũ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleKpiCollapsed}
                    className="h-7 px-1.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[10.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    {isKpiCollapsed ? (
                      <EyeOff className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Eye className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{isKpiCollapsed ? 'Ẩn KPI' : 'Hiện KPI'}</span>
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* Tools & Settings Tab */
            <>
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Dữ liệu &amp; Đồng bộ
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenCustomerDirectory)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Contact className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">Danh bạ KH</span>
                  </button>
                  {onOpenTokenInventory && (
                    <button
                      type="button"
                      onClick={() => runAction(onOpenTokenInventory)}
                      className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-emerald-50 text-[11px] font-medium flex items-center justify-between gap-1 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <KeyRound className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        <span className="truncate">Kho Token</span>
                      </span>
                      {tokenInStockCount > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold tabular-nums shrink-0">
                          {tokenInStockCount}
                        </span>
                      )}
                    </button>
                  )}
                  {onOpenOneBssExtension && (
                    <button
                      type="button"
                      onClick={() => runAction(onOpenOneBssExtension)}
                      className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-indigo-50 text-[11px] font-medium flex items-center justify-between gap-1 cursor-pointer"
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Puzzle className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="truncate">Ext OneBSS</span>
                      </span>
                      {oneBssExtensionConnected && (
                        <span
                          className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"
                          title="Extension đã kết nối"
                        />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => runAction(onOpenDriveModal)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Google Drive</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onTriggerExcelImport)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="truncate">Nhập Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onExportExcel)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Xuất Excel</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onDownloadExcelTemplate)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">File mẫu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenBackupSnapshots || onDownloadBackupJson)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">Sao lưu &amp; Mốc</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => runAction(onOpenTrashModal)}
                  className="w-full h-8 px-2.5 rounded-md bg-white border border-slate-200 hover:bg-rose-50 text-[12px] font-medium flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    <span>Thùng rác hợp đồng</span>
                  </span>
                  {activeTrashCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                      {activeTrashCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => runAction(onForceCloudSync)}
                  className="w-full h-8 px-2.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[12px] font-medium flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-[#005aab] shrink-0 ${
                        autoSaveStatus === 'saving' ? 'animate-spin' : ''
                      }`}
                    />
                    <span>Đồng bộ đám mây</span>
                  </span>
                  <span className="text-[10px] text-slate-400">
                    {autoSaveStatus === 'saving'
                      ? 'Đang lưu...'
                      : autoSaveStatus === 'saved'
                        ? 'Đã đồng bộ'
                        : 'Cục bộ'}
                  </span>
                </button>
              </div>

              {/* Catalogs */}
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Danh mục tùy chỉnh
                </div>
                <button
                  type="button"
                  onClick={() => runAction(onOpenServiceCatalog)}
                  className="w-full h-8 px-2.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[12px] font-medium flex items-center gap-2 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Danh mục dịch vụ</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenDocStatusCatalog)}
                  className="w-full h-8 px-2.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[12px] font-medium flex items-center gap-2 cursor-pointer"
                >
                  <FolderArchive className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Trạng thái hồ sơ</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenApproverSettings)}
                  className="w-full h-8 px-2.5 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[12px] font-medium flex items-center gap-2 cursor-pointer"
                >
                  <UserCog className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Người duyệt phiếu lương</span>
                </button>
              </div>

              {/* Account & Shortcuts */}
              <div className="space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tài khoản &amp; Phím tắt
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenProfileModal)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <IdCard className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Hồ sơ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenChangePasswordModal)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Mật khẩu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenAuthorModal)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center gap-1.5 cursor-pointer"
                  >
                    <Award className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span>Tác giả</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShortcutsOpen((prev) => !prev)}
                    className="h-8 px-2 rounded-md bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-medium flex items-center justify-between cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5">
                      <Keyboard className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span>Phím tắt</span>
                    </span>
                    {shortcutsOpen ? (
                      <ChevronUp className="w-3 h-3 text-slate-400 shrink-0" />
                    ) : (
                      <ChevronDown className="w-3 h-3 text-slate-400 shrink-0" />
                    )}
                  </button>
                </div>

                {shortcutsOpen && (
                  <div className="p-2 rounded-md bg-slate-50 border border-slate-200 space-y-1 text-[10px] text-slate-600">
                    {onOpenCommandPalette && (
                      <div className="flex items-center justify-between">
                        <span>Tìm nhanh &amp; Lệnh</span>
                        <button
                          type="button"
                          onClick={() => runAction(onOpenCommandPalette)}
                          className="cursor-pointer"
                        >
                          <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono text-[#005aab]">
                            Ctrl + K
                          </kbd>
                        </button>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span>Cuộn ngang bảng</span>
                      <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono">
                        Shift + Cuộn
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Sửa nhanh HĐ</span>
                      <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono">
                        2× STT
                      </kbd>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Đảo thứ tự ngày</span>
                      <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-200 font-mono">
                        2× Ngày HĐ
                      </kbd>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Compact Footer Logout */}
        <div className="p-2 border-t border-slate-200 bg-slate-50 shrink-0">
          <button
            type="button"
            onClick={() => runAction(onLogout)}
            className="w-full h-7 px-3 rounded-md bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 hover:border-rose-200 text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer interactive-tile"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Đổi user / Đăng xuất</span>
          </button>
        </div>
      </aside>
    </div>
  );
};
