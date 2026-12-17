import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BellRing,
  Building2,
  Check,
  ClipboardCheck,
  Layers,
  Pencil,
  PieChart,
  RotateCcw,
  Target,
  TrendingDown,
  TrendingUp,
  X,
} from 'lucide-react';
import { safeStorage } from '../services/storage';
import { ContractRecord } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatCompactMoney,
  formatPeriodLabel,
  formatVND,
  getTodayISODate,
  getYearMonth,
  parseRecordServices,
  parseTargetMoneyInput,
} from '../utils/formatters';
import { dashBarEventProps } from '../utils/dashboardEffects';

export type StatusBucketKey = 'PAID' | 'BILLED_UNPAID' | 'UNBILLED';
export type RenewalBucketKey = 'EXPIRED' | 'EXPIRING_60' | 'ACTIVE';
type ChartViewTab = 'FINANCE' | 'OPERATIONS' | 'INSIGHTS' | 'ALL';

const CHART_TAB_STORAGE_KEY = 'vnpt_dashboard_chart_tab_v1';

interface WorkspaceDashboardChartsProps {
  username?: string;
  records: ContractRecord[];
  filteredRecords: ContractRecord[];
  selectedPeriod: string;
  filterService: string;
  filterInvoiceStatus: string;
  filterPaymentStatus: string;
  filterRenewalStatus: string;
  filterDocStatus: string;
  filterKeyword: string;
  onSelectPeriod: (ym: string) => void;
  onSelectService: (service: string) => void;
  onSelectStatusBucket: (bucket: StatusBucketKey) => void;
  onSelectRenewalBucket: (bucket: RenewalBucketKey) => void;
  onSelectDocStatus: (docStatus: string) => void;
  onFilterByCustomerKeyword: (kw: string) => void;
  onOpenRenewalModal: () => void;
  onOpenDebtModal?: () => void;
  onResetAllFilters?: () => void;
  onHideCharts?: () => void;
  monthlyTarget?: number;
  onUpdateMonthlyTarget?: (val: number) => void;
}

const SERVICE_BAR_COLORS = [
  'bg-[#005aab]',
  'bg-sky-600',
  'bg-emerald-600',
  'bg-indigo-500',
];

