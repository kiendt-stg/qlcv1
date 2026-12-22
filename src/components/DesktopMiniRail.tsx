import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Bot,
  Calculator,
  ChevronDown,
  ClipboardList,
  Contact,
  DatabaseBackup,
  Download,
  FileCheck2,
  FileCode2,
  FileSignature,
  FileSpreadsheet,
  FileText,
  HardDrive,
  History,
  IdCard,
  LayoutDashboard,
  LogOut,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PieChart,
  Plus,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { safeStorage } from '../services/storage';
import { WorkspaceMenu } from '../types';
import { AdminPortalTab } from './LeftSidebarDrawer';

const RAIL_EXPANDED_STORAGE_KEY = 'vnpt_desktop_rail_expanded_v1';

interface DesktopMiniRailProps {
  visible: boolean;
  isAdminPortalMode: boolean;
  adminActiveTab: AdminPortalTab;
  onSelectAdminTab: (tab: AdminPortalTab) => void;
  isChartsVisible: boolean;
  renewalNeedActionCount: number;
  activeTrashCount: number;
  autoSaveStatus: 'saved' | 'saving' | 'local-only';
  onOpenFullSidebar: () => void;
  onOpenCommandPalette: () => void;
  onOpenNewRecord: () => void;
  onTriggerQuickInvoiceImport: () => void;
  onToggleDashboardCharts: () => void;
  onOpenDebtModal: () => void;
  onOpenRenewalModal: () => void;
  onOpenPayslipModal: () => void;
  onOpenCustomerDirectory: () => void;
  onOpenChatbotContracts?: () => void;
  chatbotPendingCount?: number;
  workspaceMenu?: WorkspaceMenu;
  onSelectWorkspaceMenu?: (menu: WorkspaceMenu) => void;
  quotesCount?: number;
  generatedContractsCount?: number;
  wordTemplatesCount?: number;
  draftInvoiceTemplatesCount?: number;
  driveConnected?: boolean;
  onOpenDriveModal?: () => void;
  onExportExcel: () => void;
  onOpenTrashModal: () => void;
  onForceCloudSync: () => void;
  onOpenProfileModal: () => void;
  onLogout: () => void;
  compactFocusMode?: boolean;
  onToggleCompactFocusMode?: () => void;
  onOpenQuickVatCalc?: () => void;
  onOpenDigitalCard?: () => void;
  onOpenBackupSnapshots?: () => void;
}

interface TooltipState {
  label: string;
  meta?: string;
  top: number;
  left: number;
}

interface RailNavButtonProps {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  meta?: string;
  badgeCount?: number;
  badgeTone?: 'rose' | 'blue' | 'slate';
  active?: boolean;
  variant?: 'default' | 'primary' | 'danger';
  expanded: boolean;
  onClick: () => void;
  onShowTooltip: (
    e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>,
    label: string,
    meta?: string
  ) => void;
  onHideTooltip: () => void;
  ariaExpanded?: boolean;
}

const RailNavButton: React.FC<RailNavButtonProps> = ({
  icon: Icon,
  label,
  meta,
  badgeCount,
  badgeTone = 'slate',
  active = false,
  variant = 'default',
  expanded,
  onClick,
  onShowTooltip,
  onHideTooltip,
  ariaExpanded,
}) => {
  const baseClass =
    variant === 'primary'
      ? 'bg-[#005aab] hover:bg-[#004a8f] text-white shadow-sm'
      : variant === 'danger'
        ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50/80'
        : active
          ? 'studio-rail-pill-active text-[#005aab] font-semibold'
          : 'text-slate-600 hover:text-slate-900 hover:bg-white/75';

  const badgeClass =
    badgeTone === 'rose'
      ? 'bg-rose-600 text-white'
      : badgeTone === 'blue'
        ? 'bg-[#005aab] text-white'
        : 'text-slate-400';

  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={(e) => {
        if (!expanded) onShowTooltip(e, label, meta);
      }}
      onFocus={(e) => {
        if (!expanded) onShowTooltip(e, label, meta);
      }}
      onMouseLeave={onHideTooltip}
      onBlur={onHideTooltip}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      aria-expanded={ariaExpanded}
      className={`group relative flex items-center h-9 rounded-xl transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aab]/40 ${
        expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-9 mx-auto justify-center'
      } ${baseClass}`}
    >
      <Icon className="w-[17px] h-[17px] shrink-0 stroke-[1.8]" />

      {expanded && (
        <>
          <span className="text-[12.5px] leading-none truncate flex-1 text-left">{label}</span>
          {typeof badgeCount === 'number' && badgeCount > 0 ? (
            <span
              className={`text-[10.5px] font-bold tabular-nums shrink-0 ${
                badgeTone === 'rose' || badgeTone === 'blue'
                  ? `min-w-[18px] h-[18px] px-1.5 rounded-md flex items-center justify-center ${badgeClass}`
                  : badgeClass
              }`}
            >
              {badgeCount > 99 ? '99+' : badgeCount}
            </span>
          ) : meta ? (
            <span className="text-[10.5px] text-slate-400 font-medium shrink-0 tabular-nums">
              {meta}
            </span>
          ) : null}
        </>
      )}

      {!expanded && typeof badgeCount === 'number' && badgeCount > 0 && badgeTone === 'rose' && (
        <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white">
          {badgeCount > 99 ? '99+' : badgeCount}
        </span>
      )}
    </button>
  );
};

