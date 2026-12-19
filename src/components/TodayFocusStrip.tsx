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
        className="bg-white rounded-lg border border-slate-200 px-3 py-1.5 shrink-0 flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 tabular-nums">
          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-[#005aab]" />
            <span>Hôm nay</span>
          </span>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onFilterUnbilled}
            className={`cursor-pointer whitespace-nowrap transition ${
              isUnbilledActive
                ? 'font-bold text-[#005aab] underline underline-offset-4'
                : stats.unbilledCount > 0
                  ? 'text-slate-700 hover:text-[#005aab]'
                  : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Chưa XHĐ: <strong className={stats.unbilledCount > 0 ? 'text-amber-700' : 'text-slate-600'}>{stats.unbilledCount}</strong>
          </button>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenRenewalModal}
            className={`cursor-pointer whitespace-nowrap transition ${
              stats.urgentRenewalCount > 0
                ? 'text-slate-700 hover:text-rose-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Gia hạn gấp: <strong className={stats.urgentRenewalCount > 0 ? 'text-rose-600' : 'text-slate-600'}>{stats.urgentRenewalCount}</strong>
          </button>
          <span className="text-slate-300" aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenDebtModal}
            className={`cursor-pointer whitespace-nowrap transition ${
              stats.unpaidCount > 0
                ? 'text-slate-700 hover:text-orange-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            Công nợ: <strong className={stats.unpaidCount > 0 ? 'text-orange-700' : 'text-slate-600'}>{stats.unpaidCount}</strong>
            {stats.unpaidAmount > 0 && (
              <span className="text-slate-500 ml-1">({formatVND(stats.unpaidAmount)})</span>
            )}
          </button>
          {!isAdminUser && pendingChatbotCount > 0 && onOpenChatbotContracts && (
            <>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onOpenChatbotContracts}
                className="text-[#005aab] font-semibold hover:underline cursor-pointer whitespace-nowrap"
              >
                ChatBot: {pendingChatbotCount}
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          className="h-6 px-2 rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-800 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
        >
          <ChevronDown className="w-3 h-3" />
          <span className="hidden sm:inline">Chi tiết</span>
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Ưu tiên hôm nay"
      className="bg-white rounded-lg border border-slate-200 shrink-0 overflow-hidden"
    >
      <div
        className={`grid grid-cols-1 sm:grid-cols-3 ${
          !isAdminUser && pendingChatbotCount > 0 ? 'xl:grid-cols-4' : ''
        } divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80`}
      >
        {/* Chưa xuất hóa đơn */}
        <button
          type="button"
          onClick={onFilterUnbilled}
          title={isUnbilledActive ? 'Nhấn để bỏ lọc chưa xuất hóa đơn' : 'Nhấn để lọc hợp đồng chưa xuất hóa đơn'}
          className={`px-3.5 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
            isUnbilledActive
              ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300'
              : 'hover:bg-slate-50/80'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <FileWarning className={`w-3.5 h-3.5 shrink-0 ${stats.unbilledCount > 0 ? 'text-amber-600' : 'text-slate-400'}`} />
              <span className="truncate">Chưa xuất hóa đơn</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
              <span className={`text-sm font-bold ${stats.unbilledCount > 0 ? 'text-slate-900' : 'text-slate-500'}`}>
                {stats.unbilledCount} HĐ
              </span>
              <span className="text-[11px] text-slate-500 truncate">
                {formatVND(stats.unbilledAmount)}
              </span>
            </div>
          </div>
          {isUnbilledActive && (
            <span className="text-[11px] font-semibold text-[#005aab] shrink-0">Đang lọc</span>
          )}
        </button>

        {/* Gia hạn gấp */}
        <button
          type="button"
          onClick={onOpenRenewalModal}
          title="Mở danh sách gia hạn thuê bao"
          className="px-3.5 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50/80 transition cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <BellRing className={`w-3.5 h-3.5 shrink-0 ${stats.urgentRenewalCount > 0 ? 'text-rose-600' : 'text-slate-400'}`} />
              <span className="truncate">Gia hạn gấp (≤ 7 ngày)</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
              <span className={`text-sm font-bold ${stats.urgentRenewalCount > 0 ? 'text-rose-700' : 'text-slate-500'}`}>
                {stats.urgentRenewalCount} KH
              </span>
              <span className="text-[11px] text-slate-500 truncate">
                {stats.expiredCount > 0 ? `${stats.expiredCount} quá hạn` : 'Không quá hạn'}
                {stats.expiringSoon30Count > 0 ? ` · +${stats.expiringSoon30Count} ≤30ng` : ''}
              </span>
            </div>
          </div>
          {stats.totalUrgent === 0 && (
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          )}
        </button>

        {/* Công nợ chưa thanh toán */}
        <div
          className={`px-3.5 py-2 flex items-center justify-between gap-2 transition ${
            isUnpaidActive ? 'bg-blue-50/70 ring-1 ring-inset ring-blue-300' : 'hover:bg-slate-50/80'
          }`}
        >
          <button
            type="button"
            onClick={onOpenDebtModal}
            title="Mở bảng theo dõi công nợ"
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
              <Wallet className={`w-3.5 h-3.5 shrink-0 ${stats.unpaidCount > 0 ? 'text-orange-600' : 'text-slate-400'}`} />
              <span className="truncate">Công nợ chưa thu</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
              <span className={`text-sm font-bold ${stats.unpaidCount > 0 ? 'text-slate-900' : 'text-slate-500'}`}>
                {stats.unpaidCount} HĐ
              </span>
              <span className={`text-[11px] font-medium truncate ${stats.unpaidCount > 0 ? 'text-orange-700' : 'text-slate-500'}`}>
                {formatVND(stats.unpaidAmount)}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onFilterUnpaid}
              className={`h-6 px-2 rounded-md border text-[11px] font-medium cursor-pointer transition ${
                isUnpaidActive
                  ? 'bg-[#005aab] text-white border-[#005aab]'
                  : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-600'
              }`}
            >
              {isUnpaidActive ? 'Bỏ lọc' : 'Lọc'}
            </button>
            <button
              type="button"
              onClick={onToggleCollapse}
              title="Thu gọn thành 1 dòng"
              aria-label="Thu gọn thanh ưu tiên hôm nay"
              className="h-6 w-6 rounded-md hover:bg-slate-100 text-slate-400 hover:text-slate-700 inline-flex items-center justify-center cursor-pointer"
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
            className="px-3.5 py-2 text-left flex items-center justify-between gap-2 bg-sky-50/40 hover:bg-sky-50 transition cursor-pointer"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#005aab]">
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Hợp đồng từ ChatBot</span>
              </div>
              <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                <span className="text-sm font-bold text-[#005aab]">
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
