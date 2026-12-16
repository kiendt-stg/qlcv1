import React from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Contact,
  Download,
  FileCheck2,
  FileCode2,
  FolderArchive,
  HardDrive,
  History,
  IdCard,
  Layers,
  LogOut,
  PanelLeftOpen,
  PieChart,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { WorkspaceMenu } from '../types';
import { AdminPortalTab } from './LeftSidebarDrawer';
import { IllustratedEmblem, RichMenuBadge } from './VisualEmblems';
import { dashBarEventProps } from '../utils/dashboardEffects';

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
  workspaceMenu?: WorkspaceMenu;
  onSelectWorkspaceMenu?: (menu: WorkspaceMenu) => void;
  quotesCount?: number;
  generatedContractsCount?: number;
  wordTemplatesCount?: number;
  driveConnected?: boolean;
  onOpenDriveModal?: () => void;
  onExportExcel: () => void;
  onOpenTrashModal: () => void;
  onForceCloudSync: () => void;
  onOpenProfileModal: () => void;
  onLogout: () => void;
}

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
  workspaceMenu = 'records',
  onSelectWorkspaceMenu,
  quotesCount = 0,
  generatedContractsCount = 0,
  wordTemplatesCount = 0,
  driveConnected = false,
  onOpenDriveModal,
  onExportExcel,
  onOpenTrashModal,
  onForceCloudSync,
  onOpenProfileModal,
  onLogout,
}) => {
  if (!visible) return null;

  return (
    <aside
      aria-label="Thanh điều hướng nhanh"
      {...dashBarEventProps}
      className="desktop-mini-rail boat-dashboard-bar boat-dashboard-bar--rail hidden lg:flex flex-col items-center justify-between w-[54px] shrink-0 sticky top-14 h-[calc(100vh-56px)] bg-white border-r border-slate-200 py-2.5 px-1.5 z-20 select-none"
    >
      <span aria-hidden="true" className="dash-bar-fx">
        <span className="dash-bar-sheen" />
      </span>
      {/* Top Group */}
      <div className="flex flex-col items-center gap-1.5 w-full overflow-y-auto no-scrollbar">
        <button
          type="button"
          onClick={onOpenFullSidebar}
          title="Mở bảng điều hướng đầy đủ"
          aria-label="Mở bảng điều hướng đầy đủ"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-[#005aab] hover:bg-slate-100 transition cursor-pointer boat-rail-btn"
        >
          <PanelLeftOpen className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Tìm nhanh & Lệnh tắt (Ctrl + K)"
          aria-label="Tìm nhanh và lệnh tắt"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-[#005aab] hover:bg-blue-50 border border-transparent hover:border-blue-200 transition cursor-pointer boat-rail-btn"
        >
          <Search className="w-[18px] h-[18px]" />
        </button>

        <div className="w-6 h-px bg-slate-200 my-0.5" aria-hidden="true" />

        {isAdminPortalMode ? (
          <>
            {(
              [
                { id: 'members' as AdminPortalTab, title: 'Tài khoản thành viên', icon: UserCheck },
                { id: 'teamStats' as AdminPortalTab, title: 'Xếp hạng & Hiệu suất', icon: Trophy },
                { id: 'teamAlerts' as AdminPortalTab, title: 'Cảnh báo Công nợ & Gia hạn', icon: AlertTriangle },
                { id: 'deleted' as AdminPortalTab, title: 'Khôi phục tài khoản (12h)', icon: RotateCcw },
                { id: 'auditLogs' as AdminPortalTab, title: 'Nhật ký thao tác', icon: History },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = adminActiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectAdminTab(item.id)}
                  title={item.title}
                  aria-label={item.title}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer boat-rail-btn ${
                    active
                      ? 'bg-blue-50 text-[#005aab] border border-blue-200'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-[18px] h-[18px]" />
                </button>
              );
            })}
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onOpenNewRecord}
              title="Thêm Công Việc / Hợp đồng mới"
              aria-label="Thêm Công Việc mới"
              className="w-9 h-9 rounded-lg btn-primary-vnpt flex items-center justify-center transition cursor-pointer boat-rail-btn shadow-xs"
            >
              <PlusCircle className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onTriggerQuickInvoiceImport}
              title="Đọc nhanh Hóa đơn điện tử (.XML / .PDF)"
              aria-label="Đọc nhanh hóa đơn XML hoặc PDF"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-blue-50 transition cursor-pointer boat-rail-btn"
            >
              <RichMenuBadge icon={FileCode2} tone="sky" size="sm" />
            </button>

            <button
              type="button"
              onClick={onToggleDashboardCharts}
              title={isChartsVisible ? 'Ẩn biểu đồ phân tích' : 'Mở biểu đồ phân tích'}
              aria-label="Bật tắt biểu đồ phân tích"
              aria-pressed={isChartsVisible}
              className={`w-9 h-9 rounded-lg flex items-center justify-center transition cursor-pointer boat-rail-btn ${
                isChartsVisible
                  ? 'bg-blue-50 border border-blue-200'
                  : 'hover:bg-slate-100'
              }`}
            >
              <RichMenuBadge icon={BarChart3} tone="blue" size="sm" />
            </button>

            <button
              type="button"
              onClick={onOpenDebtModal}
              title="Theo dõi Công nợ chưa thu"
              aria-label="Mở sổ công nợ"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-amber-50 transition cursor-pointer boat-rail-btn"
            >
              <RichMenuBadge icon={PieChart} tone="amber" size="sm" />
            </button>

            <button
              type="button"
              onClick={onOpenRenewalModal}
              title={
                renewalNeedActionCount > 0
                  ? `Trung tâm Gia hạn (${renewalNeedActionCount} thuê bao cần xử lý)`
                  : 'Trung tâm Gia hạn thuê bao'
              }
              aria-label="Trung tâm Gia hạn"
              className="relative w-9 h-9 rounded-lg flex items-center justify-center hover:bg-rose-50 transition cursor-pointer boat-rail-btn"
            >
              <RichMenuBadge
                icon={BellRing}
                tone={renewalNeedActionCount > 0 ? 'rose' : 'amber'}
                size="sm"
              />
              {renewalNeedActionCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-[16px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center tabular-nums z-10 shadow-xs">
                  {renewalNeedActionCount > 99 ? '99+' : renewalNeedActionCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenPayslipModal}
              title="Phiếu lương & Chốt sổ kỳ"
              aria-label="Phiếu lương và Chốt sổ"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-emerald-50 transition cursor-pointer boat-rail-btn"
            >
              <IllustratedEmblem kind="finance" size={26} rounded="md" />
            </button>

            <button
              type="button"
              onClick={onOpenCustomerDirectory}
              title="Danh bạ khách hàng"
              aria-label="Danh bạ khách hàng"
              className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 transition cursor-pointer boat-rail-btn"
            >
              <RichMenuBadge icon={Contact} tone="blue" size="sm" />
            </button>

            {onSelectWorkspaceMenu && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onSelectWorkspaceMenu(
                      workspaceMenu === 'aiAssistant' ? 'records' : 'aiAssistant'
                    )
                  }
                  title="Trợ lý AI — Bóc tách tin nhắn & hợp đồng"
                  aria-label="Trợ lý AI"
                  aria-pressed={workspaceMenu === 'aiAssistant'}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer boat-rail-btn ${
                    workspaceMenu === 'aiAssistant'
                      ? 'bg-indigo-100 border border-indigo-200'
                      : 'hover:bg-indigo-50'
                  }`}
                >
                  <IllustratedEmblem kind="ai" size={26} rounded="md" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectWorkspaceMenu(workspaceMenu === 'quotes' ? 'records' : 'quotes')
                  }
                  title={`Báo giá (${quotesCount})`}
                  aria-label="Báo giá"
                  aria-pressed={workspaceMenu === 'quotes'}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer boat-rail-btn ${
                    workspaceMenu === 'quotes'
                      ? 'bg-blue-50 border border-blue-200'
                      : 'hover:bg-slate-100'
                  }`}
                >
                  <RichMenuBadge icon={ReceiptText} tone="indigo" size="sm" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectWorkspaceMenu(workspaceMenu === 'templates' ? 'records' : 'templates')
                  }
                  title={`Hợp đồng mẫu (${wordTemplatesCount})`}
                  aria-label="Hợp đồng mẫu"
                  aria-pressed={workspaceMenu === 'templates'}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer boat-rail-btn ${
                    workspaceMenu === 'templates'
                      ? 'bg-blue-50 border border-blue-200'
                      : 'hover:bg-slate-100'
                  }`}
                >
                  <IllustratedEmblem kind="contract" size={26} rounded="md" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onSelectWorkspaceMenu(
                      workspaceMenu === 'generatedContracts' ? 'records' : 'generatedContracts'
                    )
                  }
                  title={`Hợp đồng đã tạo (${generatedContractsCount})`}
                  aria-label="Hợp đồng đã tạo"
                  aria-pressed={workspaceMenu === 'generatedContracts'}
                  className={`w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer boat-rail-btn ${
                    workspaceMenu === 'generatedContracts'
                      ? 'bg-blue-50 border border-blue-200'
                      : 'hover:bg-slate-100'
                  }`}
                >
                  <IllustratedEmblem kind="ledger" size={26} rounded="md" />
                </button>
              </>
            )}

            <div className="w-6 h-px bg-slate-200 my-0.5" aria-hidden="true" />

            {onOpenDriveModal && (
              <button
                type="button"
                onClick={onOpenDriveModal}
                title={
                  driveConnected
                    ? 'Google Drive đã kết nối (thư mục VNPT)'
                    : 'Kết nối Google Drive lưu hợp đồng vào thư mục VNPT'
                }
                aria-label="Google Drive VNPT"
                className={`relative w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer boat-rail-btn ${
                  driveConnected
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'text-slate-600 hover:text-[#005aab] hover:bg-slate-100'
                }`}
              >
                <HardDrive className="w-[18px] h-[18px]" />
              </button>
            )}

            <button
              type="button"
              onClick={onExportExcel}
              title="Xuất bảng kê ra Excel"
              aria-label="Xuất Excel"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-[#005aab] hover:bg-slate-100 cursor-pointer boat-rail-btn"
            >
              <Download className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenTrashModal}
              title={
                activeTrashCount > 0
                  ? `Thùng rác (${activeTrashCount} hợp đồng đang lưu)`
                  : 'Thùng rác hợp đồng'
              }
              aria-label="Thùng rác"
              className="relative w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer boat-rail-btn"
            >
              <Trash2 className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onForceCloudSync}
              title={autoSaveStatus === 'saving' ? 'Đang đồng bộ...' : 'Đồng bộ dữ liệu đám mây ngay'}
              aria-label="Đồng bộ đám mây"
              className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-[#005aab] hover:bg-blue-50 cursor-pointer boat-rail-btn"
            >
              <RefreshCw className={`w-[17px] h-[17px] ${autoSaveStatus === 'saving' ? 'animate-spin' : ''}`} />
            </button>
          </>
        )}
      </div>

      {/* Bottom Utility Group */}
      <div className="flex flex-col items-center gap-1.5 pt-2 border-t border-slate-200 w-full shrink-0">
        <button
          type="button"
          onClick={onOpenProfileModal}
          title="Hồ sơ cá nhân"
          aria-label="Hồ sơ cá nhân"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 cursor-pointer boat-rail-btn"
        >
          <IdCard className="w-[18px] h-[18px]" />
        </button>

        <button
          type="button"
          onClick={onLogout}
          title="Đổi tài khoản / Đăng xuất"
          aria-label="Đăng xuất"
          className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-600 hover:bg-rose-50 cursor-pointer boat-rail-btn"
        >
          <LogOut className="w-[18px] h-[18px]" />
        </button>
      </div>
    </aside>
  );
};
