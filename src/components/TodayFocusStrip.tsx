import React, { useMemo } from 'react';
import {
  AlertTriangle,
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

  const todayLabel = useMemo(() => {
    const now = new Date();
    return now.toLocaleDateString('vi-VN', {
      weekday: 'long',
      day: '2-digit',
      month: '2-digit',
    });
  }, []);

  if (collapsed) {
    return (
      <section className="bg-white rounded-lg border border-slate-200 px-3 py-1.5 shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
            <Clock className="w-3.5 h-3.5 text-[#005aab]" />
            <span>Hôm nay cần làm gì?</span>
          </span>
          <span className="text-slate-300">|</span>
          <button
            type="button"
            onClick={onFilterUnbilled}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition tabular-nums ${
              isUnbilledActive
                ? 'bg-amber-600 text-white'
                : stats.unbilledCount > 0
                  ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                  : 'bg-slate-100 text-slate-500'
            }`}
          >
            Chưa XHĐ: {stats.unbilledCount}
          </button>
          <button
            type="button"
            onClick={onOpenRenewalModal}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition tabular-nums ${
              stats.urgentRenewalCount > 0
                ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            Gia hạn gấp: {stats.urgentRenewalCount}
          </button>
          <button
            type="button"
            onClick={onOpenDebtModal}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition tabular-nums ${
              stats.unpaidCount > 0
                ? 'bg-orange-50 text-orange-800 hover:bg-orange-100'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            Công nợ: {stats.unpaidCount} ({formatVND(stats.unpaidAmount)})
          </button>
          {!isAdminUser && pendingChatbotCount > 0 && onOpenChatbotContracts && (
            <button
              type="button"
              onClick={onOpenChatbotContracts}
              className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-[#005aab] text-[11px] font-bold cursor-pointer tabular-nums"
            >
              HĐ ChatBot: {pendingChatbotCount}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="h-6 px-2 rounded bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronDown className="w-3 h-3" />
          <span>Mở rộng</span>
        </button>
      </section>
    );
  }

  return (
    <section
      aria-label="Hôm nay cần làm gì"
      className="bg-white rounded-lg border border-slate-200 shadow-2xs shrink-0 overflow-hidden"
    >
      <div className="px-3 py-1 bg-slate-50/90 border-b border-slate-200/90 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-5 h-5 rounded-md bg-[#005aab]/10 text-[#005aab] inline-flex items-center justify-center shrink-0">
            <Clock className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-extrabold text-slate-900">
            Hôm nay cần làm gì?
          </span>
          <span className="hidden sm:inline text-[11px] text-slate-500 capitalize">
            · {todayLabel}
          </span>
          {stats.totalUrgent === 0 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-bold">
              <CheckCircle2 className="w-3 h-3" />
              <span>Không có tồn đọng gấp</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-bold tabular-nums">
              <AlertTriangle className="w-3 h-3" />
              <span>{stats.totalUrgent} đầu việc ưu tiên</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleCollapse}
          title="Thu gọn thành thanh 1 dòng"
          className="h-6 px-2 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <ChevronUp className="w-3 h-3" />
          <span>Thu gọn</span>
        </button>
      </div>

      <div
        className={`grid grid-cols-1 sm:grid-cols-3 ${
          !isAdminUser && pendingChatbotCount > 0 ? 'xl:grid-cols-4' : ''
        } divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80`}
      >
        {/* 1. Chưa xuất hóa đơn */}
        <button
          type="button"
          onClick={onFilterUnbilled}
          className={`px-3 py-2 text-left flex items-center justify-between gap-2 transition cursor-pointer ${
            isUnbilledActive
              ? 'bg-amber-50/90 ring-1 ring-inset ring-amber-400'
              : 'hover:bg-slate-50/90'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700">
              <FileWarning className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">1. Chưa xuất hóa đơn</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-sm sm:text-base font-extrabold text-slate-900">
                {stats.unbilledCount} HĐ
              </span>
              <span className="text-[11px] font-semibold text-slate-500 truncate">
                {formatVND(stats.unbilledAmount)}
              </span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-bold shrink-0">
            {isUnbilledActive ? 'Bỏ lọc' : 'Lọc ngay'}
          </span>
        </button>

        {/* 2. Sắp hết hạn <= 7 ngày / quá hạn */}
        <button
          type="button"
          onClick={onOpenRenewalModal}
          className="px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-slate-50/90 transition cursor-pointer"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700">
              <BellRing className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">2. Gia hạn gấp (≤ 7 ngày / Quá hạn)</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-sm sm:text-base font-extrabold text-slate-900">
                {stats.urgentRenewalCount} KH
              </span>
              <span className="text-[11px] font-medium text-slate-500 truncate">
                {stats.expiredCount > 0 ? `${stats.expiredCount} quá hạn` : '0 quá hạn'}
                {stats.expiringSoon30Count > 0 ? ` · +${stats.expiringSoon30Count} ≤30ng` : ''}
              </span>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-[10.5px] font-bold shrink-0">
            Mở gia hạn
          </span>
        </button>

        {/* 3. Công nợ cần thu */}
        <div
          className={`px-3 py-2 flex items-center justify-between gap-2 transition ${
            isUnpaidActive ? 'bg-orange-50/90 ring-1 ring-inset ring-orange-400' : 'hover:bg-slate-50/90'
          }`}
        >
          <button
            type="button"
            onClick={onOpenDebtModal}
            className="min-w-0 flex-1 text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-orange-700">
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">3. Công nợ chưa thanh toán</span>
            </div>
            <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
              <span className="text-sm sm:text-base font-extrabold text-slate-900">
                {stats.unpaidCount} HĐ
              </span>
              <span className="text-[11px] font-semibold text-orange-700 truncate">
                {formatVND(stats.unpaidAmount)}
              </span>
            </div>
          </button>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onFilterUnpaid}
              className="px-2 py-0.5 rounded-md bg-white hover:bg-orange-50 border border-orange-200 text-orange-800 text-[10.5px] font-bold cursor-pointer"
            >
              {isUnpaidActive ? 'Bỏ lọc' : 'Lọc'}
            </button>
            <button
              type="button"
              onClick={onOpenDebtModal}
              className="px-2 py-0.5 rounded-md bg-orange-600 hover:bg-orange-700 text-white text-[10.5px] font-bold cursor-pointer"
            >
              Thu nợ
            </button>
          </div>
        </div>

        {/* 4. Optional: Pending ChatBot contracts for sub-accounts */}
        {!isAdminUser && pendingChatbotCount > 0 && onOpenChatbotContracts && (
          <button
            type="button"
            onClick={onOpenChatbotContracts}
            className="px-3 py-2 text-left flex items-center justify-between gap-2 bg-sky-50/50 hover:bg-sky-50 transition cursor-pointer"
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#005aab]">
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">4. Hợp đồng từ ChatBot</span>
              </div>
              <div className="mt-0.5 flex items-baseline gap-2 tabular-nums">
                <span className="text-sm sm:text-base font-extrabold text-[#005aab]">
                  {pendingChatbotCount} yêu cầu
                </span>
                <span className="text-[11px] text-slate-600 truncate">Chờ xử lý</span>
              </div>
            </div>
            <span className="px-2 py-0.5 rounded-md bg-[#005aab] text-white text-[10.5px] font-bold shrink-0">
              Xử lý
            </span>
          </button>
        )}
      </div>
    </section>
  );
};
