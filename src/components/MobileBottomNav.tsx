import React from 'react';
import {
  AlertTriangle,
  BellRing,
  History,
  LayoutDashboard,
  PieChart,
  Plus,
  Trophy,
  UserCheck,
} from 'lucide-react';
import { WorkspaceMenu } from '../types';
import { AdminPortalTab } from './LeftSidebarDrawer';

interface MobileBottomNavProps {
  visible: boolean;
  isAdminPortalMode: boolean;
  adminActiveTab: AdminPortalTab;
  onSelectAdminTab: (tab: AdminPortalTab) => void;
  workspaceMenu: WorkspaceMenu;
  isDebtOpen: boolean;
  isRenewalOpen: boolean;
  unpaidDebtCount: number;
  renewalNeedActionCount: number;
  onSelectRecords: () => void;
  onOpenNewRecord: () => void;
  onOpenDebtModal: () => void;
  onOpenRenewalModal: () => void;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  visible,
  isAdminPortalMode,
  adminActiveTab,
  onSelectAdminTab,
  workspaceMenu,
  isDebtOpen,
  isRenewalOpen,
  unpaidDebtCount,
  renewalNeedActionCount,
  onSelectRecords,
  onOpenNewRecord,
  onOpenDebtModal,
  onOpenRenewalModal,
}) => {
  if (!visible) return null;

  if (isAdminPortalMode) {
    const adminItems: Array<{
      id: AdminPortalTab;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
    }> = [
      { id: 'members', label: 'Nhân viên', icon: UserCheck },
      { id: 'teamStats', label: 'Xếp hạng', icon: Trophy },
      { id: 'teamAlerts', label: 'Cảnh báo', icon: AlertTriangle },
      { id: 'auditLogs', label: 'Nhật ký', icon: History },
    ];

    return (
      <nav
        aria-label="Điều hướng nhanh quản trị trên điện thoại"
        className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 mobile-bottom-bar pb-safe"
      >
        <div className="grid grid-cols-4 items-stretch h-[60px] max-w-xl mx-auto px-1">
          {adminItems.map((item) => {
            const Icon = item.icon;
            const active = adminActiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectAdminTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold tracking-tight transition-transform duration-150 active:scale-[0.96] cursor-pointer whitespace-nowrap ${
                  active ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#005aab]"
                  />
                )}
                <Icon className={`w-5 h-5 shrink-0 ${active ? 'vnpt-tab-pop' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    );
  }

  const isRecordsActive = workspaceMenu === 'records' && !isDebtOpen && !isRenewalOpen;

  return (
    <nav
      aria-label="Thanh điều hướng nhanh trên điện thoại"
      className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 mobile-bottom-bar pb-safe"
    >
      <div className="grid grid-cols-4 items-stretch h-[60px] max-w-xl mx-auto px-1">
        {/* 1. Công việc */}
        <button
          type="button"
          aria-current={isRecordsActive ? 'page' : undefined}
          onClick={onSelectRecords}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold tracking-tight transition-transform duration-150 active:scale-[0.96] cursor-pointer whitespace-nowrap ${
            isRecordsActive ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {isRecordsActive && (
            <span
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#005aab]"
            />
          )}
          <LayoutDashboard className={`w-5 h-5 shrink-0 ${isRecordsActive ? 'vnpt-tab-pop' : ''}`} />
          <span>Công việc</span>
        </button>

        {/* 2. Thêm nhanh */}
        <button
          type="button"
          onClick={onOpenNewRecord}
          aria-label="Thêm nhanh hợp đồng mới"
          className="relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold tracking-tight text-[#005aab] transition-transform duration-150 active:scale-[0.95] cursor-pointer whitespace-nowrap"
        >
          <span className="relative w-9 h-7 rounded-lg btn-primary-vnpt flex items-center justify-center shadow-xs">
            <span aria-hidden="true" className="vnpt-cta-halo" />
            <Plus className="relative z-10 w-4 h-4 stroke-[2.5]" />
          </span>
          <span>Thêm nhanh</span>
        </button>

        {/* 3. Công nợ */}
        <button
          type="button"
          aria-pressed={isDebtOpen}
          onClick={onOpenDebtModal}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold tracking-tight transition-transform duration-150 active:scale-[0.96] cursor-pointer whitespace-nowrap ${
            isDebtOpen ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {isDebtOpen && (
            <span
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#005aab]"
            />
          )}
          <span className="relative inline-flex items-center justify-center">
            <PieChart className={`w-5 h-5 shrink-0 ${isDebtOpen ? 'vnpt-tab-pop' : ''}`} />
            {unpaidDebtCount > 0 && (
              <span className="vnpt-badge-wiggle absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[9px] font-bold leading-none flex items-center justify-center tabular-nums">
                {unpaidDebtCount > 99 ? '99+' : unpaidDebtCount}
              </span>
            )}
          </span>
          <span>Công nợ</span>
        </button>

        {/* 4. Gia hạn */}
        <button
          type="button"
          aria-pressed={isRenewalOpen}
          onClick={onOpenRenewalModal}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-1 text-[10.5px] font-semibold tracking-tight transition-transform duration-150 active:scale-[0.96] cursor-pointer whitespace-nowrap ${
            isRenewalOpen ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {isRenewalOpen && (
            <span
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#005aab]"
            />
          )}
          <span className="relative inline-flex items-center justify-center">
            <BellRing className={`w-5 h-5 shrink-0 ${isRenewalOpen ? 'vnpt-tab-pop' : ''}`} />
            {renewalNeedActionCount > 0 && (
              <span className="vnpt-badge-wiggle absolute -top-1.5 -right-3 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold leading-none flex items-center justify-center tabular-nums">
                {renewalNeedActionCount > 99 ? '99+' : renewalNeedActionCount}
              </span>
            )}
          </span>
          <span>Gia hạn</span>
        </button>
      </div>
    </nav>
  );
};
