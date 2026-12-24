import React, { useMemo } from 'react';
import {
  BellRing,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileWarning,
  Wallet,
} from 'lucide-react';
import { ContractRecord } from '../types';
import { computeRecordMetrics, computeRenewalInfo, formatVND } from '../utils/formatters';

interface TodayFocusStripProps {
  records: ContractRecord[];
  collapsed: boolean;
  onToggleCollapse: () => void;
  activeInvoiceFilter: string;
  activePaymentFilter: string;
  pendingChatbotCount?: number;
  isAdminUser?: boolean;
  onFilterUnbilled: () => void;
  onFilterUnpaid: () => void;
  onOpenDebtModal: () => void;
  onOpenRenewalModal: () => void;
  onOpenChatbotContracts?: () => void;
}

export const TodayFocusStrip: React.FC<TodayFocusStripProps> = ({
  records,
  collapsed,
  onToggleCollapse,
  activeInvoiceFilter,
  activePaymentFilter,
  pendingChatbotCount = 0,
  isAdminUser = false,
  onFilterUnbilled,
  onFilterUnpaid,
  onOpenDebtModal,
  onOpenRenewalModal,
  onOpenChatbotContracts,
}) => {
  const stats = useMemo(() => {
    let unbilledCount = 0;
    let unbilledAmount = 0;
    let unpaidCount = 0;
    let unpaidAmount = 0;
    let expiredCount = 0;
    let expiringSoon7Count = 0;
    let expiringSoon30Count = 0;

    for (const rec of records) {
      const m = computeRecordMetrics(rec, 'ALL');
      if (!rec.invoiceDate) {
        unbilledCount += 1;
        unbilledAmount += m.feeAfterTax;
      } else if (!rec.paymentDate) {
        unpaidCount += 1;
        unpaidAmount += m.feeAfterTax;
      }

      const ren = computeRenewalInfo(rec);
      if (ren.status === 'EXPIRED') {
        expiredCount += 1;
      } else if (ren.daysLeft !== null && ren.daysLeft >= 0 && ren.daysLeft <= 7) {
        expiringSoon7Count += 1;
      } else if (ren.daysLeft !== null && ren.daysLeft > 7 && ren.daysLeft <= 30) {
        expiringSoon30Count += 1;
      }
    }

    const urgentRenewalCount = expiredCount + expiringSoon7Count;
    const totalUrgent =
      unbilledCount +
      unpaidCount +
      urgentRenewalCount +
      (!isAdminUser ? pendingChatbotCount : 0);

    return {
      unbilledCount,
      unbilledAmount,
      unpaidCount,
      unpaidAmount,
      expiredCount,
      expiringSoon7Count,
      expiringSoon30Count,
      urgentRenewalCount,
      totalUrgent,
    };
  }, [records, pendingChatbotCount, isAdminUser]);

  const isUnbilledActive = activeInvoiceFilter === 'UNBILLED';
  const isUnpaidActive = activeInvoiceFilter === 'BILLED' && activePaymentFilter === 'UNPAID';

  // Compact 1-line mode (used when collapsed)
  if (collapsed) {
    return (
      <section
        aria-label="Ưu tiên hôm nay"
        className="studio-surface px-2.5 sm:px-3.5 py-1.5 sm:py-2 shrink-0 flex items-center justify-between gap-2 text-xs"
      >
        <div className="flex items-center gap-x-2.5 sm:gap-x-3 gap-y-1 min-w-0 tabular-nums overflow-x-auto no-scrollbar sm:flex-wrap py-0.5">
          <span className="inline-flex items-center gap-1 font-semibold text-slate-800 whitespace-nowrap shrink-0">
            <Clock className="w-3.5 h-3.5 text-[#005aab]" />
            <span className="hidden sm:inline">Hôm nay</span>
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onFilterUnbilled}
            className={`cursor-pointer whitespace-nowrap shrink-0 py-1 sm:py-0 transition ${
              isUnbilledActive
                ? 'font-bold text-[#005aab] underline underline-offset-4'
                : stats.unbilledCount > 0
                  ? 'text-slate-700 hover:text-[#005aab]'
                  : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Chưa XHĐ: <strong className={stats.unbilledCount > 0 ? 'text-amber-700' : 'text-slate-600'}>{stats.unbilledCount}</strong>
          </button>
          <span className="text-slate-300 shrink-0" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenRenewalModal}
            className={`cursor-pointer whitespace-nowrap shrink-0 py-1 sm:py-0 transition ${
              stats.urgentRenewalCount > 0
                ? 'text-slate-700 hover:text-rose-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Gia hạn: <strong className={stats.urgentRenewalCount > 0 ? 'text-rose-600' : 'text-slate-600'}>{stats.urgentRenewalCount}</strong>
          </button>
          <span className="text-slate-300 shrink-0" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenDebtModal}
            className={`cursor-pointer whitespace-nowrap shrink-0 py-1 sm:py-0 transition ${
              stats.unpaidCount > 0
                ? 'text-slate-700 hover:text-orange-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Công nợ: <strong className={stats.unpaidCount > 0 ? 'text-orange-700' : 'text-slate-600'}>{stats.unpaidCount}</strong>
            {stats.unpaidAmount > 0 && (
              <span className="text-slate-500 ml-1 hidden sm:inline">({formatVND(stats.unpaidAmount)})</span>
            )}
          </button>
          {!isAdminUser && pendingChatbotCount > 0 && onOpenChatbotContracts && (
            <>
              <span className="text-slate-300 shrink-0" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onOpenChatbotContracts}
                className="text-[#005aab] font-semibold hover:underline cursor-pointer whitespace-nowrap shrink-0 py-1 sm:py-0"
              >
                ChatBot: {pendingChatbotCount}
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label="Mở rộng thanh ưu tiên hôm nay"
          className="h-7 sm:h-6 px-2 sm:px-2.5 rounded-lg studio-recessed hover:bg-white text-slate-600 hover:text-slate-900 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <ChevronDown className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
          <span className="hidden sm:inline">Chi tiết</span>
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Ưu tiên hôm nay"
      className="shrink-0"
    >
      <div
        className={`grid grid-cols-3 ${
          !isAdminUser && pendingChatbotCount > 0 ? 'xl:grid-cols-4' : ''
        } gap-1.5 sm:gap-2`}
      >
        {/* Chưa xuất hóa đơn */}
        <button
          type="button"
          onClick={onFilterUnbilled}
          title={isUnbilledActive ? 'Nhấn để bỏ lọc chưa xuất hóa đơn' : 'Nhấn để lọc hợp đồng chưa xuất hóa đơn'}
          className={`studio-kpi-card px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
            isUnbilledActive ? 'studio-kpi-card--active' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 w-full">
            <span className="hidden sm:flex studio-recessed w-8 h-8 rounded-xl items-center justify-center shrink-0">
              <FileWarning className={`w-4 h-4 ${stats.unbilledCount > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] sm:text-[11px] font-medium text-slate-500 truncate flex items-center gap-1">
                <FileWarning className={`w-3 h-3 sm:hidden shrink-0 ${stats.unbilledCount > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
                <span className="sm:hidden truncate">Chưa XHĐ</span>
                <span className="hidden sm:inline truncate">Chưa xuất hóa đơn</span>
              </div>
              <div className="mt-0.5 flex flex-col sm:flex-row sm:items-baseline sm:gap-2 tabular-nums">
                <span className={`text-[14px] sm:text-[15px] font-bold tracking-tight leading-tight ${stats.unbilledCount > 0 ? 'text-slate-900' : 'text-slate-500'}`}>
                  {stats.unbilledCount} HĐ
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                  {formatVND(stats.unbilledAmount)}
                </span>
              </div>
            </div>
          </div>
          {isUnbilledActive && (
            <span className="hidden sm:inline text-[11px] font-semibold text-[#005aab] shrink-0">Đang lọc</span>
          )}
        </button>

        {/* Gia hạn gấp */}
        <button
          type="button"
          onClick={onOpenRenewalModal}
          title="Mở danh sách gia hạn thuê bao"
          className="studio-kpi-card px-2.5 py-2 sm:px-3.5 sm:py-2.5 text-left flex items-center justify-between gap-2 cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0 w-full">
            <span className="hidden sm:flex studio-recessed w-8 h-8 rounded-xl items-center justify-center shrink-0">
              <BellRing className={`w-4 h-4 ${stats.urgentRenewalCount > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] sm:text-[11px] font-medium text-slate-500 truncate flex items-center gap-1">
                <BellRing className={`w-3 h-3 sm:hidden shrink-0 ${stats.urgentRenewalCount > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
                <span className="sm:hidden truncate">Gia hạn ≤7n</span>
                <span className="hidden sm:inline truncate">Gia hạn gấp (≤ 7 ngày)</span>
              </div>
              <div className="mt-0.5 flex flex-col sm:flex-row sm:items-baseline sm:gap-2 tabular-nums">
                <span className={`text-[14px] sm:text-[15px] font-bold tracking-tight leading-tight ${stats.urgentRenewalCount > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                  {stats.urgentRenewalCount} KH
                </span>
                <span className="text-[10px] sm:text-[11px] text-slate-500 truncate">
                  {stats.expiredCount > 0 ? `${stats.expiredCount} quá hạn` : 'Ổn định'}
                  {stats.expiringSoon30Count > 0 ? ` · +${stats.expiringSoon30Count}` : ''}
                </span>
              </div>
            </div>
          </div>
          {stats.totalUrgent === 0 && (
            <CheckCircle2 className="hidden sm:block w-4 h-4 text-emerald-500 shrink-0" />
          )}
        </button>

        {/* Công nợ chưa thanh toán */}
        <div
          className={`studio-kpi-card px-2.5 py-2 sm:px-3.5 sm:py-2.5 flex items-center justify-between gap-1.5 sm:gap-2 ${
            isUnpaidActive ? 'studio-kpi-card--active' : ''
          }`}
        >
          <button
            type="button"
            onClick={onOpenDebtModal}
            title="Mở bảng theo dõi công nợ"
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
          >
            <span className="hidden sm:flex studio-recessed w-8 h-8 rounded-xl items-center justify-center shrink-0">
              <Wallet className={`w-4 h-4 ${stats.unpaidCount > 0 ? 'text-orange-600' : 'text-slate-400'}`} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[10.5px] sm:text-[11px] font-medium text-slate-500 truncate flex items-center gap-1">
                <Wallet className={`w-3 h-3 sm:hidden shrink-0 ${stats.unpaidCount > 0 ? 'text-orange-600' : 'text-slate-400'}`} />
                <span className="sm:hidden truncate">Công nợ</span>
                <span className="hidden sm:inline truncate">Công nợ chưa thu</span>
              </div>
              <div className="mt-0.5 flex flex-col sm:flex-row sm:items-baseline sm:gap-2 tabular-nums">
                <span className={`text-[14px] sm:text-[15px] font-bold tracking-tight leading-tight ${stats.unpaidCount > 0 ? 'text-slate-900' : 'text-slate-500'}`}>
                  {stats.unpaidCount} HĐ
                </span>
                <span className={`text-[10px] sm:text-[11px] font-medium truncate ${stats.unpaidCount > 0 ? 'text-orange-700' : 'text-slate-500'}`}>
                  {formatVND(stats.unpaidAmount)}
                </span>
              </div>
            </div>
          </button>

          <div className="flex flex-col sm:flex-row items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onFilterUnpaid}
              className={`hidden sm:inline-flex items-center justify-center h-7 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition ${
                isUnpaidActive
                  ? 'bg-[#005aab] text-white border-[#005aab] shadow-xs'
                  : 'studio-recessed hover:bg-white text-slate-700'
              }`}
            >
              {isUnpaidActive ? 'Bỏ lọc' : 'Lọc'}
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Thu gọn thành 1 dòng"
              aria-label="Thu gọn thanh ưu tiên hôm nay"
              className="h-6 w-6 sm:h-7 sm:w-7 rounded-lg hover:bg-slate-200/70 text-slate-400 hover:text-slate-700 inline-flex items-center justify-center cursor-pointer"
            >
              <ChevronUp className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Optional: Pending ChatBot contracts for sub-accounts */}
        {!isAdminUser && pendingChatbotCount > 0 && onOpenChatbotContracts && (
          <button
            type="button"
            onClick={onOpenChatbotContracts}
            className="col-span-3 xl:col-span-1 studio-kpi-card px-3 py-2 sm:px-3.5 sm:py-2.5 text-left flex items-center gap-2.5 cursor-pointer"
          >
            <span className="studio-recessed w-7 h-7 sm:w-8 sm:h-8 rounded-xl flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4 text-[#005aab]" />
            </span>
            <div className="min-w-0 flex items-center sm:block gap-2">
              <div className="text-[11px] font-semibold text-[#005aab] truncate">
                Hợp đồng từ ChatBot
              </div>
              <div className="sm:mt-0.5 flex items-baseline gap-2 tabular-nums">
                <span className="text-[13px] sm:text-[15px] font-bold text-[#005aab]">
                  {pendingChatbotCount} yêu cầu
                </span>
                <span className="text-[11px] text-slate-500 truncate">Chờ xử lý</span>
              </div>
            </div>
          </button>
        )}
      </div>
    </section>
  );
};
