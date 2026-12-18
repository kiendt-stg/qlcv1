import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Bot,
  ClipboardList,
  Contact,
  Download,
  FileCheck2,
  FileCode2,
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
  onShowTooltip: (e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>, label: string, meta?: string) => void;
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
      ? 'bg-[#005aab] hover:bg-[#004a8f] text-white shadow-xs'
      : variant === 'danger'
        ? 'text-slate-500 hover:text-rose-600 hover:bg-rose-50'
        : active
          ? 'bg-blue-50 text-[#005aab] font-semibold ring-1 ring-inset ring-blue-200/80'
          : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100';

  const badgeClass =
    badgeTone === 'rose'
      ? 'bg-rose-600 text-white'
      : badgeTone === 'blue'
        ? 'bg-[#005aab] text-white'
        : 'text-slate-500';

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
      className={`group relative flex items-center h-9 rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aab]/40 ${
        expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-10 mx-auto justify-center'
      } ${baseClass}`}
    >
      <Icon className="w-[18px] h-[18px] shrink-0 stroke-[1.85]" />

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
        <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums ring-2 ring-white">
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
}) => {
  const [expanded, setExpanded] = useState<boolean>(
    () => safeStorage.getItem(RAIL_EXPANDED_STORAGE_KEY) === 'true'
  );
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const [flyoutBottom, setFlyoutBottom] = useState<number>(64);

  const railRef = useRef<HTMLElement | null>(null);
  const toolsBtnRef = useRef<HTMLButtonElement | null>(null);
  const toolsPopoverRef = useRef<HTMLDivElement | null>(null);

  const toggleExpanded = () => {
    setTooltip(null);
    setToolsOpen(false);
    setExpanded((prev) => {
      const next = !prev;
      safeStorage.setItem(RAIL_EXPANDED_STORAGE_KEY, String(next));
      return next;
    });
  };

  useEffect(() => {
    if (!toolsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        toolsPopoverRef.current?.contains(target) ||
        toolsBtnRef.current?.contains(target)
      ) {
        return;
      }
      setToolsOpen(false);
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setToolsOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [toolsOpen]);

  const showTooltip = (
    e: React.MouseEvent<HTMLButtonElement> | React.FocusEvent<HTMLButtonElement>,
    label: string,
    meta?: string
  ) => {
    if (expanded || toolsOpen) return;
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

  const handleToggleTools = () => {
    setTooltip(null);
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

  if (!visible) return null;

  const railWidthPx = expanded ? 212 : 60;

  return (
    <>
      <aside
        ref={railRef}
        aria-label="Thanh điều hướng bảng làm việc"
        className={`desktop-mini-rail hidden lg:flex flex-col shrink-0 sticky top-14 h-[calc(100dvh-56px)] bg-white border-r border-slate-200/90 z-20 select-none transition-[width] duration-150 ${
          expanded ? 'w-[212px]' : 'w-[60px]'
        }`}
      >
        {/* Top Bar: Expand Toggle + Quick Action */}
        <div
          className={`shrink-0 pt-2.5 pb-2 border-b border-slate-100 flex flex-col gap-1.5 ${
            expanded ? 'px-2.5' : 'px-2'
          }`}
        >
          <div className={`flex items-center ${expanded ? 'justify-between gap-1' : 'justify-center'}`}>
            <button
              type="button"
              onClick={toggleExpanded}
              onMouseEnter={(e) =>
                !expanded && showTooltip(e, 'Mở rộng thanh điều hướng')
              }
              onFocus={(e) =>
                !expanded && showTooltip(e, 'Mở rộng thanh điều hướng')
              }
              onMouseLeave={hideTooltip}
              onBlur={hideTooltip}
              aria-label={expanded ? 'Thu gọn thanh điều hướng' : 'Mở rộng thanh điều hướng'}
              className={`h-8 rounded-lg flex items-center text-slate-500 hover:text-[#005aab] hover:bg-slate-100 transition-colors duration-150 cursor-pointer ${
                expanded ? 'px-2 gap-2 text-xs font-semibold flex-1' : 'w-10 justify-center'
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
                className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-500 hover:text-[#005aab] hover:bg-slate-100 transition-colors duration-150 cursor-pointer shrink-0"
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

        {/* Scrollable Middle Navigation (Fits cleanly on 720p+ without scrolling) */}
        <nav
          aria-label="Điều hướng nghiệp vụ"
          className={`flex-1 min-h-0 overflow-y-auto no-scrollbar py-2 flex flex-col gap-1 ${
            expanded ? 'px-2.5' : 'px-2'
          }`}
        >
          {isAdminPortalMode ? (
            <>
              {expanded && (
                <div className="px-2.5 pt-0.5 pb-1 text-[10.5px] font-semibold text-slate-400">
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
              {/* Group 1: Workspace Views */}
              {onSelectWorkspaceMenu && (
                <>
                  {expanded && (
                    <div className="px-2.5 pt-0.5 pb-0.5 text-[10.5px] font-semibold text-slate-400">
                      Không gian làm việc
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
                  <RailNavButton
                    icon={Sparkles}
                    label="Trợ lý AI"
                    active={workspaceMenu === 'aiAssistant'}
                    expanded={expanded}
                    onClick={() =>
                      onSelectWorkspaceMenu(
                        workspaceMenu === 'aiAssistant' ? 'records' : 'aiAssistant'
                      )
                    }
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />
                  <RailNavButton
                    icon={ReceiptText}
                    label="Báo giá"
                    badgeCount={quotesCount}
                    meta={quotesCount > 0 ? `${quotesCount}` : undefined}
                    active={workspaceMenu === 'quotes'}
                    expanded={expanded}
                    onClick={() =>
                      onSelectWorkspaceMenu(workspaceMenu === 'quotes' ? 'records' : 'quotes')
                    }
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />
                  <RailNavButton
                    icon={FileText}
                    label="Hợp đồng mẫu"
                    badgeCount={wordTemplatesCount}
                    meta={wordTemplatesCount > 0 ? `${wordTemplatesCount}` : undefined}
                    active={workspaceMenu === 'templates'}
                    expanded={expanded}
                    onClick={() =>
                      onSelectWorkspaceMenu(workspaceMenu === 'templates' ? 'records' : 'templates')
                    }
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />
                  <RailNavButton
                    icon={FileCheck2}
                    label="HĐ đã tạo"
                    badgeCount={generatedContractsCount}
                    meta={generatedContractsCount > 0 ? `${generatedContractsCount}` : undefined}
                    active={workspaceMenu === 'generatedContracts'}
                    expanded={expanded}
                    onClick={() =>
                      onSelectWorkspaceMenu(
                        workspaceMenu === 'generatedContracts' ? 'records' : 'generatedContracts'
                      )
                    }
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />
                  <RailNavButton
                    icon={FileSpreadsheet}
                    label="Xuất hóa đơn nháp"
                    badgeCount={draftInvoiceTemplatesCount}
                    meta={
                      draftInvoiceTemplatesCount > 0
                        ? `${draftInvoiceTemplatesCount} mẫu`
                        : undefined
                    }
                    active={workspaceMenu === 'draftInvoice'}
                    expanded={expanded}
                    onClick={() =>
                      onSelectWorkspaceMenu(
                        workspaceMenu === 'draftInvoice' ? 'records' : 'draftInvoice'
                      )
                    }
                    onShowTooltip={showTooltip}
                    onHideTooltip={hideTooltip}
                  />
                </>
              )}

              <div
                className={`h-px bg-slate-200 my-1.5 ${expanded ? 'mx-1' : 'mx-2'}`}
                aria-hidden="true"
              />

              {/* Group 2: Operations & Analytics */}
              {expanded && (
                <div className="px-2.5 pt-0.5 pb-0.5 text-[10.5px] font-semibold text-slate-400">
                  Theo dõi & Nghiệp vụ
                </div>
              )}
              <RailNavButton
                icon={BarChart3}
                label="Biểu đồ KPI"
                meta={isChartsVisible ? 'Đang mở' : undefined}
                active={isChartsVisible}
                expanded={expanded}
                onClick={onToggleDashboardCharts}
                onShowTooltip={showTooltip}
                onHideTooltip={hideTooltip}
              />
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
                  renewalNeedActionCount > 0
                    ? `${renewalNeedActionCount} cần xử lý`
                    : undefined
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
              <RailNavButton
                icon={Contact}
                label="Danh bạ KH"
                expanded={expanded}
                onClick={onOpenCustomerDirectory}
                onShowTooltip={showTooltip}
                onHideTooltip={hideTooltip}
              />
              {onOpenChatbotContracts && (
                <RailNavButton
                  icon={Bot}
                  label="HĐ từ ChatBot"
                  badgeCount={chatbotPendingCount}
                  badgeTone="blue"
                  meta={
                    chatbotPendingCount > 0
                      ? `${chatbotPendingCount} chưa hoàn tất`
                      : 'Thống kê HĐ ChatBot'
                  }
                  expanded={expanded}
                  onClick={onOpenChatbotContracts}
                  onShowTooltip={showTooltip}
                  onHideTooltip={hideTooltip}
                />
              )}
            </>
          )}
        </nav>

        {/* Pinned Bottom Utilities & Account (Always Visible, Never Clipped) */}
        <div
          className={`shrink-0 border-t border-slate-200/80 py-2 flex flex-col gap-1 ${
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
                'Công cụ & Dữ liệu',
                activeTrashCount > 0 ? `${activeTrashCount} thùng rác` : undefined
              )
            }
            onFocus={(e) =>
              !expanded &&
              showTooltip(
                e,
                'Công cụ & Dữ liệu',
                activeTrashCount > 0 ? `${activeTrashCount} thùng rác` : undefined
              )
            }
            onMouseLeave={hideTooltip}
            onBlur={hideTooltip}
            aria-label="Công cụ và dữ liệu"
            aria-expanded={toolsOpen}
            aria-haspopup="menu"
            className={`relative flex items-center h-9 rounded-lg transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005aab]/40 ${
              expanded ? 'w-full px-2.5 gap-2.5 justify-start' : 'w-10 mx-auto justify-center'
            } ${
              toolsOpen
                ? 'bg-blue-50 text-[#005aab] font-semibold ring-1 ring-inset ring-blue-200/80'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <MoreHorizontal className="w-[18px] h-[18px] shrink-0" />
            {expanded && (
              <>
                <span className="text-[12.5px] leading-none truncate flex-1 text-left">
                  Công cụ & Dữ liệu
                </span>
                {autoSaveStatus === 'saving' && (
                  <RefreshCw className="w-3.5 h-3.5 text-[#005aab] animate-spin shrink-0" />
                )}
              </>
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

      {/* Instant Floating Tooltip for Collapsed Rail (Never Clipped) */}
      {tooltip && !expanded && !toolsOpen && (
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

      {/* Compact Tools & Data Flyout Menu */}
      {toolsOpen && (
        <div
          ref={toolsPopoverRef}
          role="menu"
          style={{
            left: railWidthPx + 8,
            bottom: flyoutBottom,
          }}
          className="fixed z-50 w-64 rounded-xl bg-white border border-slate-200 shadow-xl p-1.5 text-slate-800"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold text-slate-400">
            Công cụ & Dữ liệu
          </div>

          <button
            type="button"
            role="menuitem"
            onClick={() => runTool(onOpenFullSidebar)}
            className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
          >
            <LayoutDashboard className="w-4 h-4 text-[#005aab] shrink-0" />
            <span className="truncate flex-1">Bảng điều khiển & Kỳ đối soát</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runTool(onOpenCommandPalette)}
            className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <span className="truncate">Tìm nhanh & Lệnh tắt</span>
            </span>
            <kbd className="text-[10px] font-mono text-slate-400 shrink-0">Ctrl+K</kbd>
          </button>

          {!isAdminPortalMode && (
            <>
              <div className="h-px bg-slate-100 my-1" aria-hidden="true" />

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onTriggerQuickInvoiceImport)}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <FileCode2 className="w-4 h-4 text-sky-600 shrink-0" />
                <span className="truncate flex-1">Đọc hóa đơn XML / PDF</span>
              </button>

              {onOpenDriveModal && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => runTool(onOpenDriveModal)}
                  className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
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
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center gap-2.5 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4 text-slate-500 shrink-0" />
                <span className="truncate flex-1">Xuất bảng kê Excel</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => runTool(onOpenTrashModal)}
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-rose-50 hover:text-rose-700 flex items-center justify-between gap-2 cursor-pointer transition-colors"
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
                className="w-full px-2.5 py-2 rounded-lg text-left text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 flex items-center justify-between gap-2 cursor-pointer transition-colors"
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