export const DesktopMiniRail: React.FC<DesktopMiniRailProps> = ({
  visible,
  isAdminPortalMode,
  adminActiveTab,
  onSelectAdminTab,
  isChartsVisible,
  renewalNeedActionCount,
  activeTrashCount,
  autoSaveStatus,
  onOpenFullSidebar,
  onOpenCommandPalette,
  onOpenNewRecord,
  onTriggerQuickInvoiceImport,
  onToggleDashboardCharts,
  onOpenDebtModal,
  onOpenRenewalModal,
  onOpenPayslipModal,
  onOpenCustomerDirectory,
  onOpenChatbotContracts,
  chatbotPendingCount = 0,
  workspaceMenu = 'records',
  onSelectWorkspaceMenu,
  quotesCount = 0,
  generatedContractsCount = 0,
  wordTemplatesCount = 0,
  draftInvoiceTemplatesCount = 0,
  driveConnected = false,
  onOpenDriveModal,
  onExportExcel,
  onOpenTrashModal,
  onForceCloudSync,
  onOpenProfileModal,
  onLogout,
  compactFocusMode = true,
  onToggleCompactFocusMode,
  onOpenQuickVatCalc,
  onOpenDigitalCard,
  onOpenBackupSnapshots,
}) => {
  const [expanded, setExpanded] = useState<boolean>(
    () => safeStorage.getItem(RAIL_EXPANDED_STORAGE_KEY) === 'true'
  );
  const [docsOpen, setDocsOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [docsFlyoutTop, setDocsFlyoutTop] = useState<number>(120);
  const [flyoutBottom, setFlyoutBottom] = useState<number>(64);

  const railRef = useRef<HTMLElement | null>(null);
  const docsBtnRef = useRef<HTMLButtonElement | null>(null);
  const docsPopoverRef = useRef<HTMLDivElement | null>(null);
  const toolsBtnRef = useRef<HTMLButtonElement | null>(null);
  const toolsPopoverRef = useRef<HTMLDivElement | null>(null);

  const isDocsMenuActive =
    workspaceMenu === 'quotes' ||
    workspaceMenu === 'templates' ||
    workspaceMenu === 'generatedContracts' ||
    workspaceMenu === 'draftInvoice';

  const totalDocsBadge =
    quotesCount + wordTemplatesCount + generatedContractsCount + draftInvoiceTemplatesCount;

  const toggleExpanded = () => {
    setTooltip(null);
    setToolsOpen(false);
    setDocsOpen(false);
    setExpanded((prev) => {
      const next = !prev;
      safeStorage.setItem(RAIL_EXPANDED_STORAGE_KEY, String(next));
      return next;
    });
  };

  useEffect(() => {
    if (!toolsOpen && !docsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        toolsOpen &&
        !toolsPopoverRef.current?.contains(target) &&
        !toolsBtnRef.current?.contains(target)
      ) {
        setToolsOpen(false);
      }
      if (
        docsOpen &&
        !expanded &&
        !docsPopoverRef.current?.contains(target) &&
        !docsBtnRef.current?.contains(target)
      ) {
        setDocsOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setToolsOpen(false);
        setDocsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [toolsOpen, docsOpen, expanded]);

  const showTooltip = (
    e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>,
    label: string,
    meta?: string
  ) => {
    if (expanded || toolsOpen || docsOpen) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const railRect = railRef.current?.getBoundingClientRect();
    setTooltip({
      label,
      meta,
      top: rect.top + rect.height / 2,
      left: (railRect ? railRect.right : rect.right) + 8,
    });
  };

  const hideTooltip = () => setTooltip(null);

  const handleToggleDocs = () => {
    setTooltip(null);
    setToolsOpen(false);
    if (!expanded && !docsOpen && docsBtnRef.current) {
      const rect = docsBtnRef.current.getBoundingClientRect();
      setDocsFlyoutTop(Math.max(56, Math.min(window.innerHeight - 230, rect.top)));
    }
    setDocsOpen((prev) => !prev);
  };

  const handleToggleTools = () => {
    setTooltip(null);
    if (!expanded) setDocsOpen(false);
    if (!toolsOpen && toolsBtnRef.current) {
      const rect = toolsBtnRef.current.getBoundingClientRect();
      setFlyoutBottom(Math.max(12, window.innerHeight - rect.bottom));
    }
    setToolsOpen((prev) => !prev);
  };

  const runTool = (fn: () => void) => {
    setToolsOpen(false);
    fn();
  };

  const selectDocsMenu = (menu: WorkspaceMenu) => {
    if (!expanded) setDocsOpen(false);
    onSelectWorkspaceMenu?.(menu);
  };

  if (!visible) return null;

  const railWidthPx = expanded ? 204 : 54;
  const docItems: Array<{
    id: WorkspaceMenu;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
  }> = [
    { id: 'quotes', label: 'Báo giá', icon: ReceiptText, count: quotesCount },
    { id: 'templates', label: 'Hợp đồng mẫu', icon: FileText, count: wordTemplatesCount },
    { id: 'generatedContracts', label: 'Hợp đồng đã tạo', icon: FileCheck2, count: generatedContractsCount },
    { id: 'draftInvoice', label: 'Xuất hóa đơn nháp', icon: FileSpreadsheet, count: draftInvoiceTemplatesCount },
  ];

  return (
    <>
      <aside
        ref={railRef}
        aria-label="Thanh điều hướng bảng làm việc"
        className={`desktop-mini-rail studio-floating-rail hidden lg:flex flex-col shrink-0 sticky top-[56px] my-2 ml-2 h-[calc(100dvh-64px)] z-20 select-none transition-[width] duration-200 ${
          expanded ? 'w-[208px]' : 'w-[56px]'
        }`}
      >
        {/* Top Bar: Minimal Expand Toggle + Primary Add CTA */}
        <div
          className={`shrink-0 py-2.5 border-b border-slate-200/60 flex flex-col gap-2 ${
            expanded ? 'px-2.5' : 'px-2'
          }`}
        >
          <div className={`flex items-center ${expanded ? 'justify-between gap-1' : 'justify-center'}`}>
            <button
              type="button"
              onClick={toggleExpanded}
              onMouseEnter={(e) => !expanded && showTooltip(e, 'Mở rộng menu')}
              onFocus={(e) => !expanded && showTooltip(e, 'Mở rộng menu')}
              onMouseLeave={hideTooltip}
              onBlur={hideTooltip}
              aria-label={expanded ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'}
              className={`h-8 rounded-lg flex items-center text-slate-500 hover:text-[#005aab] hover:bg-slate-100/80 transition-colors duration-150 cursor-pointer ${
                expanded ? 'px-2 gap-2 text-xs font-semibold flex-1' : 'w-9 justify-center'
              }`}
            >
              {expanded ? (
                <>
                  <PanelLeftClose className="w-[17px] h-[17px] shrink-0" />
                  <span className="truncate">Thu gọn menu</span>
                </>
              ) : (
                <PanelLeftOpen className="w-[17px] h-[17px] shrink-0" />
              )}
            </button>

            {expanded && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                title="Tìm nhanh & Lệnh tắt (Ctrl + K)"
                aria-label="Tìm nhanh và lệnh tắt"
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#005aab] hover:bg-slate-100/80 transition-colors duration-150 cursor-pointer shrink-0"
              >
                <Search className="w-4 h-4" />
              </button>
            )}
          </div>

          {!isAdminPortalMode && (
            <RailNavButton
              icon={Plus}
              label="Thêm hợp đồng"
              variant="primary"
              expanded={expanded}
              onClick={onOpenNewRecord}
              onShowTooltip={showTooltip}
              onHideTooltip={hideTooltip}
            />
          )}
        </div>

        {/* Calm, Minimal Primary Navigation (6 Core Items + Intentional Whitespace) */}
        <nav
          aria-label="Điều hướng nghiệp vụ"
          className={`flex-1 min-h-0 overflow-y-auto no-scrollbar py-3 flex flex-col gap-1.5 ${
            expanded ? 'px-2.5' : 'px-2'
          }`}
        >
          {isAdminPortalMode ? (
            <>
              {expanded && (
                <div className="px-2.5 pb-1 text-[10.5px] font-semibold text-slate-400">
                  Quản trị hệ thống
                </div>
              )}
              {(
                [
                  { id: 'members' as AdminPortalTab, label: 'Tài khoản', icon: UserCheck },
                  { id: 'teamStats' as AdminPortalTab, label: 'Xếp hạng & Hiệu suất', icon: Trophy },
                  { id: 'teamAlerts' as AdminPortalTab, label: 'Cảnh báo công nợ', icon: AlertTriangle },
                  { id: 'deleted' as AdminPortalTab, label: 'Khôi phục (12h)', icon: RotateCcw },
                  { id: 'auditLogs' as AdminPortalTab, label: 'Nhật ký thao tác', icon: History },
                  { id: 'telegramBot' as AdminPortalTab, label: 'Bot Telegram', icon: Send },
                ] as const
              ).map((item) => (
                <RailNavButton
                  key={item.id}
                  icon={item.icon}
                  label={item.label}
                  active={adminActiveTab === item.id}
                  expanded={expanded}
                  onClick={() => onSelectAdminTab(item.id)}
                  onShowTooltip={showTooltip}
                  onHideTooltip={hideTooltip}
                />
              ))}
            </>
          ) : (
            <>
              {/* Cluster 1: 3 Core Workspaces */}
              {onSelectWorkspaceMenu && (
                <div className="flex flex-col gap-1.5">
                  {expanded && (
                    <div className="px-2.5 pb-0.5 text-[10.5px] font-semibold text-slate-400">
                      Chính
                    </div>
                  )}
                  <RailNavButton
                    icon={ClipboardList}
                    label="Bảng công việc"
                    active={workspaceMenu === 'records'}
                    expanded={expanded}
                    onClick={() => onSelectWorkspaceMenu('records')}
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />

                  <button
                    ref={docsBtnRef}
                    type="button"
                    onClick={handleToggleDocs}
                    onMouseEnter={(e) =>
                      !expanded &&
                      showTooltip(
                        e,
                        'Hợp đồng & HĐ nháp',
                        totalDocsBadge > 0 ? `${totalDocsBadge} mục` : undefined
                      )
                    }
                    onFocus={(e) =>
                      !expanded &&
                      showTooltip(
                        e,
                        'Hợp đồng & HĐ nháp',
                        totalDocsBadge > 0 ? `${totalDocsBadge} mục` : undefined
                      )
                    }
                    onMouseLeave={hideTooltip}
                    onBlur={hideTooltip}
                    aria-label="Hợp đồng, báo giá và hóa đơn nháp"
                    aria-expanded={docsOpen}
                    aria-haspopup={expanded ? undefined : 'menu'}
                    className={`group relative flex items-center h-9 rounded-xl transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aab]/40 ${
                      expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-9 mx-auto justify-center'
                    } ${
                      isDocsMenuActive || docsOpen
                        ? 'studio-rail-pill-active text-[#005aab] font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-white/75'
                    }`}
                  >
                    <FileSignature className="w-[17px] h-[17px] shrink-0 stroke-[1.8]" />
                    {expanded && (
                      <>
                        <span className="text-[12.5px] leading-none truncate flex-1 text-left">
                          Hợp đồng &amp; HĐ nháp
                        </span>
                        <ChevronDown
                          className={`w-3.5 h-3.5 text-slate-400 shrink-0 transition-transform duration-150 ${
                            docsOpen || isDocsMenuActive ? 'rotate-180' : ''
                          }`}
                        />
                      </>
                    )}
                  </button>

                  {expanded && (docsOpen || isDocsMenuActive) && (
                    <div className="pl-3 ml-3 border-l border-slate-200/80 space-y-0.5 py-0.5">
                      {docItems.map((docItem) => {
                        const DocIcon = docItem.icon;
                        const active = workspaceMenu === docItem.id;
                        return (
                          <button
                            key={docItem.id}
                            type="button"
                            onClick={() => selectDocsMenu(docItem.id)}
                            className={`w-full h-7 px-2 rounded-md flex items-center justify-between gap-1.5 text-[12px] transition-colors cursor-pointer ${
                              active
                                ? 'bg-blue-50 text-[#005aab] font-semibold'
                                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <DocIcon className="w-3.5 h-3.5 shrink-0 opacity-80" />
                              <span className="truncate">{docItem.label}</span>
                            </span>
                            {docItem.count > 0 && (
                              <span className="text-[10.5px] text-slate-400 font-semibold tabular-nums shrink-0">
                                {docItem.count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div
                className={`h-px bg-slate-200/70 my-2.5 ${expanded ? 'mx-1' : 'mx-2'}`}
                aria-hidden="true"
              />

              {/* Cluster 2: 3 Essential Follow-up Tools */}
              <div className="flex flex-col gap-1.5">
                {expanded && (
                  <div className="px-2.5 pb-0.5 text-[10.5px] font-semibold text-slate-400">
                    Theo dõi
                  </div>
                )}
                <RailNavButton
                  icon={PieChart}
                  label="Sổ công nợ"
                  expanded={expanded}
                  onClick={onOpenDebtModal}
                  onShowTooltip={showTooltip}
                  onHideTooltip={hideTooltip}
                />
                <RailNavButton
                  icon={BellRing}
                  label="Gia hạn thuê bao"
                  badgeCount={renewalNeedActionCount}
                  badgeTone="rose"
                  meta={
                    renewalNeedActionCount > 0 ? `${renewalNeedActionCount} cần xử lý` : undefined
                  }
                  expanded={expanded}
                  onClick={onOpenRenewalModal}
                  onShowTooltip={showTooltip}
                  onHideTooltip={hideTooltip}
                />
                <RailNavButton
                  icon={Wallet}
                  label="Phiếu lương"
                  expanded={expanded}
                  onClick={onOpenPayslipModal}
                  onShowTooltip={showTooltip}
                  onHideTooltip={hideTooltip}
                />
              </div>
            </>
          )}
        </nav>

        {/* Pinned Bottom Strip (Airy Separation via flex-1 Above) */}
        <div
          className={`shrink-0 border-t border-slate-100 py-2.5 flex flex-col gap-1.5 ${
            expanded ? 'px-2.5' : 'px-2'
          }`}
        >
          <button
            ref={toolsBtnRef}
            type="button"
            onClick={handleToggleTools}
            onMouseEnter={(e) =>
              !expanded &&
              showTooltip(
                e,
                'Tiện ích & AI',
                chatbotPendingCount > 0
                  ? `${chatbotPendingCount} HĐ ChatBot`
                  : activeTrashCount > 0
                    ? `${activeTrashCount} thùng rác`
                    : undefined
              )
            }
            onFocus={(e) =>
              !expanded &&
              showTooltip(
                e,
                'Tiện ích & AI',
                chatbotPendingCount > 0
                  ? `${chatbotPendingCount} HĐ ChatBot`
                  : activeTrashCount > 0
                    ? `${activeTrashCount} thùng rác`
                    : undefined
              )
            }
            onMouseLeave={hideTooltip}
            onBlur={hideTooltip}
            aria-label="Tiện ích và Trợ lý AI"
            aria-expanded={toolsOpen}
            aria-haspopup="menu"
            className={`relative flex items-center h-9 rounded-xl transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aab]/40 ${
              expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-9 mx-auto justify-center'
            } ${
              toolsOpen || workspaceMenu === 'aiAssistant'
                ? 'studio-rail-pill-active text-[#005aab] font-semibold'
                : 'text-slate-600 hover:text-slate-900 hover:bg-white/75'
            }`}
          >
            <MoreHorizontal className="w-[17px] h-[17px] shrink-0" />
            {expanded && (
              <>
                <span className="text-[12.5px] leading-none truncate flex-1 text-left">
                  Tiện ích &amp; AI
                </span>
                {chatbotPendingCount > 0 ? (
                  <span className="min-w-[18px] h-[18px] px-1.5 rounded-md bg-[#005aab] text-white text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0">
                    {chatbotPendingCount}
                  </span>
                ) : autoSaveStatus === 'saving' ? (
                  <RefreshCw className="w-3.5 h-3.5 text-[#005aab] animate-spin shrink-0" />
                ) : null}
              </>
            )}
            {!expanded && chatbotPendingCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-[#005aab] text-white text-[9px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white">
                {chatbotPendingCount > 99 ? '99+' : chatbotPendingCount}
              </span>
            )}
          </button>

          <RailNavButton
            icon={IdCard}
            label="Hồ sơ cá nhân"
            expanded={expanded}
            onClick={onOpenProfileModal}
            onShowTooltip={showTooltip}
            onHideTooltip={hideTooltip}
          />

          <RailNavButton
            icon={LogOut}
            label="Đăng xuất"
            variant="danger"
            expanded={expanded}
            onClick={onLogout}
            onShowTooltip={showTooltip}
            onHideTooltip={hideTooltip}
          />
        </div>
      </aside>

      {/* Instant Floating Tooltip for Collapsed Rail */}
      {tooltip && !expanded && !toolsOpen && !docsOpen && (
        <div
          role="tooltip"
          style={{
            top: tooltip.top,
            left: tooltip.left,
            transform: 'translateY(-50%)',
          }}
          className="fixed z-50 pointer-events-none px-2.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg flex items-center gap-2 whitespace-nowrap"
        >
          <span>{tooltip.label}</span>
          {tooltip.meta && (
            <span className="text-[11px] text-sky-300 font-semibold tabular-nums">
              {tooltip.meta}
            </span>
          )}
        </div>
      )}

      {/* Collapsed Rail Flyout: Hợp đồng, Báo giá & Hóa đơn nháp */}
      {!expanded && docsOpen && onSelectWorkspaceMenu && (
        <div
          ref={docsPopoverRef}
          role="menu"
          style={{
            left: railWidthPx + 8,
            top: docsFlyoutTop,
          }}
          className="animate-collapse-reveal fixed z-50 w-56 rounded-2xl bg-white border border-slate-200/80 shadow-xl p-1.5 text-slate-800 space-y-0.5"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-semibold text-slate-400">
            Hợp đồng &amp; Chứng từ
          </div>
          {docItems.map((docItem) => {
            const DocIcon = docItem.icon;
            const active = workspaceMenu === docItem.id;
            return (
              <button
                key={docItem.id}
                type="button"
                role="menuitem"
                onClick={() => selectDocsMenu(docItem.id)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  active
                    ? 'bg-blue-50 text-[#005aab] font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <DocIcon className="w-4 h-4 opacity-80 shrink-0" />
                  <span className="truncate">{docItem.label}</span>
                </span>
                {docItem.count > 0 && (
                  <span className="text-[11px] font-semibold text-slate-400 tabular-nums shrink-0">
                    {docItem.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Clean Secondary Tools Popover */}
      {toolsOpen && (
        <div
          ref={toolsPopoverRef}
          role="menu"
          style={{
            left: railWidthPx + 8,
            bottom: flyoutBottom,
          }}
          className="animate-collapse-reveal fixed z-50 w-64 rounded-2xl bg-white border border-slate-200/80 shadow-xl p-1.5 text-slate-800 space-y-0.5"
        >
          <div className="px-2.5 py-1 text-[10.5px] font-semibold text-slate-400">
            Công cụ AI &amp; Hiển thị
          </div>

          {!isAdminPortalMode && (
            <>
              {onSelectWorkspaceMenu && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() =>
                    runTool(() =>
                      onSelectWorkspaceMenu(
                        workspaceMenu === 'aiAssistant' ? 'records' : 'aiAssistant'
                      )
                    )
                  }
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    workspaceMenu === 'aiAssistant'
                      ? 'bg-blue-50 text-[#005aab] font-semibold'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Sparkles className="w-4 h-4 text-[#005aab] shrink-0" />
                    <span className="truncate">Trợ lý AI (Zalo, Báo giá...)</span>
                  </span>
                  {workspaceMenu === 'aiAssistant' && (
                    <span className="text-[10.5px] text-[#005aab] shrink-0">Đang mở</span>
                  )}
                </button>
              )}

              {onToggleCompactFocusMode && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onToggleCompactFocusMode)}
                  className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                    compactFocusMode
                      ? 'bg-emerald-50 text-emerald-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <LayoutDashboard className="w-4 h-4 opacity-80 shrink-0" />
                    <span className="truncate">Chế độ Giao diện Gọn</span>
                  </span>
                  <span className="text-[10.5px] shrink-0">
                    {compactFocusMode ? 'Đang bật' : 'Đầy đủ'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onToggleDashboardCharts)}
                className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  isChartsVisible
                    ? 'bg-blue-50 text-[#005aab] font-semibold'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <BarChart3 className="w-4 h-4 opacity-80 shrink-0" />
                  <span className="truncate">Biểu đồ KPI</span>
                </span>
                {isChartsVisible && (
                  <span className="text-[10.5px] text-[#005aab] shrink-0">Đang mở</span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onOpenCustomerDirectory)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Contact className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate flex-1">Danh bạ khách hàng</span>
              </button>

              {onOpenQuickVatCalc && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onOpenQuickVatCalc)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Calculator className="w-4 h-4 text-[#005aab] shrink-0" />
                    <span className="truncate">Máy tính VAT &amp; Hoa hồng</span>
                  </span>
                  <kbd className="text-[10px] font-mono text-slate-400 shrink-0">Alt+C</kbd>
                </button>
              )}

              {onOpenDigitalCard && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onOpenDigitalCard)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <IdCard className="w-4 h-4 text-[#005aab] shrink-0" />
                  <span className="truncate flex-1">Danh thiếp VNPT (QR vCard)</span>
                </button>
              )}

              {onOpenChatbotContracts && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onOpenChatbotContracts)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Bot className="w-4 h-4 text-[#005aab] shrink-0" />
                    <span className="truncate">Hợp đồng từ ChatBot</span>
                  </span>
                  {chatbotPendingCount > 0 && (
                    <span className="text-[11px] font-bold text-[#005aab] tabular-nums shrink-0">
                      {chatbotPendingCount}
                    </span>
                  )}
                </button>
              )}
            </>
          )}

          <button
            type="button"
            role="menuitem"
            onClick={() => runTool(onOpenFullSidebar)}
            className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <LayoutDashboard className="w-4 h-4 text-slate-500 shrink-0" />
            <span className="truncate flex-1">Menu mở rộng &amp; Kỳ đối soát</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runTool(onOpenCommandPalette)}
            className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="truncate">Tìm nhanh &amp; Lệnh tắt</span>
            </span>
            <kbd className="text-[10px] font-mono text-slate-400 shrink-0">Ctrl+K</kbd>
          </button>

          {!isAdminPortalMode && (
            <>
              <div className="h-px bg-slate-100 my-1" aria-hidden="true" />
              <div className="px-2.5 py-0.5 text-[10.5px] font-semibold text-slate-400">
                Dữ liệu &amp; Đồng bộ
              </div>

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onTriggerQuickInvoiceImport)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate flex-1">Đọc hóa đơn XML / PDF</span>
              </button>

              {onOpenDriveModal && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onOpenDriveModal)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <HardDrive
                      className={`w-4 h-4 shrink-0 ${
                        driveConnected ? 'text-emerald-600' : 'text-slate-500'
                      }`}
                    />
                    <span className="truncate">Google Drive VNPT</span>
                  </span>
                  <span
                    className={`text-[10.5px] font-semibold shrink-0 ${
                      driveConnected ? 'text-emerald-600' : 'text-slate-400'
                    }`}
                  >
                    {driveConnected ? 'Đã kết nối' : 'Kết nối'}
                  </span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onExportExcel)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate flex-1">Xuất bảng kê Excel</span>
              </button>

              {onOpenBackupSnapshots && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onOpenBackupSnapshots)}
                  className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
                >
                  <DatabaseBackup className="w-4 h-4 text-[#005aab] shrink-0" />
                  <span className="truncate flex-1">Sao lưu &amp; Khôi phục mốc</span>
                </button>
              )}

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onOpenTrashModal)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Trash2 className="w-4 h-4 text-slate-500 shrink-0" />
                  <span className="truncate">Thùng rác hợp đồng</span>
                </span>
                {activeTrashCount > 0 && (
                  <span className="text-[11px] font-bold text-rose-600 tabular-nums shrink-0">
                    {activeTrashCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onForceCloudSync)}
                className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <RefreshCw
                    className={`w-4 h-4 text-slate-500 shrink-0 ${
                      autoSaveStatus === 'saving' ? 'animate-spin text-[#005aab]' : ''
                    }`}
                  />
                  <span className="truncate">Đồng bộ đám mây</span>
                </span>
                <span className="text-[10.5px] text-slate-400 shrink-0">
                  {autoSaveStatus === 'saving'
                    ? 'Đang lưu...'
                    : autoSaveStatus === 'saved'
                      ? 'Đã đồng bộ'
                      : 'Cục bộ'}
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </>
  );
};
