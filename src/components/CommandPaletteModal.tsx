import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  CalendarRange,
  Contact,
  Download,
  FileCheck2,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Hash,
  History,
  IdCard,
  Layers,
  LayoutGrid,
  Moon,
  PieChart,
  PlusCircle,
  ReceiptText,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Table2,
  Trophy,
  UserCheck,
  X,
} from 'lucide-react';
import { ContractRecord, DisplayMode, ThemeMode } from '../types';
import {
  computeRecordMetrics,
  formatPeriodLabel,
  formatVND,
  isPeriodLocked,
} from '../utils/formatters';
import { AdminPortalTab } from './LeftSidebarDrawer';

interface CommandItem {
  id: string;
  group: 'Lệnh nhanh' | 'Kỳ lương' | 'Khách hàng & Hợp đồng' | 'Quản trị hệ thống';
  title: string;
  subtitle?: string;
  rightText?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

interface CommandPaletteModalProps {
  open: boolean;
  onClose: () => void;
  isAdminPortalMode: boolean;
  onSelectAdminTab: (tab: AdminPortalTab) => void;
  records: ContractRecord[];
  selectedPeriod: string;
  availablePeriods: string[];
  lockedPeriods: Record<string, boolean>;
  themeMode: ThemeMode;
  displayMode: DisplayMode;
  isChartsVisible: boolean;
  onSelectPeriod: (ym: string) => void;
  onInspectRecord: (rec: ContractRecord) => void;
  onOpenNewRecord: () => void;
  onTriggerQuickInvoiceImport: () => void;
  onOpenDebtModal: () => void;
  onOpenRenewalModal: () => void;
  onOpenPayslipModal: () => void;
  onOpenCustomerDirectory: () => void;
  onOpenQuotesMenu?: () => void;
  quotesCount?: number;
  onOpenTemplatesMenu?: () => void;
  wordTemplatesCount?: number;
  onOpenGeneratedContracts?: () => void;
  generatedContractsCount?: number;
  onOpenDraftInvoice?: () => void;
  draftInvoiceTemplatesCount?: number;
  onOpenAiAssistant?: () => void;
  onOpenContractRegistry?: () => void;
  onToggleDashboardCharts: () => void;
  onToggleDisplayMode: () => void;
  onToggleThemeMode: () => void;
  onExportExcel: () => void;
  onOpenProfileModal: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  open,
  onClose,
  isAdminPortalMode,
  onSelectAdminTab,
  records,
  selectedPeriod,
  availablePeriods,
  lockedPeriods,
  themeMode,
  displayMode,
  isChartsVisible,
  onSelectPeriod,
  onInspectRecord,
  onOpenNewRecord,
  onTriggerQuickInvoiceImport,
  onOpenDebtModal,
  onOpenRenewalModal,
  onOpenPayslipModal,
  onOpenCustomerDirectory,
  onOpenQuotesMenu,
  quotesCount = 0,
  onOpenTemplatesMenu,
  wordTemplatesCount = 0,
  onOpenGeneratedContracts,
  generatedContractsCount = 0,
  onOpenDraftInvoice,
  draftInvoiceTemplatesCount = 0,
  onOpenAiAssistant,
  onOpenContractRegistry,
  onToggleDashboardCharts,
  onToggleDisplayMode,
  onToggleThemeMode,
  onExportExcel,
  onOpenProfileModal,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open]);

  const items = useMemo<CommandItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: CommandItem[] = [];

    if (isAdminPortalMode) {
      const adminCommands: CommandItem[] = [
        {
          id: 'adm:members',
          group: 'Quản trị hệ thống',
          title: 'Tài khoản thành viên',
          subtitle: 'Quản lý nhân viên, phê duyệt và cấp lại mật khẩu',
          icon: <UserCheck className="w-4 h-4 text-[#005aab]" />,
          onSelect: () => onSelectAdminTab('members'),
        },
        {
          id: 'adm:stats',
          group: 'Quản trị hệ thống',
          title: 'Xếp hạng & Hiệu suất đội ngũ',
          subtitle: 'Thống kê doanh số toàn phòng theo kỳ',
          icon: <Trophy className="w-4 h-4 text-amber-600" />,
          onSelect: () => onSelectAdminTab('teamStats'),
        },
        {
          id: 'adm:alerts',
          group: 'Quản trị hệ thống',
          title: 'Cảnh báo Công nợ & Gia hạn toàn đội',
          subtitle: 'Theo dõi hóa đơn tồn đọng và thuê bao sắp hết hạn',
          icon: <AlertTriangle className="w-4 h-4 text-rose-600" />,
          onSelect: () => onSelectAdminTab('teamAlerts'),
        },
        {
          id: 'adm:deleted',
          group: 'Quản trị hệ thống',
          title: 'Khôi phục tài khoản đã xóa (12h)',
          icon: <RotateCcw className="w-4 h-4 text-emerald-600" />,
          onSelect: () => onSelectAdminTab('deleted'),
        },
        {
          id: 'adm:audit',
          group: 'Quản trị hệ thống',
          title: 'Nhật ký thao tác hệ thống',
          icon: <History className="w-4 h-4 text-indigo-600" />,
          onSelect: () => onSelectAdminTab('auditLogs'),
        },
      ];
      adminCommands.forEach((c) => {
        if (
          !q ||
          c.title.toLowerCase().includes(q) ||
          (c.subtitle || '').toLowerCase().includes(q)
        ) {
          list.push(c);
        }
      });
    } else {
      const workspaceCommands: CommandItem[] = [
        {
          id: 'cmd:new',
          group: 'Lệnh nhanh',
          title: 'Thêm Công Việc / Hợp đồng mới',
          subtitle: 'Mở biểu mẫu nhập hợp đồng dịch vụ VNPT',
          icon: <PlusCircle className="w-4 h-4 text-[#005aab]" />,
          onSelect: onOpenNewRecord,
        },
        {
          id: 'cmd:xml',
          group: 'Lệnh nhanh',
          title: 'Đọc nhanh Hóa đơn điện tử (.XML / .PDF)',
          subtitle: 'Tự động trích xuất khách hàng, MST và giá tiền',
          icon: <FileCode2 className="w-4 h-4 text-[#005aab]" />,
          onSelect: onTriggerQuickInvoiceImport,
        },
        {
          id: 'cmd:payslip',
          group: 'Lệnh nhanh',
          title: 'Mở Phiếu lương & Chốt sổ kỳ',
          subtitle: 'Xem chi tiết Lương đơn giá, Hoa hồng và in A4',
          icon: <FileCheck2 className="w-4 h-4 text-emerald-600" />,
          onSelect: onOpenPayslipModal,
        },
        {
          id: 'cmd:debt',
          group: 'Lệnh nhanh',
          title: 'Mở Sổ Công nợ chưa thu',
          subtitle: 'Tổng hợp hóa đơn chờ thanh toán và mã QR thu tiền',
          icon: <PieChart className="w-4 h-4 text-amber-600" />,
          onSelect: onOpenDebtModal,
        },
        {
          id: 'cmd:renewal',
          group: 'Lệnh nhanh',
          title: 'Mở Trung tâm Gia hạn thuê bao',
          subtitle: 'Kiểm tra thuê bao sắp hết hạn hoặc đã quá hạn',
          icon: <BellRing className="w-4 h-4 text-rose-600" />,
          onSelect: onOpenRenewalModal,
        },
        {
          id: 'cmd:directory',
          group: 'Lệnh nhanh',
          title: 'Mở Danh bạ Khách hàng',
          subtitle: 'Tra cứu khách hàng đã lưu và lịch sử hợp đồng',
          icon: <Contact className="w-4 h-4 text-[#005aab]" />,
          onSelect: onOpenCustomerDirectory,
        },
        ...(onOpenQuotesMenu
          ? [
              {
                id: 'cmd:quotesMenu',
                group: 'Lệnh nhanh' as const,
                title: `Mở kho Báo giá mẫu (${quotesCount})`,
                subtitle: 'Xem, tải file báo giá .doc/.docx/.pdf và tạo nhanh công việc',
                icon: <ReceiptText className="w-4 h-4 text-indigo-600" />,
                onSelect: onOpenQuotesMenu,
              },
            ]
          : []),
        ...(onOpenTemplatesMenu
          ? [
              {
                id: 'cmd:templatesMenu',
                group: 'Lệnh nhanh' as const,
                title: `Mở Hợp đồng mẫu theo dịch vụ (${wordTemplatesCount})`,
                subtitle: 'Quản lý mẫu Word mặc định cho từng dịch vụ VNPT và bảng biến trộn',
                icon: <Layers className="w-4 h-4 text-emerald-600" />,
                onSelect: onOpenTemplatesMenu,
              },
            ]
          : []),
        ...(onOpenGeneratedContracts
          ? [
              {
                id: 'cmd:generatedContracts',
                group: 'Lệnh nhanh' as const,
                title: `Mở Hợp đồng đã tạo (${generatedContractsCount})`,
                subtitle: 'Xem và tải lại các file Word đã xuất theo tên yyddmm- tên khách hàng',
                icon: <FolderArchive className="w-4 h-4 text-[#005aab]" />,
                onSelect: onOpenGeneratedContracts,
              },
            ]
          : []),
        ...(onOpenDraftInvoice
          ? [
              {
                id: 'cmd:draftInvoice',
                group: 'Lệnh nhanh' as const,
                title: `Xuất hóa đơn nháp (${draftInvoiceTemplatesCount} mẫu)`,
                subtitle: 'Đưa hóa đơn mẫu lên gắn biến trộn, xuất bản sao Word/PDF giữ nguyên 100% file gốc',
                icon: <FileSpreadsheet className="w-4 h-4 text-emerald-600" />,
                onSelect: onOpenDraftInvoice,
              },
            ]
          : []),
        ...(onOpenAiAssistant
          ? [
              {
                id: 'cmd:aiAssistant',
                group: 'Lệnh nhanh' as const,
                title: 'Trợ lý AI — Nghiệp vụ VNPT toàn diện',
                subtitle: 'Bóc tách Zalo, tạo hợp đồng mẫu từ file bất kỳ, đối soát MST thuế, báo giá, CSKH, KPI',
                icon: <Sparkles className="w-4 h-4 text-indigo-600" />,
                onSelect: onOpenAiAssistant,
              },
            ]
          : []),
        ...(onOpenContractRegistry
          ? [
              {
                id: 'cmd:contractRegistry',
                group: 'Lệnh nhanh' as const,
                title: 'Sổ lưu trữ & Sửa nhanh Mã Hợp Đồng',
                subtitle: 'Xem ngày lập, thông tin HĐ và sửa nhanh mã số hợp đồng đồng bộ toàn hệ thống',
                icon: <Hash className="w-4 h-4 text-[#005aab]" />,
                onSelect: onOpenContractRegistry,
              },
            ]
          : []),
        {
          id: 'cmd:charts',
          group: 'Lệnh nhanh',
          title: isChartsVisible ? 'Ẩn biểu đồ phân tích Dashboard' : 'Hiện biểu đồ phân tích Dashboard',
          icon: <BarChart3 className="w-4 h-4 text-[#005aab]" />,
          onSelect: onToggleDashboardCharts,
        },
        {
          id: 'cmd:viewmode',
          group: 'Lệnh nhanh',
          title:
            displayMode === 'table'
              ? 'Chuyển sang giao diện Thẻ (Card)'
              : 'Chuyển sang giao diện Bảng kê',
          icon:
            displayMode === 'table' ? (
              <LayoutGrid className="w-4 h-4 text-slate-600" />
            ) : (
              <Table2 className="w-4 h-4 text-slate-600" />
            ),
          onSelect: onToggleDisplayMode,
        },
        {
          id: 'cmd:excel',
          group: 'Lệnh nhanh',
          title: 'Xuất bảng kê ra file Excel',
          icon: <Download className="w-4 h-4 text-blue-600" />,
          onSelect: onExportExcel,
        },
      ];

      workspaceCommands.forEach((c) => {
        if (
          !q ||
          c.title.toLowerCase().includes(q) ||
          (c.subtitle || '').toLowerCase().includes(q)
        ) {
          list.push(c);
        }
      });
    }

    // Shared quick utilities
    const sharedCommands: CommandItem[] = [
      {
        id: 'cmd:theme',
        group: 'Lệnh nhanh',
        title:
          themeMode === 'dark'
            ? 'Chuyển sang giao diện Sáng'
            : 'Chuyển sang giao diện Tối',
        icon:
          themeMode === 'dark' ? (
            <Sun className="w-4 h-4 text-amber-500" />
          ) : (
            <Moon className="w-4 h-4 text-[#005aab]" />
          ),
        onSelect: onToggleThemeMode,
      },
      {
        id: 'cmd:profile',
        group: 'Lệnh nhanh',
        title: 'Mở Hồ sơ cá nhân & Chữ ký',
        icon: <IdCard className="w-4 h-4 text-emerald-600" />,
        onSelect: onOpenProfileModal,
      },
    ];
    sharedCommands.forEach((c) => {
      if (!q || c.title.toLowerCase().includes(q)) {
        list.push(c);
      }
    });

    if (!isAdminPortalMode) {
      // Period jumps
      const periodItems: CommandItem[] = [
        {
          id: 'period:ALL',
          group: 'Kỳ lương',
          title: 'Xem tất cả các kỳ lương',
          rightText: selectedPeriod === 'ALL' ? 'Đang chọn' : undefined,
          icon: <CalendarRange className="w-4 h-4 text-[#005aab]" />,
          onSelect: () => onSelectPeriod('ALL'),
        },
        ...availablePeriods.map((ym) => ({
          id: `period:${ym}`,
          group: 'Kỳ lương' as const,
          title: `Chuyển sang Kỳ ${formatPeriodLabel(ym)}`,
          subtitle: isPeriodLocked(ym, lockedPeriods) ? 'Đã chốt sổ' : 'Đang mở chỉnh sửa',
          rightText: selectedPeriod === ym ? 'Đang chọn' : undefined,
          icon: <CalendarRange className="w-4 h-4 text-slate-500" />,
          onSelect: () => onSelectPeriod(ym),
        })),
      ];

      const matchedPeriods = periodItems.filter(
        (p) =>
          !q ||
          p.title.toLowerCase().includes(q) ||
          (p.subtitle || '').toLowerCase().includes(q)
      );
      list.push(...matchedPeriods.slice(0, q ? 5 : 3));

      // Contract & Customer Matches
      const matchedRecords = records
        .filter((rec) => {
          if (!q) return true;
          const haystack = [
            rec.customerName,
            rec.taxId,
            rec.subscriberCode,
            rec.paymentCode,
            rec.invoiceNo,
            rec.packageName,
            rec.service,
            ...(rec.services || []),
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        })
        .slice(0, q ? 8 : 4);

      matchedRecords.forEach((rec) => {
        const m = computeRecordMetrics(rec, selectedPeriod);
        list.push({
          id: `rec:${rec.id}`,
          group: 'Khách hàng & Hợp đồng',
          title: rec.customerName || 'Khách hàng lẻ',
          subtitle: [
            rec.subscriberCode && `TB: ${rec.subscriberCode}`,
            rec.taxId && `MST: ${rec.taxId}`,
            m.statusLabel,
          ]
            .filter(Boolean)
            .join(' · '),
          rightText: formatVND(m.feePreTax),
          icon: <FileText className="w-4 h-4 text-[#005aab]" />,
          onSelect: () => onInspectRecord(rec),
        });
      });
    }

    return list;
  }, [
    query,
    isAdminPortalMode,
    records,
    selectedPeriod,
    availablePeriods,
    lockedPeriods,
    themeMode,
    displayMode,
    isChartsVisible,
    onSelectAdminTab,
    onOpenNewRecord,
    onTriggerQuickInvoiceImport,
    onOpenPayslipModal,
    onOpenDebtModal,
    onOpenRenewalModal,
    onOpenCustomerDirectory,
    onOpenQuotesMenu,
    quotesCount,
    onOpenTemplatesMenu,
    wordTemplatesCount,
    onOpenGeneratedContracts,
    generatedContractsCount,
    onOpenDraftInvoice,
    draftInvoiceTemplatesCount,
    onToggleDashboardCharts,
    onToggleDisplayMode,
    onExportExcel,
    onToggleThemeMode,
    onOpenProfileModal,
    onSelectPeriod,
    onInspectRecord,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          items.length > 0 ? (prev - 1 + items.length) % items.length : 0
        );
        return;
      }
      if (e.key === 'Enter' && items[activeIndex]) {
        e.preventDefault();
        const selected = items[activeIndex];
        onClose();
        selected.onSelect();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, items, activeIndex, onClose]);

  if (!open) return null;

  let runningIndex = 0;
  const groups = Array.from(new Set(items.map((i) => i.group)));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-3 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Tìm nhanh và lệnh tắt"
    >
      <div
        className="animate-modal-backdrop fixed inset-0 bg-slate-950/55 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="animate-modal-dialog relative z-10 w-full max-w-[620px] bg-white rounded-xl border border-slate-200 shadow-2xl overflow-hidden flex flex-col max-h-[76vh]">
        {/* Search Input Header */}
        <div className="px-3.5 py-2.5 border-b border-slate-200 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-[#005aab] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isAdminPortalMode
                ? 'Tìm tab quản trị hoặc tiện ích...'
                : 'Tìm khách hàng, MST, mã TB, kỳ lương hoặc lệnh nhanh...'
            }
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none border-none p-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Xóa từ khóa"
              className="p-1 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 font-mono text-[10px] text-slate-500">
            ESC
          </kbd>
        </div>

        {/* Results List */}
        <div className="flex-1 overflow-y-auto py-2 px-2 space-y-2">
          {items.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-slate-700">
                Không tìm thấy kết quả phù hợp
              </p>
              <p className="text-xs text-slate-500">
                Thử nhập tên khách hàng, mã số thuế, mã thuê bao hoặc tên chức năng.
              </p>
            </div>
          ) : (
            groups.map((group) => {
              const groupItems = items.filter((i) => i.group === group);
              return (
                <div key={group} className="space-y-0.5">
                  <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group}
                  </div>
                  {groupItems.map((item) => {
                    const idx = runningIndex++;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={() => {
                          onClose();
                          item.onSelect();
                        }}
                        className={`w-full px-2.5 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition cursor-pointer ${
                          isActive
                            ? 'bg-blue-50 text-[#005aab]'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div className="w-7 h-7 rounded-md bg-slate-50 border border-slate-200 flex items-center justify-center shrink-0">
                            {item.icon}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-slate-900 truncate">
                              {item.title}
                            </div>
                            {item.subtitle && (
                              <div className="text-[11px] text-slate-500 truncate">
                                {item.subtitle}
                              </div>
                            )}
                          </div>
                        </div>
                        {item.rightText && (
                          <span className="text-[11px] font-semibold text-[#005aab] tabular-nums shrink-0">
                            {item.rightText}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        {/* Footer Hints */}
        <div className="px-3.5 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-[10.5px] text-slate-500">
          <div className="flex items-center gap-3">
            <span>
              <kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                ↑↓
              </kbd>{' '}
              Di chuyển
            </span>
            <span>
              <kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">
                Enter
              </kbd>{' '}
              Chọn
            </span>
          </div>
          <span>Nhấn Ctrl + K mọi lúc để mở</span>
        </div>
      </div>
    </div>
  );
};
