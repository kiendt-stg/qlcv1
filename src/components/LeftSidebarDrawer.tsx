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

      <aside className="animate-drawer-left relative z-10 w-[276px] sm:w-[294px] max-w-[86vw] h-full bg-white border-r border-slate-200 shadow-2xl flex flex-col overflow-hidden">
        {/* Ultra-Compact Header */}
        <div className="px-2.5 py-2 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-md bg-white border border-slate-200 p-0.5 flex items-center justify-center shrink-0">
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
            className="w-6 h-6 rounded-md bg-white hover:bg-slate-100 border border-slate-200 text-slate-500 hover:text-slate-800 inline-flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* 2-Tab Switcher (for workspace mode) */}
        {!isAdminPortalMode && (
          <div className="px-2.5 py-1.5 bg-slate-50/60 border-b border-slate-200 shrink-0">
            <div className="grid grid-cols-2 p-0.5 rounded-md bg-slate-200/75 gap-0.5">
              <button
                type="button"
                onClick={() => setDrawerTab('workspace')}
                className={`py-1 text-[11px] font-semibold rounded transition cursor-pointer interactive-tile ${
                  drawerTab === 'workspace'
                    ? 'bg-white text-[#005aab] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Điều hành
              </button>
              <button
                type="button"
                onClick={() => setDrawerTab('tools')}
                className={`py-1 text-[11px] font-semibold rounded transition cursor-pointer interactive-tile ${
                  drawerTab === 'tools'
                    ? 'bg-white text-[#005aab] shadow-xs'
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
              {/* 0. DASHBOARD MENU SWITCHER */}
              {onSelectWorkspaceMenu && (
                <div className="space-y-0.5 boat-stagger">
                  <div className="px-1 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Điều hướng chính
                  </div>
                  <button
                    type="button"
                    onClick={() => runAction(() => onSelectWorkspaceMenu('records'))}
                    className={`boat-menu-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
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
                    className={`boat-menu-item w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold cursor-pointer ${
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

                  <div className="my-1 border-t border-slate-100" />
                  <div className="px-1 pt-0.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Hợp đồng &amp; Báo giá
                  </div>

                  <button
                    type="button"
                    onClick={() => runAction(() => onSelectWorkspaceMenu('quotes'))}
                    className={`boat-menu-item w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      workspaceMenu === 'quotes'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <ReceiptText className={`w-4 h-4 shrink-0 ${workspaceMenu === 'quotes' ? 'text-[#005aab]' : 'text-slate-500'}`} />
                      <span className="truncate">Báo giá</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {quotesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(() => onSelectWorkspaceMenu('templates'))}
                    className={`boat-menu-item w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      workspaceMenu === 'templates'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileCheck2 className={`w-4 h-4 shrink-0 ${workspaceMenu === 'templates' ? 'text-[#005aab]' : 'text-slate-500'}`} />
                      <span className="truncate">Hợp đồng mẫu</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {wordTemplatesCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(() => onSelectWorkspaceMenu('generatedContracts'))}
                    className={`boat-menu-item w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      workspaceMenu === 'generatedContracts'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FolderArchive className={`w-4 h-4 shrink-0 ${workspaceMenu === 'generatedContracts' ? 'text-[#005aab]' : 'text-slate-500'}`} />
                      <span className="truncate">Hợp đồng đã tạo</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {generatedContractsCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(() => onSelectWorkspaceMenu('draftInvoice'))}
                    className={`boat-menu-item w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                      workspaceMenu === 'draftInvoice'
                        ? 'bg-blue-50 text-[#005aab]'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <FileSpreadsheet className={`w-4 h-4 shrink-0 ${workspaceMenu === 'draftInvoice' ? 'text-[#005aab]' : 'text-slate-500'}`} />
                      <span className="truncate">Xuất hóa đơn nháp</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-500 tabular-nums">
                      {draftInvoiceTemplatesCount}
                    </span>
                  </button>
                </div>
              )}

              {/* 1. COMPACT PERIOD + SNAPSHOT + TARGET */}
              <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5 tabular-nums">
                <div className="flex items-center gap-1">
                  <select
                    value={selectedPeriod}
                    onChange={(e) => onSelectPeriod(e.target.value)}
                    aria-label="Chọn kỳ lương"
                    className="flex-1 min-w-0 h-6 px-1.5 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-800 cursor-pointer"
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
                      className={`h-6 px-1.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer interactive-tile ${
                        selectedPeriodLocked
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : 'bg-white border-slate-200 text-slate-600 hover:text-amber-700'
                      }`}
                    >
                      {selectedPeriodLocked ? (
                        <>
                          <Lock className="w-2.5 h-2.5" />
                          <span>Đã chốt</span>
                        </>
                      ) : (
                        <>
                          <Unlock className="w-2.5 h-2.5" />
                          <span>Chốt</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-1">
                  <div className="px-2 py-1 rounded bg-white border border-slate-200">
                    <div className="text-[9.5px] text-slate-500">DT DV · Thu {paidPct}%</div>
                    <div className="text-[11px] font-bold text-[#005aab] truncate">
                      {formatVND(totals.totalFeePreTax)}
                    </div>
                  </div>
                  <div className="px-2 py-1 rounded bg-white border border-slate-200">
                    <div className="text-[9.5px] text-slate-500">Thực nhận ({totals.count} HĐ)</div>
                    <div className="text-[11px] font-bold text-emerald-700 truncate">
                      {formatVND(totals.netSalaryTotal)}
                    </div>
                  </div>
                </div>

                <div className="px-2 py-1 rounded bg-white border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[10px]">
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
                              : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border-slate-200'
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

              {/* 2. 4 QUICK FILTER TILES */}
              <div className="space-y-1">
                <div className="flex items-center justify-between px-0.5 text-[10px] font-semibold text-slate-500">
                  <span>Lọc nhanh cảnh báo</span>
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
                    className="py-1 px-1 rounded bg-slate-50 hover:bg-rose-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <div className="text-[9px] text-slate-500 truncate">Chưa HĐ</div>
                    <div className="text-[11px] font-bold text-rose-700">
                      {quickCounts.unbilledCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(() => onQuickFilterStatusBucket('BILLED_UNPAID'))}
                    className="py-1 px-1 rounded bg-slate-50 hover:bg-amber-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <div className="text-[9px] text-slate-500 truncate">Chờ thu</div>
                    <div className="text-[11px] font-bold text-amber-700">
                      {quickCounts.billedUnpaidCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onQuickFilterRenewal)}
                    className="py-1 px-1 rounded bg-slate-50 hover:bg-amber-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <div className="text-[9px] text-slate-500 truncate">Gia hạn</div>
                    <div
                      className={`text-[11px] font-bold ${
                        renewalNeedActionCount > 0 ? 'text-rose-700' : 'text-slate-700'
                      }`}
                    >
                      {renewalNeedActionCount}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => runAction(onQuickFilterIncompleteDocs)}
                    className="py-1 px-1 rounded bg-slate-50 hover:bg-blue-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <div className="text-[9px] text-slate-500 truncate">Hồ sơ</div>
                    <div className="text-[11px] font-bold text-[#005aab]">
                      {quickCounts.incompleteDocCount}
                    </div>
                  </button>
                </div>
              </div>

              {/* 3. 3-COL COMPACT WORKFLOW & REPORT GRID */}
              <div className="space-y-1">
                <div className="px-0.5 text-[10px] font-semibold text-slate-500">
                  Tác vụ &amp; Báo cáo
                </div>
                <div className="grid grid-cols-3 gap-1 text-center text-[10px] font-semibold text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenNewRecord)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md btn-primary-vnpt cursor-pointer interactive-tile"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span className="truncate max-w-full">Thêm HĐ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onTriggerQuickInvoiceImport)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[#005aab]" />
                    <span className="truncate max-w-full">XML/PDF</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onToggleDashboardCharts)}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md border cursor-pointer interactive-tile ${
                      isChartsVisible
                        ? 'bg-blue-50 border-blue-200 text-[#005aab]'
                        : 'bg-slate-50 hover:bg-blue-50 border-slate-200 text-slate-700'
                    }`}
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-[#005aab]" />
                    <span className="truncate max-w-full">
                      {isChartsVisible ? 'Ẩn BĐ' : 'Biểu đồ'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenDebtModal)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-amber-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <PieChart className="w-3.5 h-3.5 text-amber-600" />
                    <span className="truncate max-w-full">Công nợ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenRenewalModal)}
                    className="relative flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-rose-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <BellRing
                      className={`w-3.5 h-3.5 ${
                        renewalNeedActionCount > 0 ? 'text-rose-600' : 'text-slate-600'
                      }`}
                    />
                    <span className="truncate max-w-full">
                      Gia hạn{renewalNeedActionCount > 0 ? ` (${renewalNeedActionCount})` : ''}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenPayslipModal)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-emerald-50 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <ReceiptText className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="truncate max-w-full">Phiếu lương</span>
                  </button>
                </div>

                {!isAdminUser && onOpenChatbotContracts && (
                  <button
                    type="button"
                    onClick={() => runAction(onOpenChatbotContracts)}
                    className="w-full mt-1.5 px-2.5 py-2 rounded-md bg-blue-50/70 hover:bg-blue-100/70 border border-blue-200 text-xs font-semibold text-[#005aab] flex items-center justify-between gap-2 cursor-pointer interactive-tile"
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
              <div className="space-y-1 pt-1 border-t border-slate-100">
                <div className="px-0.5 text-[10px] font-semibold text-slate-500">
                  Giao diện bảng làm việc
                </div>
                <div className="grid grid-cols-3 gap-1 text-[10px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={onToggleDisplayMode}
                    className="flex items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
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
                    className="flex items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
                  >
                    <ArrowUpDown className="w-3 h-3 text-slate-500 shrink-0" />
                    <span>{contractDateSortOrder === 'asc' ? 'Cũ→Mới' : 'Mới→Cũ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleKpiCollapsed}
                    className="flex items-center justify-center gap-1 py-1.5 px-1 rounded bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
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
            /* TAB 2: TOOLS, DATA, CATALOGS & ACCOUNT */
            <>
              <div className="space-y-1">
                <div className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Dữ liệu &amp; Sao lưu
                </div>
                <div className="grid grid-cols-3 gap-1 text-center text-[10px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenCustomerDirectory)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <Contact className="w-3.5 h-3.5 text-[#005aab]" />
                    <span className="truncate max-w-full">DS Khách</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onTriggerExcelImport)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <Upload className="w-3.5 h-3.5 text-blue-600" />
                    <span className="truncate max-w-full">Nhập Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onExportExcel)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <Download className="w-3.5 h-3.5 text-blue-600" />
                    <span className="truncate max-w-full">Xuất Excel</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onDownloadExcelTemplate)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <FileDown className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="truncate max-w-full">File mẫu</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onOpenDriveModal)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <HardDrive className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="truncate max-w-full">Drive</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onDownloadBackupJson)}
                    className="flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <DatabaseBackup className="w-3.5 h-3.5 text-indigo-600" />
                    <span className="truncate max-w-full">Sao lưu</span>
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1 pt-0.5 text-[11px] font-medium text-slate-700">
                  <button
                    type="button"
                    onClick={() => runAction(onOpenTrashModal)}
                    className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile"
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <Trash2 className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                      <span className="truncate">Thùng rác</span>
                    </span>
                    {activeTrashCount > 0 && (
                      <span className="text-[10px] font-bold text-rose-600 tabular-nums">
                        {activeTrashCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => runAction(onForceCloudSync)}
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0 text-[#005aab]" />
                    <span className="truncate">Đồng bộ</span>
                  </button>
                </div>
              </div>

              {/* Catalog & Approver Settings */}
              <div className="space-y-0.5 pt-2 border-t border-slate-100">
                <div className="px-0.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Danh mục &amp; Ký duyệt
                </div>
                <button
                  type="button"
                  onClick={() => runAction(onOpenServiceCatalog)}
                  className="boat-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                  <span className="truncate">Quản lý loại dịch vụ VNPT</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenDocStatusCatalog)}
                  className="boat-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <ClipboardList className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">Trạng thái hồ sơ &amp; hợp đồng</span>
                </button>
                <button
                  type="button"
                  onClick={() => runAction(onOpenApproverSettings)}
                  className="boat-menu-item w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <UserCog className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                  <span className="truncate">Người duyệt Phiếu lương</span>
                </button>
              </div>

              {/* Account & Shortcuts */}
              <div className="space-y-1 pt-2 border-t border-slate-100">
                <div className="px-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Tài khoản &amp; Mẹo nhanh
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
                    className="flex items-center gap-1.5 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
                  >
                    <Award className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                    <span className="truncate">Tác giả</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShortcutsOpen((v) => !v)}
                    className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 cursor-pointer interactive-tile truncate"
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