export const WorkspaceDashboardCharts: React.FC<WorkspaceDashboardChartsProps> = ({
  username,
  records,
  filteredRecords,
  selectedPeriod,
  filterService,
  filterInvoiceStatus,
  filterPaymentStatus,
  filterRenewalStatus,
  filterDocStatus,
  filterKeyword,
  onSelectPeriod,
  onSelectService,
  onSelectStatusBucket,
  onSelectRenewalBucket,
  onSelectDocStatus,
  onFilterByCustomerKeyword,
  onOpenRenewalModal,
  onOpenDebtModal,
  onResetAllFilters,
  onHideCharts,
  monthlyTarget: controlledTarget,
  onUpdateMonthlyTarget,
}) => {
  const [chartTab, setChartTab] = useState<ChartViewTab>(() => {
    const saved = safeStorage.getItem(CHART_TAB_STORAGE_KEY);
    return saved === 'OPERATIONS' || saved === 'INSIGHTS' || saved === 'ALL'
      ? saved
      : 'FINANCE';
  });
  const [flashedTileKey, setFlashedTileKey] = useState<string | null>(null);
  const [hoveredPeriodYm, setHoveredPeriodYm] = useState<string | null>(null);
  const [editingTarget, setEditingTarget] = useState(false);
  const [targetDraft, setTargetDraft] = useState('');
  const flashTimerRef = useRef<number | null>(null);

  const triggerTileFlash = (key: string) => {
    if (flashTimerRef.current) window.clearTimeout(flashTimerRef.current);
    setFlashedTileKey(key);
    flashTimerRef.current = window.setTimeout(() => setFlashedTileKey(null), 290);
  };

  const handleTabChange = (next: ChartViewTab) => {
    setChartTab(next);
    safeStorage.setItem(CHART_TAB_STORAGE_KEY, next);
  };

  // 1. Last 6 active months trend
  const monthlyTrend = useMemo(() => {
    const monthsSet = new Set<string>();
    records.forEach((rec) => {
      const cm = getYearMonth(rec.contractDate);
      const im = getYearMonth(rec.invoiceDate);
      const pm = getYearMonth(rec.paymentDate);
      if (cm) monthsSet.add(cm);
      if (im) monthsSet.add(im);
      if (pm) monthsSet.add(pm);
    });

    if (monthsSet.size === 0) {
      monthsSet.add(getTodayISODate().slice(0, 7));
    }

    const sortedAsc = Array.from(monthsSet).sort();
    let windowMonths = sortedAsc.slice(-6);
    if (
      selectedPeriod !== 'ALL' &&
      !windowMonths.includes(selectedPeriod) &&
      monthsSet.has(selectedPeriod)
    ) {
      windowMonths = [...windowMonths.slice(0, 5), selectedPeriod].sort();
    }

    const computeMonthTotals = (ym: string) => {
      let revenuePreTax = 0;
      let netIncome = 0;
      let count = 0;
      records.forEach((rec) => {
        const m = computeRecordMetrics(rec, ym);
        // Chỉ tính doanh thu khi thuê bao đã xuất hóa đơn trong kỳ
        if (m.hasInvoiceDate && m.invoiceMonth === ym) {
          revenuePreTax += m.feePreTax;
        }
        netIncome += m.netIncomeAmount;
        if (
          m.contractMonth === ym ||
          (m.hasInvoiceDate && m.invoiceMonth === ym) ||
          (m.isPaid && m.paymentMonth === ym)
        ) {
          count += 1;
        }
      });
      return { revenuePreTax, netIncome, count };
    };

    const points = windowMonths.map((ym) => {
      const { revenuePreTax, netIncome, count } = computeMonthTotals(ym);
      const sortedIdx = sortedAsc.indexOf(ym);
      const prevYm = sortedIdx > 0 ? sortedAsc[sortedIdx - 1] : null;
      const prevTotals = prevYm ? computeMonthTotals(prevYm) : null;
      const momDeltaPct =
        prevTotals && prevTotals.revenuePreTax > 0
          ? Math.round(
              ((revenuePreTax - prevTotals.revenuePreTax) / prevTotals.revenuePreTax) * 100
            )
          : null;

      const [yearStr, monthStr] = ym.split('-');
      return {
        ym,
        shortLabel: `T${Number(monthStr)}`,
        yearShort: yearStr.slice(-2),
        fullLabel: formatPeriodLabel(ym),
        revenuePreTax,
        netIncome,
        count,
        momDeltaPct,
        prevFullLabel: prevYm ? formatPeriodLabel(prevYm) : null,
      };
    });

    const maxVal = points.reduce(
      (max, p) => Math.max(max, p.revenuePreTax, p.netIncome),
      0
    );

    return { points, maxVal };
  }, [records, selectedPeriod]);

  // 2. Invoice & Payment breakdown
  const statusSummary = useMemo(() => {
    let paidAmt = 0;
    let paidCount = 0;
    let billedUnpaidAmt = 0;
    let billedUnpaidCount = 0;
    let unbilledAmt = 0;
    let unbilledCount = 0;

    filteredRecords.forEach((rec) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      if (m.hasInvoiceDate) {
        if (m.isPaid) {
          paidAmt += m.feeAfterTax;
          paidCount += 1;
        } else {
          billedUnpaidAmt += m.feeAfterTax;
          billedUnpaidCount += 1;
        }
      } else {
        unbilledAmt += m.feeAfterTax;
        unbilledCount += 1;
      }
    });

    // Tổng doanh thu sau thuế chỉ tính trên các thuê bao đã xuất hóa đơn
    const billedTotalAfterTax = paidAmt + billedUnpaidAmt;
    const billedTotalCount = paidCount + billedUnpaidCount;
    const pct = (val: number) =>
      billedTotalAfterTax > 0 ? Math.round((val / billedTotalAfterTax) * 1000) / 10 : 0;

    return {
      totalAfterTax: billedTotalAfterTax,
      totalCount: billedTotalCount,
      paid: { amount: paidAmt, count: paidCount, pct: pct(paidAmt) },
      billedUnpaid: {
        amount: billedUnpaidAmt,
        count: billedUnpaidCount,
        pct: pct(billedUnpaidAmt),
      },
      unbilled: { amount: unbilledAmt, count: unbilledCount, pct: 0 },
    };
  }, [filteredRecords, selectedPeriod]);

  // 3. Top VNPT Services Revenue Share (top 3 compact)
  const serviceShare = useMemo(() => {
    const map = new Map<string, { service: string; count: number; revenuePreTax: number }>();
    let totalPreTax = 0;

    filteredRecords.forEach((rec) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      if (!m.hasInvoiceDate) return;
      totalPreTax += m.feePreTax;
      const svcs = parseRecordServices(rec);
      const list = svcs.length > 0 ? svcs : ['Chưa phân loại dịch vụ'];
      const splitShare = m.feePreTax / list.length;

      list.forEach((svc) => {
        const prev = map.get(svc) || { service: svc, count: 0, revenuePreTax: 0 };
        prev.count += 1;
        prev.revenuePreTax += splitShare;
        map.set(svc, prev);
      });
    });

    const sorted = Array.from(map.values())
      .map((item) => ({
        ...item,
        revenuePreTax: Math.round(item.revenuePreTax),
        pct: totalPreTax > 0 ? Math.round((item.revenuePreTax / totalPreTax) * 1000) / 10 : 0,
      }))
      .sort((a, b) => {
        if (b.revenuePreTax !== a.revenuePreTax) return b.revenuePreTax - a.revenuePreTax;
        return b.count - a.count;
      });

    const topItems = sorted.slice(0, 3);
    const maxRevenue = topItems.reduce((m, x) => Math.max(m, x.revenuePreTax), 0);
    const otherCount = sorted.length > 3 ? sorted.length - 3 : 0;

    return {
      items: topItems,
      maxRevenue,
      otherCount,
    };
  }, [filteredRecords, selectedPeriod]);

  // 4. Renewal Lifecycle Breakdown
  const renewalBreakdown = useMemo(() => {
    let expired = 0;
    let expiring60 = 0;
    let active = 0;
    let noCycle = 0;

    filteredRecords.forEach((rec) => {
      const info = computeRenewalInfo(rec);
      if (info.status === 'EXPIRED') expired += 1;
      else if (info.status === 'EXPIRING_60') expiring60 += 1;
      else if (info.status === 'ACTIVE') active += 1;
      else noCycle += 1;
    });

    const withCycleTotal = expired + expiring60 + active;
    const pct = (c: number) =>
      withCycleTotal > 0 ? Math.round((c / withCycleTotal) * 1000) / 10 : 0;

    return {
      expired: { count: expired, pct: pct(expired) },
      expiring60: { count: expiring60, pct: pct(expiring60) },
      active: { count: active, pct: pct(active) },
      noCycle,
      withCycleTotal,
    };
  }, [filteredRecords]);

  // 5. Top 3 Customers
  const topCustomers = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; taxId: string; filterToken: string; count: number; revenuePreTax: number }
    >();

    filteredRecords.forEach((rec) => {
      const m = computeRecordMetrics(rec, selectedPeriod);
      if (!m.hasInvoiceDate) return;
      const taxId = String(rec.taxId || '').trim();
      const name = String(rec.customerName || '').trim() || 'Khách hàng lẻ';
      const key = taxId ? `tax:${taxId.toLowerCase()}` : `name:${name.toLowerCase()}`;
      const filterToken = taxId || name;
      const prev = map.get(key) || {
        key,
        name,
        taxId,
        filterToken,
        count: 0,
        revenuePreTax: 0,
      };
      prev.count += 1;
      prev.revenuePreTax += m.feePreTax;
      if (name && name.length > prev.name.length) prev.name = name;
      map.set(key, prev);
    });

    const list = Array.from(map.values())
      .sort((a, b) => {
        if (b.revenuePreTax !== a.revenuePreTax) return b.revenuePreTax - a.revenuePreTax;
        return b.count - a.count;
      })
      .slice(0, 3);
    const maxRev = list[0]?.revenuePreTax || 0;
    return { list, maxRev };
  }, [filteredRecords, selectedPeriod]);

  // 6. Document Status + Payroll & Equipment Breakdown + Insights metrics
  const insightsSummary = useMemo(() => {
    const docMap = new Map<string, number>();
    let unitSalary = 0;
    let commission = 0;
    let equipQty = 0;
    let equipFeePreTax = 0;
    let serviceOnlyPreTax = 0;
    let totalPreTax = 0;
    let billedCount = 0;
    let incompleteDocCount = 0;
    let agedReceivableCount = 0;
    let agedReceivableAmt = 0;
    let cycle12 = 0;
    let cycle24 = 0;
    let cycle36Plus = 0;
    let cycleNone = 0;

    const nowMs = Date.now();

    filteredRecords.forEach((rec) => {
      const status = (rec.docStatus || 'Đủ hồ sơ').trim() || 'Đủ hồ sơ';
      docMap.set(status, (docMap.get(status) || 0) + 1);
      if (status !== 'Đủ hồ sơ' && status !== 'Đã bàn giao') {
        incompleteDocCount += 1;
      }

      const m = computeRecordMetrics(rec, selectedPeriod);
      unitSalary += m.unitSalaryAmount;
      commission += m.commissionAmount;
      equipQty += m.equipQty;
      if (m.hasInvoiceDate) {
        billedCount += 1;
        equipFeePreTax += m.equipFeePreTax;
        serviceOnlyPreTax += m.feePreTax;
        totalPreTax += m.feePreTax + m.equipFeePreTax;
      }

      if (m.hasInvoiceDate && !m.isPaid && rec.invoiceDate) {
        const invMs = new Date(`${rec.invoiceDate}T00:00:00`).getTime();
        if (!Number.isNaN(invMs) && (nowMs - invMs) / 86400000 >= 15) {
          agedReceivableCount += 1;
          agedReceivableAmt += m.feeAfterTax;
        }
      }

      const months = Number(rec.cycleMonths || 0);
      if (!Number.isFinite(months) || months <= 0) cycleNone += 1;
      else if (months <= 12) cycle12 += 1;
      else if (months <= 24) cycle24 += 1;
      else cycle36Plus += 1;
    });

    const docItems = Array.from(docMap.entries())
      .map(([status, count]) => ({
        status,
        count,
        pct:
          filteredRecords.length > 0
            ? Math.round((count / filteredRecords.length) * 100)
            : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const avgTicket = billedCount > 0 ? Math.round(totalPreTax / billedCount) : 0;

    // Month-over-month delta using monthlyTrend points
    const pts = monthlyTrend.points;
    const focusIdx =
      selectedPeriod !== 'ALL'
        ? pts.findIndex((p) => p.ym === selectedPeriod)
        : pts.length - 1;
    const curPt = focusIdx >= 0 ? pts[focusIdx] : undefined;
    const prevPt = focusIdx > 0 ? pts[focusIdx - 1] : undefined;
    const momDeltaPct =
      curPt && prevPt && prevPt.revenuePreTax > 0
        ? Math.round(((curPt.revenuePreTax - prevPt.revenuePreTax) / prevPt.revenuePreTax) * 100)
        : null;

    const targetRaw = Number(
      safeStorage.getItem(`vnpt_rev_target_v1_${username || 'default'}`)
    );
    const monthlyTarget =
      typeof controlledTarget === 'number' && controlledTarget > 0
        ? controlledTarget
        : Number.isFinite(targetRaw) && targetRaw > 0
          ? targetRaw
          : 30_000_000;
    const targetPct =
      monthlyTarget > 0 ? Math.min(999, Math.round((serviceOnlyPreTax / monthlyTarget) * 100)) : 0;

    const servicePct =
      totalPreTax > 0 ? Math.round((serviceOnlyPreTax / totalPreTax) * 100) : 0;
    const equipPct = totalPreTax > 0 ? Math.max(0, 100 - servicePct) : 0;

    return {
      docItems,
      unitSalary,
      commission,
      equipQty,
      equipFeePreTax,
      serviceOnlyPreTax,
      totalPreTax,
      avgTicket,
      curPt,
      prevPt,
      momDeltaPct,
      monthlyTarget,
      targetPct,
      servicePct,
      equipPct,
      incompleteDocCount,
      agedReceivableCount,
      agedReceivableAmt,
      cycles: [
        { label: '≤ 12 tháng', count: cycle12, bar: 'bg-[#005aab]' },
        { label: '13–24 tháng', count: cycle24, bar: 'bg-sky-600' },
        { label: '≥ 36 tháng', count: cycle36Plus, bar: 'bg-emerald-600' },
        { label: 'Không chu kỳ', count: cycleNone, bar: 'bg-slate-400' },
      ],
    };
  }, [filteredRecords, selectedPeriod, monthlyTrend.points, username, controlledTarget]);

  const hoveredPoint = hoveredPeriodYm
    ? monthlyTrend.points.find((p) => p.ym === hoveredPeriodYm) || null
    : null;

  const handleSaveTarget = (overrideVal?: number) => {
    const parsed = overrideVal ?? parseTargetMoneyInput(targetDraft);
    if (parsed && Number.isFinite(parsed) && parsed > 0) {
      safeStorage.setItem(`vnpt_rev_target_v1_${username || 'default'}`, String(parsed));
      if (onUpdateMonthlyTarget) onUpdateMonthlyTarget(parsed);
    }
    setEditingTarget(false);
  };

  const activeBucket: StatusBucketKey | null =
    filterPaymentStatus === 'PAID' && filterInvoiceStatus === 'ALL'
      ? 'PAID'
      : filterInvoiceStatus === 'BILLED' && filterPaymentStatus === 'UNPAID'
        ? 'BILLED_UNPAID'
        : filterInvoiceStatus === 'UNBILLED' && filterPaymentStatus === 'ALL'
          ? 'UNBILLED'
          : null;

  const hasAnyFilter =
    selectedPeriod !== 'ALL' ||
    filterService !== 'ALL' ||
    filterInvoiceStatus !== 'ALL' ||
    filterPaymentStatus !== 'ALL' ||
    filterRenewalStatus !== 'ALL' ||
    filterDocStatus !== 'ALL' ||
    filterKeyword.trim() !== '';

  const showFinanceRow = chartTab === 'FINANCE' || chartTab === 'ALL';
  const showOperationsRow = chartTab === 'OPERATIONS' || chartTab === 'ALL';
  const showInsightsRow = chartTab === 'INSIGHTS' || chartTab === 'ALL';

  return (
    <div className="border-t border-slate-200 bg-white">
      {/* SLIM MODE BAR */}
      <div
        {...dashBarEventProps}
        className="boat-dashboard-bar px-3 py-1 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2"
      >
        <span aria-hidden="true" className="dash-bar-fx">
          <span className="dash-bar-sheen" />
        </span>
        <div className="inline-flex items-center p-0.5 rounded-md bg-slate-200/70 gap-0.5 overflow-x-auto max-w-full">
          {(
            [
              { id: 'FINANCE' as ChartViewTab, label: 'Dòng tiền & DV' },
              { id: 'OPERATIONS' as ChartViewTab, label: 'Gia hạn & Hồ sơ' },
              { id: 'INSIGHTS' as ChartViewTab, label: 'Tăng trưởng & Cảnh báo' },
              { id: 'ALL' as ChartViewTab, label: 'Tất cả (9)' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              data-active={chartTab === tab.id}
              onClick={() => handleTabChange(tab.id)}
              className={`boat-nav-link px-2 py-0.5 text-[10px] font-semibold rounded cursor-pointer whitespace-nowrap ${
                chartTab === tab.id
                  ? 'bg-white text-[#005aab] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-slate-500 tabular-nums">
          <button
            type="button"
            onClick={() => handleTabChange(chartTab === 'INSIGHTS' ? 'FINANCE' : 'INSIGHTS')}
            title={`Tiến độ chỉ tiêu doanh thu dịch vụ: ${formatVND(insightsSummary.serviceOnlyPreTax)} / ${formatVND(insightsSummary.monthlyTarget)} (Nhấn để mở bảng Chỉ tiêu)`}
            className="hidden sm:inline-flex items-center gap-1 hover:text-[#005aab] transition cursor-pointer"
          >
            <span>Mục tiêu:</span>
            <strong
              className={
                insightsSummary.targetPct >= 100 ? 'text-emerald-700' : 'text-[#005aab]'
              }
            >
              {insightsSummary.targetPct}%
            </strong>
          </button>
          <span className="hidden sm:inline">
            Thu tiền:{' '}
            <strong className="text-emerald-700">
              {Math.round(statusSummary.paid.pct)}%
            </strong>
          </span>
          <span className="hidden md:inline">
            TB/HĐ:{' '}
            <strong className="text-[#005aab]">
              {formatCompactMoney(insightsSummary.avgTicket)}
            </strong>
          </span>
          <span className="hidden lg:inline">
            ĐG+HH:{' '}
            <strong className="text-emerald-700">
              {formatCompactMoney(insightsSummary.unitSalary + insightsSummary.commission)}
            </strong>
          </span>
          <span className="hidden xl:inline">
            Thiết bị ({insightsSummary.equipQty}):{' '}
            <strong className="text-slate-800">
              {formatCompactMoney(insightsSummary.equipFeePreTax)}
            </strong>
          </span>
          {statusSummary.billedUnpaid.count + statusSummary.unbilled.count > 0 && (
            <button
              type="button"
              onClick={() => {
                if (onOpenDebtModal) onOpenDebtModal();
                else onSelectStatusBucket('BILLED_UNPAID');
              }}
              className="inline-flex items-center gap-1 text-amber-700 hover:underline font-semibold cursor-pointer"
              title="Mở sổ công nợ & đối soát"
            >
              <span>
                Chưa thu: {statusSummary.billedUnpaid.count + statusSummary.unbilled.count} HĐ
              </span>
            </button>
          )}
          {renewalBreakdown.expired.count + renewalBreakdown.expiring60.count > 0 && (
            <button
              type="button"
              onClick={onOpenRenewalModal}
              className="inline-flex items-center gap-1 text-rose-700 hover:underline font-semibold cursor-pointer"
              title="Mở danh sách thuê bao hết hạn / sắp hết hạn"
            >
              <span>
                Gia hạn: {renewalBreakdown.expired.count + renewalBreakdown.expiring60.count} TB
              </span>
            </button>
          )}
          {hasAnyFilter && onResetAllFilters && (
            <button
              type="button"
              onClick={onResetAllFilters}
              className="inline-flex items-center gap-0.5 text-[#005aab] hover:underline font-semibold cursor-pointer"
            >
              <RotateCcw className="w-2.5 h-2.5" />
              <span>Bỏ lọc</span>
            </button>
          )}
          {onHideCharts && (
            <button
              type="button"
              onClick={onHideCharts}
              title="Ẩn bảng biểu đồ trực quan"
              className="inline-flex items-center gap-0.5 text-slate-500 hover:text-slate-800 font-medium cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span className="hidden sm:inline">Ẩn</span>
            </button>
          )}
        </div>
      </div>

      {/* ROW 1: TREND, COLLECTION PROGRESS, TOP SERVICES */}
      {showFinanceRow && (
        <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* PANEL 1: 6-MONTH REVENUE & INCOME TREND */}
          <div className="relative px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BarChart3 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Xu hướng 6 kỳ
                </h3>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-medium text-slate-600 shrink-0">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[2px] bg-[#005aab] inline-block" />
                  <span>DT</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2 h-2 rounded-[2px] bg-emerald-600 inline-block" />
                  <span>TN</span>
                </span>
                {selectedPeriod !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onSelectPeriod('ALL')}
                    title="Xem tất cả các kỳ"
                    className="inline-flex items-center gap-0.5 text-[#005aab] hover:underline font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Tất cả</span>
                  </button>
                )}
              </div>
            </div>

            {hoveredPoint && (
              <div
                role="status"
                className="pointer-events-none absolute left-3 right-3 -top-2 -translate-y-full z-30 rounded-lg bg-slate-900 text-white px-3 py-2 shadow-xl border border-slate-700 text-[11px] tabular-nums"
              >
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-slate-700/80">
                  <span className="font-bold text-sky-300">
                    Tháng {hoveredPoint.fullLabel} · {hoveredPoint.count} HĐ
                  </span>
                  {hoveredPoint.momDeltaPct !== null && (
                    <span
                      className={`inline-flex items-center gap-0.5 font-bold ${
                        hoveredPoint.momDeltaPct >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {hoveredPoint.momDeltaPct >= 0 ? (
                        <TrendingUp className="w-3 h-3" />
                      ) : (
                        <TrendingDown className="w-3 h-3" />
                      )}
                      <span>
                        {hoveredPoint.momDeltaPct >= 0 ? '+' : ''}
                        {hoveredPoint.momDeltaPct}% vs T{hoveredPoint.prevFullLabel}
                      </span>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="text-slate-400 block text-[10px]">DT trước thuế</span>
                    <span className="font-bold text-white">
                      {formatVND(hoveredPoint.revenuePreTax)}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[10px]">Thực nhận</span>
                    <span className="font-bold text-emerald-400">
                      {formatVND(hoveredPoint.netIncome)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div>
              <div className="grid grid-cols-6 gap-1 items-end h-[64px] border-b border-slate-200 pb-1">
                {monthlyTrend.points.map((pt) => {
                  const isSelected = selectedPeriod === pt.ym;
                  const revPct =
                    monthlyTrend.maxVal > 0
                      ? Math.max(
                          pt.revenuePreTax > 0 ? 8 : 3,
                          Math.round((pt.revenuePreTax / monthlyTrend.maxVal) * 100)
                        )
                      : 3;
                  const incPct =
                    monthlyTrend.maxVal > 0
                      ? Math.max(
                          pt.netIncome > 0 ? 8 : 3,
                          Math.round((pt.netIncome / monthlyTrend.maxVal) * 100)
                        )
                      : 3;

                  return (
                    <button
                      key={pt.ym}
                      type="button"
                      onMouseEnter={() => setHoveredPeriodYm(pt.ym)}
                      onMouseLeave={() =>
                        setHoveredPeriodYm((cur) => (cur === pt.ym ? null : cur))
                      }
                      onFocus={() => setHoveredPeriodYm(pt.ym)}
                      onBlur={() =>
                        setHoveredPeriodYm((cur) => (cur === pt.ym ? null : cur))
                      }
                      onClick={() => {
                        triggerTileFlash(`period:${pt.ym}`);
                        onSelectPeriod(isSelected ? 'ALL' : pt.ym);
                      }}
                      className={`group h-full flex flex-col justify-end items-center rounded px-0.5 pt-0.5 cursor-pointer interactive-tile ${
                        isSelected
                          ? 'bg-blue-50 ring-1 ring-inset ring-blue-300'
                          : 'hover:bg-slate-50'
                      } ${flashedTileKey === `period:${pt.ym}` ? 'tile-click-flash' : ''}`}
                    >
                      <span className="text-[9px] font-semibold text-slate-500 tabular-nums leading-none mb-0.5 truncate max-w-full transition-colors group-hover:text-[#005aab]">
                        {pt.revenuePreTax > 0 ? formatCompactMoney(pt.revenuePreTax) : '0'}
                      </span>
                      <div className="w-full flex-1 flex items-end justify-center gap-0.5 min-h-0">
                        <div
                          className={`w-2 sm:w-2.5 rounded-t-[2px] origin-bottom transition-all duration-200 group-hover:brightness-110 group-active:scale-y-95 ${
                            pt.revenuePreTax > 0 ? 'bg-[#005aab]' : 'bg-slate-200'
                          }`}
                          style={{ height: `${revPct}%` }}
                        />
                        <div
                          className={`w-2 sm:w-2.5 rounded-t-[2px] origin-bottom transition-all duration-200 group-hover:brightness-110 group-active:scale-y-95 ${
                            pt.netIncome > 0 ? 'bg-emerald-600' : 'bg-slate-200'
                          }`}
                          style={{ height: `${incPct}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-6 gap-1 pt-0.5 text-center tabular-nums">
                {monthlyTrend.points.map((pt) => {
                  const isSelected = selectedPeriod === pt.ym;
                  return (
                    <button
                      key={`${pt.ym}_lbl`}
                      type="button"
                      onClick={() => onSelectPeriod(isSelected ? 'ALL' : pt.ym)}
                      className={`text-[9.5px] leading-tight rounded transition cursor-pointer ${
                        isSelected
                          ? 'font-bold text-[#005aab]'
                          : 'font-medium text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <span>{pt.shortLabel}</span>
                      <span className="text-slate-400">/{pt.yearShort}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* PANEL 2: INVOICE & COLLECTION PROGRESS */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <PieChart className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Hóa đơn &amp; Thu tiền
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0 tabular-nums">
                {activeBucket && (
                  <button
                    type="button"
                    onClick={() => onSelectStatusBucket(activeBucket)}
                    className="text-[10px] font-semibold text-[#005aab] hover:underline cursor-pointer"
                  >
                    Bỏ lọc
                  </button>
                )}
                <span className="text-[11px] font-bold text-emerald-700">
                  {statusSummary.paid.pct}% đã thu
                </span>
              </div>
            </div>

            <div>
              <div
                className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden flex"
                aria-label="Thanh tiến độ xuất hóa đơn và thu tiền"
              >
                {statusSummary.paid.pct > 0 && (
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${statusSummary.paid.pct}%` }}
                  />
                )}
                {statusSummary.billedUnpaid.pct > 0 && (
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${statusSummary.billedUnpaid.pct}%` }}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums mt-0.5">
                <span>Đã xuất HĐ ({statusSummary.totalCount} HĐ)</span>
                <span className="font-semibold text-slate-700">
                  {formatVND(statusSummary.totalAfterTax)}
                </span>
              </div>
            </div>

            <div className="space-y-0.5 text-[11px] tabular-nums">
              {(
                [
                  {
                    key: 'PAID' as StatusBucketKey,
                    label: 'Đã thanh toán',
                    swatch: 'bg-emerald-600',
                    valClass: 'text-emerald-700',
                    data: statusSummary.paid,
                  },
                  {
                    key: 'BILLED_UNPAID' as StatusBucketKey,
                    label: 'Công nợ · Đã xuất HĐ',
                    swatch: 'bg-amber-500',
                    valClass: 'text-amber-700',
                    data: statusSummary.billedUnpaid,
                  },
                  {
                    key: 'UNBILLED' as StatusBucketKey,
                    label: 'Chưa xuất HĐ (chưa tính DT)',
                    swatch: 'bg-rose-500',
                    valClass: 'text-rose-700',
                    data: statusSummary.unbilled,
                  },
                ] as const
              ).map((row) => {
                const isSelected = activeBucket === row.key;
                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => {
                      triggerTileFlash(`status:${row.key}`);
                      onSelectStatusBucket(row.key);
                    }}
                    title="Nhấn để lọc nhanh bảng theo trạng thái này"
                    className={`w-full flex items-center justify-between gap-2 px-1.5 py-0.5 rounded border text-left cursor-pointer interactive-tile ${
                      isSelected
                        ? 'bg-blue-50 border-blue-200 font-semibold'
                        : 'border-transparent hover:bg-slate-50 hover:border-slate-200/70'
                    } ${flashedTileKey === `status:${row.key}` ? 'tile-click-flash' : ''}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-[2px] shrink-0 ${row.swatch}`} />
                      <span className="text-slate-700 truncate">{row.label}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        ({row.data.count})
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className={`font-semibold ${row.valClass}`}>
                        {formatVND(row.data.amount)}
                      </span>
                      <span className="text-[10px] text-slate-500 w-8 text-right">
                        {row.key === 'UNBILLED' ? '—' : `${row.data.pct}%`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PANEL 3: TOP SERVICES REVENUE SHARE */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Layers className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Dịch vụ chủ lực
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[10px]">
                {filterService !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onSelectService('ALL')}
                    className="font-semibold text-[#005aab] hover:underline cursor-pointer"
                  >
                    Hiện tất cả
                  </button>
                )}
                {serviceShare.otherCount > 0 && (
                  <span className="text-slate-500 font-medium">
                    +{serviceShare.otherCount} DV khác
                  </span>
                )}
              </div>
            </div>

            {serviceShare.items.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-3 text-xs text-slate-400">
                Chưa có dữ liệu dịch vụ.
              </div>
            ) : (
              <div className="space-y-1 tabular-nums">
                {serviceShare.items.map((item, idx) => {
                  const barColor = SERVICE_BAR_COLORS[idx] || SERVICE_BAR_COLORS[3];
                  const barWidth =
                    serviceShare.maxRevenue > 0
                      ? Math.max(4, Math.round((item.revenuePreTax / serviceShare.maxRevenue) * 100))
                      : 0;
                  const isSelected = filterService === item.service;

                  return (
                    <button
                      key={item.service}
                      type="button"
                      onClick={() => {
                        triggerTileFlash(`svc:${item.service}`);
                        onSelectService(isSelected ? 'ALL' : item.service);
                      }}
                      title={`${item.service} • ${item.count} lượt HĐ • ${formatVND(
                        item.revenuePreTax
                      )} (${item.pct}%)`}
                      className={`w-full text-left px-1.5 py-0.5 rounded border cursor-pointer interactive-tile ${
                        isSelected
                          ? 'bg-blue-50 border-blue-200'
                          : 'border-transparent hover:bg-slate-50 hover:border-slate-200/70'
                      } ${flashedTileKey === `svc:${item.service}` ? 'tile-click-flash' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-800 truncate min-w-0">
                          {item.service}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-slate-500">{item.count} HĐ</span>
                          <span className="font-semibold text-slate-900">
                            {formatVND(item.revenuePreTax)}
                          </span>
                          <span className="text-[10px] text-slate-500 w-8 text-right">
                            {item.pct}%
                          </span>
                        </span>
                      </div>
                      <div className="mt-0.5 w-full h-1 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${barColor}`}
                          style={{ width: `${barWidth}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ROW 2: RENEWAL LIFECYCLE, TOP CUSTOMERS, DOC STATUS */}
      {showOperationsRow && (
        <div
          className={`${
            showFinanceRow ? 'border-t border-slate-200' : ''
          } grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200`}
        >
          {/* PANEL 4: RENEWAL LIFECYCLE */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <BellRing className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Gia hạn thuê bao
                </h3>
              </div>
              <div className="flex items-center gap-2 shrink-0 text-[10px]">
                {filterRenewalStatus !== 'ALL' && (
                  <button
                    type="button"
                    onClick={() => onSelectRenewalBucket(filterRenewalStatus as RenewalBucketKey)}
                    className="font-semibold text-[#005aab] hover:underline cursor-pointer"
                  >
                    Bỏ lọc
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenRenewalModal}
                  className="font-semibold text-[#005aab] hover:underline cursor-pointer"
                >
                  Nhắc gia hạn →
                </button>
              </div>
            </div>

            <div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden flex">
                {renewalBreakdown.active.pct > 0 && (
                  <div
                    className="h-full bg-emerald-600 transition-all"
                    style={{ width: `${renewalBreakdown.active.pct}%` }}
                  />
                )}
                {renewalBreakdown.expiring60.pct > 0 && (
                  <div
                    className="h-full bg-amber-500 transition-all"
                    style={{ width: `${renewalBreakdown.expiring60.pct}%` }}
                  />
                )}
                {renewalBreakdown.expired.pct > 0 && (
                  <div
                    className="h-full bg-rose-500 transition-all"
                    style={{ width: `${renewalBreakdown.expired.pct}%` }}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 tabular-nums mt-0.5">
                <span>{renewalBreakdown.withCycleTotal} HĐ có chu kỳ</span>
                {renewalBreakdown.noCycle > 0 && (
                  <span>{renewalBreakdown.noCycle} không thời hạn</span>
                )}
              </div>
            </div>

            <div className="space-y-0.5 text-[11px] tabular-nums">
              {(
                [
                  {
                    key: 'EXPIRED' as RenewalBucketKey,
                    label: 'Đã hết hạn',
                    swatch: 'bg-rose-500',
                    valClass: 'text-rose-700',
                    data: renewalBreakdown.expired,
                  },
                  {
                    key: 'EXPIRING_60' as RenewalBucketKey,
                    label: 'Sắp hết hạn (≤ 60 ngày)',
                    swatch: 'bg-amber-500',
                    valClass: 'text-amber-700',
                    data: renewalBreakdown.expiring60,
                  },
                  {
                    key: 'ACTIVE' as RenewalBucketKey,
                    label: 'Còn hạn dài (> 60 ngày)',
                    swatch: 'bg-emerald-600',
                    valClass: 'text-emerald-700',
                    data: renewalBreakdown.active,
                  },
                ] as const
              ).map((row) => {
                const isSelected = filterRenewalStatus === row.key;
                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={() => {
                      triggerTileFlash(`ren:${row.key}`);
                      onSelectRenewalBucket(row.key);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-1.5 py-0.5 rounded border text-left cursor-pointer interactive-tile ${
                      isSelected
                        ? 'bg-blue-50 border-blue-200 font-semibold'
                        : 'border-transparent hover:bg-slate-50 hover:border-slate-200/70'
                    } ${flashedTileKey === `ren:${row.key}` ? 'tile-click-flash' : ''}`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <span className={`w-2 h-2 rounded-[2px] shrink-0 ${row.swatch}`} />
                      <span className="text-slate-700 truncate">{row.label}</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      <span className={`font-semibold ${row.valClass}`}>{row.data.count} HĐ</span>
                      <span className="text-[10px] text-slate-500 w-8 text-right">
                        {row.data.pct}%
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* PANEL 5: TOP CUSTOMERS */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Building2 className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Top khách hàng doanh số
                </h3>
              </div>
              {filterKeyword.trim() && (
                <button
                  type="button"
                  onClick={() => onFilterByCustomerKeyword('')}
                  className="text-[10px] font-semibold text-[#005aab] hover:underline cursor-pointer shrink-0"
                >
                  Xóa lọc KH
                </button>
              )}
            </div>

            {topCustomers.list.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-3 text-xs text-slate-400">
                Chưa có dữ liệu khách hàng.
              </div>
            ) : (
              <div className="space-y-1 tabular-nums">
                {topCustomers.list.map((cust) => {
                  const w =
                    topCustomers.maxRev > 0
                      ? Math.max(4, Math.round((cust.revenuePreTax / topCustomers.maxRev) * 100))
                      : 0;
                  const isMatched =
                    filterKeyword.trim().toLowerCase() === cust.filterToken.toLowerCase();
                  return (
                    <button
                      key={cust.key}
                      type="button"
                      onClick={() => {
                        triggerTileFlash(`cust:${cust.key}`);
                        onFilterByCustomerKeyword(isMatched ? '' : cust.filterToken);
                      }}
                      title={`${cust.name}${cust.taxId ? ` (MST: ${cust.taxId})` : ''} • ${cust.count} HĐ • ${formatVND(cust.revenuePreTax)}`}
                      className={`w-full text-left px-1.5 py-0.5 rounded border cursor-pointer interactive-tile ${
                        isMatched
                          ? 'bg-blue-50 border-blue-200'
                          : 'border-transparent hover:bg-slate-50 hover:border-slate-200/70'
                      } ${flashedTileKey === `cust:${cust.key}` ? 'tile-click-flash' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium text-slate-800 truncate min-w-0">
                          {cust.name}
                        </span>
                        <span className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-slate-500">{cust.count} HĐ</span>
                          <span className="font-semibold text-[#005aab]">
                            {formatVND(cust.revenuePreTax)}
                          </span>
                        </span>
                      </div>
                      <div className="mt-0.5 w-full h-1 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#005aab] transition-all"
                          style={{ width: `${w}%` }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* PANEL 6: DOCUMENT STATUS & PAYROLL SPLIT */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Tình trạng hồ sơ
                </h3>
              </div>
              {filterDocStatus !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => onSelectDocStatus('ALL')}
                  className="text-[10px] font-semibold text-[#005aab] hover:underline cursor-pointer shrink-0"
                >
                  Hiện tất cả
                </button>
              )}
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600 border-b border-slate-100 pb-1 tabular-nums">
              <span className="truncate">
                ĐG+HH:{' '}
                <strong className="text-emerald-700">
                  {formatVND(insightsSummary.unitSalary + insightsSummary.commission)}
                </strong>
              </span>
              <span className="shrink-0">
                TB ({insightsSummary.equipQty}):{' '}
                <strong className="text-slate-800">
                  {formatVND(insightsSummary.equipFeePreTax)}
                </strong>
              </span>
            </div>

            <div className="space-y-0.5 text-[11px] tabular-nums">
              {insightsSummary.docItems.length === 0 ? (
                <div className="py-2 text-center text-xs text-slate-400">
                  Chưa có dữ liệu hồ sơ.
                </div>
              ) : (
                insightsSummary.docItems.map((item) => {
                  const isSelected = filterDocStatus === item.status;
                  const isDone =
                    item.status === 'Đủ hồ sơ' || item.status === 'Đã bàn giao';
                  return (
                    <button
                      key={item.status}
                      type="button"
                      onClick={() => {
                        triggerTileFlash(`doc:${item.status}`);
                        onSelectDocStatus(isSelected ? 'ALL' : item.status);
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-1.5 py-0.5 rounded border text-left cursor-pointer interactive-tile ${
                        isSelected
                          ? 'bg-blue-50 border-blue-200 font-semibold'
                          : 'border-transparent hover:bg-slate-50 hover:border-slate-200/70'
                      } ${flashedTileKey === `doc:${item.status}` ? 'tile-click-flash' : ''}`}
                    >
                      <span className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-[2px] shrink-0 ${
                            isDone ? 'bg-emerald-600' : 'bg-amber-500'
                          }`}
                        />
                        <span className="text-slate-700 truncate">{item.status}</span>
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0">
                        <span className="font-semibold text-slate-900">{item.count} HĐ</span>
                        <span className="text-[10px] text-slate-500 w-7 text-right">
                          {item.pct}%
                        </span>
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* ROW 3: GROWTH, CYCLE/SOURCE MIX, ACTION QUEUE */}
      {showInsightsRow && (
        <div
          className={`${
            showFinanceRow || showOperationsRow ? 'border-t border-slate-200' : ''
          } grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200`}
        >
          {/* PANEL 7: MOM GROWTH & MONTHLY TARGET */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Target className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Tăng trưởng &amp; Chỉ tiêu kỳ
                </h3>
              </div>
              {insightsSummary.momDeltaPct !== null && (
                <span
                  className={`inline-flex items-center gap-0.5 text-[10px] font-bold shrink-0 ${
                    insightsSummary.momDeltaPct >= 0 ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {insightsSummary.momDeltaPct >= 0 ? (
                    <TrendingUp className="w-3 h-3" />
                  ) : (
                    <TrendingDown className="w-3 h-3" />
                  )}
                  <span>
                    {insightsSummary.momDeltaPct >= 0 ? '+' : ''}
                    {insightsSummary.momDeltaPct}% vs kỳ trước
                  </span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">
                <div className="text-[10px] text-slate-500">
                  {insightsSummary.curPt
                    ? `Kỳ T${insightsSummary.curPt.fullLabel}`
                    : 'Tổng kỳ lọc'}
                </div>
                <div className="font-bold text-[#005aab] truncate">
                  {formatVND(
                    insightsSummary.curPt
                      ? insightsSummary.curPt.revenuePreTax
                      : insightsSummary.totalPreTax
                  )}
                </div>
              </div>
              <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">
                <div className="text-[10px] text-slate-500">Giá trị TB / HĐ</div>
                <div className="font-bold text-slate-900 truncate">
                  {formatVND(insightsSummary.avgTicket)}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-600">
                {!editingTarget ? (
                  <button
                    type="button"
                    onClick={() => {
                      setTargetDraft(String(insightsSummary.monthlyTarget));
                      setEditingTarget(true);
                    }}
                    title="Nhấn để chỉnh sửa chỉ tiêu tháng"
                    className="inline-flex items-center gap-1 hover:text-[#005aab] cursor-pointer"
                  >
                    <span>
                      Tiến độ mục tiêu ({formatCompactMoney(insightsSummary.monthlyTarget)})
                    </span>
                    <Pencil className="w-2.5 h-2.5 text-slate-400" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={targetDraft}
                      onChange={(e) => setTargetDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleSaveTarget();
                        if (e.key === 'Escape') setEditingTarget(false);
                      }}
                      placeholder="VD: 50tr hoặc 50000000"
                      className="w-28 h-5 px-1.5 rounded border border-slate-300 text-[10px] font-semibold"
                      autoFocus
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveTarget()}
                      title="Lưu chỉ tiêu"
                      className="h-5 px-1.5 rounded bg-[#005aab] text-white inline-flex items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer"
                    >
                      <Check className="w-2.5 h-2.5" />
                      <span>Lưu</span>
                    </button>
                  </div>
                )}
                <span
                  className={`font-bold ${
                    insightsSummary.targetPct >= 100 ? 'text-emerald-700' : 'text-[#005aab]'
                  }`}
                >
                  {insightsSummary.targetPct}%
                </span>
              </div>
              {editingTarget && (
                <div className="flex items-center gap-1 flex-wrap">
                  {[20_000_000, 30_000_000, 50_000_000, 80_000_000, 100_000_000].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => handleSaveTarget(preset)}
                      className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold cursor-pointer ${
                        insightsSummary.monthlyTarget === preset
                          ? 'bg-[#005aab] text-white border-[#005aab]'
                          : 'bg-slate-50 hover:bg-blue-50 text-slate-700 border-slate-200'
                      }`}
                    >
                      {preset / 1_000_000}tr
                    </button>
                  ))}
                </div>
              )}
              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    insightsSummary.targetPct >= 100 ? 'bg-emerald-600' : 'bg-[#005aab]'
                  }`}
                  style={{ width: `${Math.min(100, insightsSummary.targetPct)}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[9.5px] text-slate-500">
                <span>
                  {insightsSummary.serviceOnlyPreTax >= insightsSummary.monthlyTarget ? (
                    <span className="font-semibold text-emerald-700">
                      Vượt +{formatCompactMoney(insightsSummary.serviceOnlyPreTax - insightsSummary.monthlyTarget)}
                    </span>
                  ) : (
                    <span>
                      Còn thiếu{' '}
                      <strong className="text-slate-700">
                        {formatCompactMoney(insightsSummary.monthlyTarget - insightsSummary.serviceOnlyPreTax)}
                      </strong>
                    </span>
                  )}
                </span>
                {insightsSummary.serviceOnlyPreTax < insightsSummary.monthlyTarget &&
                  insightsSummary.avgTicket > 0 && (
                    <span>
                      ~{Math.ceil((insightsSummary.monthlyTarget - insightsSummary.serviceOnlyPreTax) / insightsSummary.avgTicket)} HĐ nữa
                    </span>
                  )}
              </div>
            </div>
          </div>

          {/* PANEL 8: SOURCE SPLIT (SERVICE VS EQUIPMENT) & DURATION MIX */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Layers className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Cơ cấu Nguồn thu &amp; Thời hạn
                </h3>
              </div>
              <span className="text-[10px] text-slate-500 shrink-0">
                DV {insightsSummary.servicePct}% · TB {insightsSummary.equipPct}%
              </span>
            </div>

            <div>
              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden flex">
                {insightsSummary.servicePct > 0 && (
                  <div
                    className="h-full bg-[#005aab] transition-all"
                    style={{ width: `${insightsSummary.servicePct}%` }}
                    title={`Phí dịch vụ: ${formatVND(insightsSummary.serviceOnlyPreTax)}`}
                  />
                )}
                {insightsSummary.equipPct > 0 && (
                  <div
                    className="h-full bg-indigo-500 transition-all"
                    style={{ width: `${insightsSummary.equipPct}%` }}
                    title={`Thiết bị: ${formatVND(insightsSummary.equipFeePreTax)}`}
                  />
                )}
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
                <span>DV: {formatVND(insightsSummary.serviceOnlyPreTax)}</span>
                <span>TB: {formatVND(insightsSummary.equipFeePreTax)}</span>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1 text-center">
              {insightsSummary.cycles.map((c) => (
                <div
                  key={c.label}
                  className="px-1 py-1 rounded bg-slate-50 border border-slate-200"
                >
                  <div className="text-[9px] text-slate-500 truncate">{c.label}</div>
                  <div className="text-[11px] font-bold text-slate-900">{c.count} HĐ</div>
                </div>
              ))}
            </div>
          </div>

          {/* PANEL 9: ACTIONABLE PRIORITY QUEUE */}
          <div className="px-3 py-2 flex flex-col justify-between gap-1.5 min-w-0 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <h3 className="text-[11px] font-bold text-slate-800 truncate">
                  Việc cần ưu tiên xử lý
                </h3>
              </div>
              {onOpenDebtModal && (
                <button
                  type="button"
                  onClick={onOpenDebtModal}
                  className="text-[10px] font-semibold text-[#005aab] hover:underline cursor-pointer shrink-0"
                >
                  Mở sổ công nợ →
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  triggerTileFlash('act:unbilled');
                  onSelectStatusBucket('UNBILLED');
                }}
                className={`px-2 py-1 rounded border text-left cursor-pointer interactive-tile ${
                  activeBucket === 'UNBILLED'
                    ? 'bg-blue-50 border-blue-200'
                    : 'bg-slate-50 hover:bg-rose-50 border-slate-200'
                } ${flashedTileKey === 'act:unbilled' ? 'tile-click-flash' : ''}`}
              >
                <div className="text-[9.5px] text-slate-500 truncate">Chưa xuất HĐ</div>
                <div className="font-bold text-rose-700 truncate">
                  {statusSummary.unbilled.count} HĐ · {formatCompactMoney(statusSummary.unbilled.amount)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerTileFlash('act:aged');
                  if (onOpenDebtModal) onOpenDebtModal();
                  else onSelectStatusBucket('BILLED_UNPAID');
                }}
                className={`px-2 py-1 rounded border bg-slate-50 hover:bg-amber-50 border-slate-200 text-left cursor-pointer interactive-tile ${
                  flashedTileKey === 'act:aged' ? 'tile-click-flash' : ''
                }`}
              >
                <div className="text-[9.5px] text-slate-500 truncate">Chờ thu ≥ 15 ngày</div>
                <div className="font-bold text-amber-700 truncate">
                  {insightsSummary.agedReceivableCount} HĐ ·{' '}
                  {formatCompactMoney(insightsSummary.agedReceivableAmt)}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerTileFlash('act:renew');
                  onOpenRenewalModal();
                }}
                className={`px-2 py-1 rounded border bg-slate-50 hover:bg-amber-50 border-slate-200 text-left cursor-pointer interactive-tile ${
                  flashedTileKey === 'act:renew' ? 'tile-click-flash' : ''
                }`}
              >
                <div className="text-[9.5px] text-slate-500 truncate">Cần gia hạn</div>
                <div className="font-bold text-amber-700 truncate">
                  {renewalBreakdown.expired.count + renewalBreakdown.expiring60.count} thuê bao
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  triggerTileFlash('act:docs');
                  onSelectDocStatus(filterDocStatus === 'INCOMPLETE' ? 'ALL' : 'INCOMPLETE');
                }}
                className={`px-2 py-1 rounded border text-left cursor-pointer interactive-tile ${
                  filterDocStatus === 'INCOMPLETE'
                    ? 'bg-blue-50 border-blue-200'
                    : 'bg-slate-50 hover:bg-blue-50 border-slate-200'
                } ${flashedTileKey === 'act:docs' ? 'tile-click-flash' : ''}`}
              >
                <div className="text-[9.5px] text-slate-500 truncate">Thiếu hồ sơ</div>
                <div className="font-bold text-[#005aab] truncate">
                  {insightsSummary.incompleteDocCount} hợp đồng
                </div>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
