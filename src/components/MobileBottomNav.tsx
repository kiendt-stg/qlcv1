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
      <div className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 px-2.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pointer-events-none">
        <nav
          aria-label="Điều hướng nhanh quản trị trên điện thoại"
          className="pointer-events-auto max-w-md mx-auto rounded-[22px] mobile-bottom-bar px-1.5 py-1.5"
        >
          <div className="grid grid-cols-4 items-center gap-1">
            {adminItems.map((item) => {
              const Icon = item.icon;
              const active = adminActiveTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => onSelectAdminTab(item.id)}
                  className={`min-h-[46px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-bold tracking-tight transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#005aab]/10 text-[#005aab] mobile-nav-active-pill'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Icon className="w-[19px] h-[19px] shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  const isRecordsActive = workspaceMenu === 'records' && !isDebtOpen && !isRenewalOpen;

  return (
    <div className="lg:hidden print:hidden fixed bottom-0 left-0 right-0 z-30 px-2.5 pt-1 pb-[max(0.5rem,env(safe-area-inset-bottom,0px))] pointer-events-none">
      <nav
        aria-label="Thanh tạo nhanh và điều hướng trên điện thoại"
        className="pointer-events-auto max-w-md mx-auto rounded-[22px] mobile-bottom-bar px-1.5 py-1.5"
      >
        <div
          className={`grid items-center gap-0.5 ${
            onQuickCameraScan ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {/* 1. Công việc */}
          <button
            type="button"
            aria-current={isRecordsActive ? 'page' : undefined}
            onClick={onSelectRecords}
            className={`min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold tracking-tight transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
              isRecordsActive
                ? 'bg-[#005aab]/10 text-[#005aab] mobile-nav-active-pill'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <LayoutDashboard className="w-[19px] h-[19px] shrink-0" />
            <span>Công việc</span>
          </button>

          {/* 2. Công nợ */}
          <button
            type="button"
            aria-pressed={isDebtOpen}
            onClick={onOpenDebtModal}
            className={`min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold tracking-tight transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
              isDebtOpen
                ? 'bg-[#005aab]/10 text-[#005aab] mobile-nav-active-pill'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <PieChart className="w-[19px] h-[19px] shrink-0" />
              {unpaidDebtCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-amber-600 text-white text-[9px] font-extrabold leading-none flex items-center justify-center tabular-nums ring-2 ring-white">
                  {unpaidDebtCount > 99 ? '99+' : unpaidDebtCount}
                </span>
              )}
            </span>
            <span>Công nợ</span>
          </button>

          {/* 3. Tạo hợp đồng nhanh (Raised Glass-Dock Center FAB) */}
          <button
            type="button"
            onClick={onOpenNewRecord}
            aria-label="Tạo nhanh hợp đồng mới"
            className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-extrabold tracking-tight text-[#005aab] active:scale-90 transition-transform cursor-pointer whitespace-nowrap"
          >
            <span className="-mt-5 w-11 h-11 rounded-2xl bg-gradient-to-br from-[#006bd6] via-[#005aab] to-[#004488] text-white flex items-center justify-center mobile-fab-ring">
              <Plus className="w-5 h-5 stroke-[2.75]" />
            </span>
            <span className="mt-0.5 leading-none">Tạo HĐ</span>
          </button>

          {/* 4. Quét ĐKKD / CCCD hiện trường */}
          {onQuickCameraScan && (
            <button
              type="button"
              onClick={onQuickCameraScan}
              aria-label="Quét ĐKKD hoặc CCCD bằng camera"
              className="min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold tracking-tight text-emerald-700 hover:bg-emerald-50/70 transition-all active:scale-95 cursor-pointer whitespace-nowrap"
            >
              <span className="w-7 h-6 rounded-lg bg-emerald-500/15 text-emerald-700 flex items-center justify-center">
                <Camera className="w-[17px] h-[17px] shrink-0" />
              </span>
              <span>Quét ĐKKD</span>
            </button>
          )}

          {/* 5. Gia hạn */}
          <button
            type="button"
            aria-pressed={isRenewalOpen}
            onClick={onOpenRenewalModal}
            className={`min-h-[48px] rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[10px] font-bold tracking-tight transition-all active:scale-95 cursor-pointer whitespace-nowrap ${
              isRenewalOpen
                ? 'bg-[#005aab]/10 text-[#005aab] mobile-nav-active-pill'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            <span className="relative inline-flex items-center justify-center">
              <BellRing className="w-[19px] h-[19px] shrink-0" />
              {renewalNeedActionCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-extrabold leading-none flex items-center justify-center tabular-nums ring-2 ring-white">
                  {renewalNeedActionCount > 99 ? '99+' : renewalNeedActionCount}
                </span>
              )}
            </span>
            <span>Gia hạn</span>
          </button>
        </div>
      </nav>
    </div>
  );
};
