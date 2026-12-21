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
import { StatusBucketKey } from './WorkspaceDashboardCharts';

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
}) => {
  const targetStorageKey = `vnpt_rev_target_v1_${activeUsername || 'default'}`;
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('workspace');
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

  const runAction = (fn: () => void) => {
    onClose();
    fn();
  };

  const handleSaveTarget = (overrideVal?: number) => {
    const parsed = overrideVal ?? parseTargetMoneyInput(targetDraft);
    if (parsed && Number.isFinite(parsed) && parsed > 0) {
      setLocalTarget(parsed);
      safeStorage.setItem(targetStorageKey, String(parsed));
      if (onUpdateMonthlyTarget) onUpdateMonthlyTarget(parsed);
    }
    setEditingTarget(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Menu điều hướng và bảng phân tích"
    >
      <div
        className="animate-modal-backdrop fixed inset-0 bg-slate-950/45 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside className="animate-drawer-left relative z-10 w-[280px] sm:w-[298px] max-w-[86vw] h-full bg-[#f7f8fa] border-r border-slate-200/80 shadow-2xl flex flex-col overflow-hidden rounded-r-2xl">
        {/* Ultra-Compact Header */}
        <div className="px-3 py-2.5 bg-white/80 backdrop-blur-xs border-b border-slate-200/80 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-white border border-slate-200/80 shadow-2xs p-0.5 flex items-center justify-center shrink-0">
              <VnptLogo />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 truncate leading-tight">
                {activeDisplayName || activeUsername || 'Tài khoản VNPT'}
              </div>
              <div className="text-[10px] text-slate-500 truncate leading-tight">
                <span className="font-mono text-[#005aab] font-semibold">@{activeUsername}</span>
                {' · '}
                <span>{isAdminUser ? 'Quản trị viên' : userMetaText || 'Chuyên viên'}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="w-7 h-7 rounded-lg bg-white hover:bg-slate-100 border border-slate-200/80 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2-Tab Switcher (for workspace mode) */}
        {!isAdminPortalMode && (
          <div className="px-3 py-2 border-b border-slate-200/70 shrink-0">
            <div className="grid grid-cols-2 p-0.5 rounded-xl studio-recessed gap-0.5">
              <button
                type="button"
                onClick={() => setDrawerTab('workspace')}
                className={`py-1.5 text-[11px] font-semibold rounded-lg transition cursor-pointer ${
                  drawerTab === 'workspace'
                    ? 'studio-pill-active text-[#005aab]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Điều hành
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('tools')}
                className={`py-1.5 text-[11px] font-semibold rounded-lg transition cursor-pointer ${
                  drawerTab === 'tools'
                    ? 'studio-pill-active text-[#005aab]'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Dữ liệu &amp; Cài đặt
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div key={drawerTab} className="animate-tab-panel flex-1 overflow-y-auto px-2.5 py-2 space-y-2.5">
          {isAdminPortalMode ? (
            <>
              <div className="space-y-1 boat-menu-stagger">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Quản trị hệ thống
                </div>
                {(
                  [
                    { id: 'members' as AdminPortalTab, label: 'Tài khoản thành viên', icon: UserCheck },
                    { id: 'teamStats' as AdminPortalTab, label: 'Xếp hạng & Hiệu suất', icon: Trophy },
                    { id: 'teamAlerts' as AdminPortalTab, label: 'Cảnh báo Công nợ & Gia hạn', icon: AlertTriangle },
                    { id: 'deleted' as AdminPortalTab, label: 'Khôi phục tài khoản (12h)', icon: RotateCcw },
                    { id: 'auditLogs' as AdminPortalTab, label: 'Nhật ký thao tác', icon: History },
                    { id: 'telegramBot' as AdminPortalTab, label: 'Bot Telegram (Admin)', icon: Send },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = adminActiveTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => runAction(() => onSelectAdminTab(item.id))}
                      className={`boat-menu-item w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
                        active
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#005aab]' : 'text-slate-500'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-slate-100 space-y-1">
                <div className="px-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tài khoản
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenProfileModal)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
                  >
                    <IdCard className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Hồ sơ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenChangePasswordModal)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span className="truncate">Mật khẩu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenAuthorModal)}
                    className="col-span-2 flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
                  >
                    <Award className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">Tác giả &amp; Bản quyền</span>
                  </button>
                </div>
              </div>
            </>
          ) : drawerTab === 'workspace' ? (
            <>
              {/* 0. CORE NAVIGATION (Clean 1-col main + compact 2-col document grid) */}
              {onSelectWorkspaceMenu && (
                <div className="space-y-1">
                  <div className="px-1 text-[10.5px] font-semibold text-slate-400">
                    Điều hướng
                  </div>
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('records'))}
                      className={`boat-menu-item w-full h-8 flex items-center justify-between gap-2 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        workspaceMenu === 'records'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Table2 className={`w-4 h-4 shrink-0 ${workspaceMenu === 'records' ? 'text-[#005aab]' : 'text-slate-500'}`} />
                        <span className="truncate">Bảng công việc</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => runAction(() => onSelectWorkspaceMenu('aiAssistant'))}
                      className={`boat-menu-item w-full h-8 flex items-center justify-between gap-2 px-2.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        workspaceMenu === 'aiAssistant'
                          ? 'bg-blue-50 text-[#005aab]'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Sparkles className={`w-4 h-4 shrink-0 ${workspaceMenu === 'aiAssistant' ? 'text-[#005aab]' : 'text-slate-500'}`} />
                        <span className="truncate">Trợ lý AI</span>
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1 pt-1">
                    {(
                      [
                        { id: 'quotes' as WorkspaceMenu, label: 'Báo giá', count: quotesCount, icon: ReceiptText },
                        { id: 'templates' as WorkspaceMenu, label: 'HĐ mẫu', count: wordTemplatesCount, icon: FileCheck2 },
                        { id: 'generatedContracts' as WorkspaceMenu, label: 'HĐ đã tạo', count: generatedContractsCount, icon: FolderArchive },
                        { id: 'draftInvoice' as WorkspaceMenu, label: 'HĐ nháp', count: draftInvoiceTemplatesCount, icon: FileSpreadsheet },
                      ] as const
                    ).map((item) => {
                      const Icon = item.icon;
                      const active = workspaceMenu === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => runAction(() => onSelectWorkspaceMenu(item.id))}
                          className={`h-8 px-2 rounded-lg border text-left flex items-center justify-between gap-1 text-[11.5px] font-medium transition-colors cursor-pointer ${
                            active
                              ? 'bg-blue-50 border-blue-200 text-[#005aab] font-semibold'
                              : 'bg-white border-slate-200/80 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#005aab]' : 'text-slate-500'}`} />
                            <span className="truncate">{item.label}</span>
                          </span>
                          <span className="text-[10.5px] text-slate-400 font-semibold tabular-nums shrink-0">
                            {item.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* 1. FLAT PERIOD + SNAPSHOT + TARGET (Single Recessed Block, No Nested Cards) */}
              <div className="rounded-lg bg-slate-50 border border-slate-200 divide-y divide-slate-200/80 tabular-nums">
                <div className="p-2 flex items-center gap-1">
                  <select
                    value={selectedPeriod}
                    onChange={(e) => onSelectPeriod(e.target.value)}
                    aria-label="Chọn kỳ lương"
                    className="flex-1 min-w-0 h-7 px-2 rounded-md bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 cursor-pointer"
                  >
                    <option value="ALL">Kỳ: Tất cả các kỳ</option>
                    {availablePeriods.map((ym) => (
                      <option key={ym} value={ym}>
                        Tháng {formatPeriodLabel(ym)}
                        {isPeriodLocked(ym, lockedPeriods) ? ' · Đã chốt' : ''}
                      </option>
                    ))}
                  </select>

                  {selectedPeriod !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => onToggleLockPeriod(selectedPeriod)}
                      title={
                        selectedPeriodLocked
                          ? 'Mở khóa kỳ này để chỉnh sửa'
                          : 'Chốt sổ khóa kỳ này'
                      }
                      className={`h-7 px-2 rounded-md border text-[10.5px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                        selectedPeriodLocked
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-white border-slate-200 text-slate-600 hover:text-amber-700'
                      }`}
                    >
                      {selectedPeriodLocked ? (
                        <>
                          <Lock className="w-3 h-3" />
                          <span>Đã chốt</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-3 h-3" />
                          <span>Chốt</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 divide-x divide-slate-200/80">
                  <div className="px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-500">DT DV · Thu {paidPct}%</div>
                    <div className="text-xs font-bold text-[#005aab] truncate">
                      {formatVND(totals.totalFeePreTax)}
                    </div>
                  </div>
                  <div className="px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-500">Thực nhận ({totals.count})</div>
                    <div className="text-xs font-bold text-emerald-700 truncate">
                      {formatVND(totals.netSalaryTotal)}
                    </div>
                  </div>
                </div>

                <div className="px-2.5 py-1.5 space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[10.5px]">
                    <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                      <Target className="w-3 h-3 text-[#005aab]" />
                      <span>Chỉ tiêu ({targetPct}%)</span>
                    </span>
                    {!editingTarget ? (
                      <button
                        type="button"
                        onClick={() => {
                          setTargetDraft(String(monthlyTarget));
                          setEditingTarget(true);
                        }}
                        className="inline-flex items-center gap-1 font-semibold text-[#005aab] hover:underline cursor-pointer"
                      >
                        <span>{formatVND(monthlyTarget)}</span>
                        <Pencil className="w-2.5 h-2.5" />
                      </button>
                    ) : (
                      <div className="flex items-center gap-1">
                        <input
                          type="text"
                          value={targetDraft}
                          onChange={(e) => setTargetDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleSaveTarget();
                            if (e.key === 'Escape') setEditingTarget(false);
                          }}
                          placeholder="VD: 50tr"
                          className="w-20 h-5 px-1 rounded border border-slate-300 text-[10px] font-semibold"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveTarget()}
                          className="h-5 w-5 rounded bg-[#005aab] text-white inline-flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                  {editingTarget && (
                    <div className="flex items-center gap-1 flex-wrap pt-0.5">
                      {[20_000_000, 30_000_000, 50_000_000, 80_000_000, 100_000_000].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => handleSaveTarget(preset)}
                          className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-pointer ${
                            monthlyTarget === preset
                              ? 'bg-[#005aab] text-white border-[#005aab]'
                              : 'bg-white hover:bg-blue-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {preset / 1_000_000}tr
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="w-full h-1 rounded-full bg-slate-200 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        targetPct >= 100 ? 'bg-emerald-600' : 'bg-[#005aab]'
                      }`}
                      style={{ width: `${targetBarPct}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* 2. COMPACT INLINE QUICK FILTERS */}
              <div className="space-y-1">
                <div className="flex items-center justify-between px-1 text-[10.5px] font-semibold text-slate-400">
                  <span>Lọc nhanh</span>
                  {hasActiveQuickFilter && (
                    <button
                      type="button"
                      onClick={() => runAction(onResetQuickFilters)}
                      className="text-[#005aab] hover:underline cursor-pointer"
                    >
                      Bỏ lọc
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-1 text-center tabular-nums">
                  <button
                    type="button"
                    onClick={() => runAction(() => onQuickFilterStatusBucket('UNBILLED'))}
                    className="py-1 px-1 rounded-md bg-white hover:bg-rose-50 border border-slate-200/80 cursor-pointer"
                  >
                    <div className="text-[9.5px] text-slate-500 truncate">Chưa HĐ</div>
                    <div className="text-xs font-bold text-rose-700">{quickCounts.unbilledCount}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(() => onQuickFilterStatusBucket('BILLED_UNPAID'))}
                    className="py-1 px-1 rounded-md bg-white hover:bg-amber-50 border border-slate-200/80 cursor-pointer"
                  >
                    <div className="text-[9.5px] text-slate-500 truncate">Chờ thu</div>
                    <div className="text-xs font-bold text-amber-700">{quickCounts.billedUnpaidCount}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onQuickFilterRenewal)}
                    className="py-1 px-1 rounded-md bg-white hover:bg-amber-50 border border-slate-200/80 cursor-pointer"
                  >
                    <div className="text-[9.5px] text-slate-500 truncate">Gia hạn</div>
                    <div
                      className={`text-xs font-bold ${
                        renewalNeedActionCount > 0 ? 'text-rose-700' : 'text-slate-700'
                      }`}
                    >
                      {renewalNeedActionCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onQuickFilterIncompleteDocs)}
                    className="py-1 px-1 rounded-md bg-white hover:bg-blue-50 border border-slate-200/80 cursor-pointer"
                  >
                    <div className="text-[9.5px] text-slate-500 truncate">Hồ sơ</div>
                    <div className="text-xs font-bold text-[#005aab]">{quickCounts.incompleteDocCount}</div>
                  </button>
                </div>
              </div>

              {/* 3. READABLE 2-COL WORKFLOW & REPORT ACTIONS */}
              <div className="space-y-1">
                <div className="px-1 text-[10.5px] font-semibold text-slate-400">
                  Nghiệp vụ &amp; Báo cáo
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11.5px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenNewRecord)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg btn-primary-vnpt font-semibold cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Thêm hợp đồng</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onTriggerQuickInvoiceImport)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">Đọc XML/PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onToggleDashboardCharts)}
                    className={`h-8 flex items-center gap-1.5 px-2.5 rounded-lg border cursor-pointer ${
                      isChartsVisible
                        ? 'bg-blue-50 border-blue-200 text-[#005aab] font-semibold'
                        : 'bg-white hover:bg-slate-50 border-slate-200/80 text-slate-700'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">{isChartsVisible ? 'Ẩn biểu đồ' : 'Biểu đồ KPI'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenDebtModal)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <PieChart className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="truncate">Sổ công nợ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenRenewalModal)}
                    className="h-8 flex items-center justify-between gap-1 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <BellRing
                        className={`w-3.5 h-3.5 shrink-0 ${
                          renewalNeedActionCount > 0 ? 'text-rose-600' : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate">Gia hạn</span>
                    </span>
                    {renewalNeedActionCount > 0 && (
                      <span className="text-[10.5px] font-bold text-rose-600 tabular-nums shrink-0">
                        {renewalNeedActionCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenPayslipModal)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <ReceiptText className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Phiếu lương</span>
                  </button>
                </div>

                {!isAdminUser && onOpenChatbotContracts && (
                  <button
                    type="button"
                    onClick={() => runAction(onOpenChatbotContracts)}
                    className="w-full h-8 px-2.5 rounded-lg bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200 text-xs font-semibold text-[#005aab] flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Bot className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                      <span className="truncate">Hợp đồng từ ChatBot</span>
                    </span>
                    {chatbotPendingCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded bg-[#005aab] text-white text-[10px] font-bold tabular-nums shrink-0">
                        {chatbotPendingCount}
                      </span>
                    )}
                  </button>
                )}
              </div>

              {/* 4. DISPLAY & SORT CONTROLS */}
              <div className="space-y-1 pt-1.5 border-t border-slate-100">
                <div className="px-1 text-[10.5px] font-semibold text-slate-400">
                  Hiển thị bảng
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10.5px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={onToggleDisplayMode}
                    className="h-7 flex items-center justify-center gap-1 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer truncate"
                  >
                    {displayMode === 'table' ? (
                      <>
                        <Table2 className="w-3 h-3 text-[#005aab] shrink-0" />
                        <span>Bảng</span>
                      </>
                    ) : (
                      <>
                        <LayoutGrid className="w-3 h-3 text-[#005aab] shrink-0" />
                        <span>Thẻ</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onToggleSortOrder}
                    className="h-7 flex items-center justify-center gap-1 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer truncate"
                  >
                    <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>{contractDateSortOrder === 'asc' ? 'Cũ→Mới' : 'Mới→Cũ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleKpiCollapsed}
                    className="h-7 flex items-center justify-center gap-1 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer truncate"
                  >
                    {isKpiCollapsed ? (
                      <>
                        <Eye className="w-3 h-3 text-emerald-600 shrink-0" />
                        <span>Hiện KPI</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3 h-3 text-slate-500 shrink-0" />
                        <span>Ẩn KPI</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </>
          ) : (
            /* TAB 2: TOOLS, DATA, CATALOGS & ACCOUNT (Clean 2-Column Rows) */
            <>
              <div className="space-y-1">
                <div className="px-1 text-[10.5px] font-semibold text-slate-400">
                  Dữ liệu &amp; Sao lưu
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11.5px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenCustomerDirectory)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <Contact className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">Danh bạ KH</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenDriveModal)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate">Google Drive</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onTriggerExcelImport)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">Nhập Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onExportExcel)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">Xuất Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onDownloadExcelTemplate)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <FileDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">File mẫu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onDownloadBackupJson)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">Sao lưu JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenTrashModal)}
                    className="h-8 flex items-center justify-between gap-1 px-2.5 rounded-lg bg-white hover:bg-rose-50 border border-slate-200/80 cursor-pointer"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span className="truncate">Thùng rác</span>
                    </span>
                    {activeTrashCount > 0 && (
                      <span className="text-[10.5px] font-bold text-rose-600 tabular-nums shrink-0">
                        {activeTrashCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onForceCloudSync)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 text-[#005aab]" />
                    <span className="truncate">Đồng bộ mây</span>
                  </button>
                </div>
              </div>

              {/* Catalog & Approver Settings */}
              <div className="space-y-0.5 pt-2 border-t border-slate-100">
                <div className="px-1 pb-0.5 text-[10.5px] font-semibold text-slate-400">
                  Danh mục &amp; Ký duyệt
                </div>
                <button
                  type="button"
                  onClick={() => runAction(onOpenServiceCatalog)}
                  className="boat-menu-item w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">Quản lý loại dịch vụ VNPT</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenDocStatusCatalog)}
                  className="boat-menu-item w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ClipboardList className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">Trạng thái hồ sơ &amp; hợp đồng</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenApproverSettings)}
                  className="boat-menu-item w-full h-8 flex items-center gap-2 px-2.5 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <UserCog className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">Người duyệt Phiếu lương</span>
                </button>
              </div>

              {/* Account & Shortcuts */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="px-1 text-[10.5px] font-semibold text-slate-400">
                  Tài khoản &amp; Mẹo nhanh
                </div>
                <div className="grid grid-cols-2 gap-1 text-[11.5px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenProfileModal)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer truncate"
                  >
                    <IdCard className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">Hồ sơ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenChangePasswordModal)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer truncate"
                  >
                    <KeyRound className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">Mật khẩu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onOpenAuthorModal)}
                    className="h-8 flex items-center gap-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer truncate"
                  >
                    <Award className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <span className="truncate">Tác giả</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShortcutsOpen((v) => !v)}
                    className="h-8 flex items-center justify-between gap-1 px-2.5 rounded-lg bg-white hover:bg-slate-50 border border-slate-200/80 cursor-pointer truncate"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Keyboard className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <span className="truncate">Phím tắt</span>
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
