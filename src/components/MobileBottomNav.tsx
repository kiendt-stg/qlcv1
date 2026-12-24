import React from 'react';
import {
  AlertTriangle,
  BellRing,
  Camera,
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
  onQuickCameraScan?: () => void;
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
  onQuickCameraScan,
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
        <div className="grid grid-cols-4 items-stretch h-[56px] max-w-xl mx-auto px-1">
          {adminItems.map((item) => {
            const Icon = item.icon;
            const active = adminActiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onSelectAdminTab(item.id)}
                className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold tracking-tight active:scale-[0.97] cursor-pointer whitespace-nowrap ${
                  active ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                {active && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2.5px] rounded-b-full bg-[#005aab]"
                  />
                )}
                <Icon className="w-5 h-5 shrink-0" />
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
      aria-label="Thanh tạo nhanh và điều hướng trên điện thoại"
      className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 mobile-bottom-bar pb-safe"
    >
      <div
        className={`grid items-stretch h-[58px] max-w-xl mx-auto px-1.5 ${
          onQuickCameraScan ? 'grid-cols-5' : 'grid-cols-4'
        }`}
      >
        {/* 1. Công việc */}
        <button
          type="button"
          aria-current={isRecordsActive ? 'page' : undefined}
          onClick={onSelectRecords}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-tight active:scale-[0.97] cursor-pointer whitespace-nowrap ${
            isRecordsActive ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {isRecordsActive && (
            <span
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-[#005aab]"
            />
          )}
          <LayoutDashboard className="w-[19px] h-[19px] shrink-0" />
          <span>Công việc</span>
        </button>

        {/* 2. Công nợ */}
        <button
          type="button"
          aria-pressed={isDebtOpen}
          onClick={onOpenDebtModal}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-tight active:scale-[0.97] cursor-pointer whitespace-nowrap ${
            isDebtOpen ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {isDebtOpen && (
            <span
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-[#005aab]"
            />
          )}
          <span className="relative inline-flex items-center justify-center">
            <PieChart className="w-[19px] h-[19px] shrink-0" />
            {unpaidDebtCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[9px] font-bold leading-none flex items-center justify-center tabular-nums">
                {unpaidDebtCount > 99 ? '99+' : unpaidDebtCount}
              </span>
            )}
          </span>
          <span>Công nợ</span>
        </button>

        {/* 3. Tạo hợp đồng nhanh (Primary Center CTA) */}
        <button
          type="button"
          onClick={onOpenNewRecord}
          aria-label="Tạo nhanh hợp đồng mới"
          className="relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold tracking-tight text-[#005aab] active:scale-[0.96] cursor-pointer whitespace-nowrap"
        >
          <span className="w-10 h-7 rounded-lg bg-[#005aab] text-white flex items-center justify-center shadow-xs">
            <Plus className="w-4 h-4 stroke-[2.5]" />
          </span>
          <span>Tạo HĐ</span>
        </button>

        {/* 4. Quét ĐKKD / CCCD hiện trường */}
        {onQuickCameraScan && (
          <button
            type="button"
            onClick={onQuickCameraScan}
            aria-label="Quét ĐKKD hoặc CCCD bằng camera"
            className="relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-tight text-emerald-700 hover:text-emerald-800 active:scale-[0.97] cursor-pointer whitespace-nowrap"
          >
            <span className="w-8 h-7 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <Camera className="w-4 h-4 shrink-0" />
            </span>
            <span>Quét ĐKKD</span>
          </button>
        )}

        {/* 5. Gia hạn */}
        <button
          type="button"
          aria-pressed={isRenewalOpen}
          onClick={onOpenRenewalModal}
          className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold tracking-tight active:scale-[0.97] cursor-pointer whitespace-nowrap ${
            isRenewalOpen ? 'text-[#005aab]' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          {isRenewalOpen && (
            <span
              aria-hidden="true"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] rounded-b-full bg-[#005aab]"
            />
          )}
          <span className="relative inline-flex items-center justify-center">
            <BellRing className="w-[19px] h-[19px] shrink-0" />
            {renewalNeedActionCount > 0 && (
              <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold leading-none flex items-center justify-center tabular-nums">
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
