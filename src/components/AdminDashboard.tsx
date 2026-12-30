import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Clock,
  Code2,
  Copy,
  DatabaseBackup,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  KeyRound,
  Loader2,
  Lock,
  MessageSquare,
  Pencil,
  Phone,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  ONLINE_ACTIVE_WINDOW_MS,
} from '../constants';
import {
  appendAuditLog,
  clearAuditLogsForAccounts,
  listAllAdminMembers,
  saveFullUserData,
} from '../services/storage';
import {
  AuditActionCategory,
  AuditLogEntry,
  ContractRecord,
  PairedTelegramChatEntry,
  ToastType,
  UserAccountData,
} from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  createDefaultProfile,
  formatDateTimeVN,
  formatDateVN,
  formatOnlineDuration,
  formatPeriodLabel,
  formatRemainingRestoreTime,
  formatVND,
  generateRandomNumericPassword,
  getTodayISODate,
  getYearMonth,
  isRecordVisibleInPeriod,
  isValidPhoneVN,
  normalizePhoneVN,
  parseRecordServices,
} from '../utils/formatters';
import { AdminPortalTab } from './LeftSidebarDrawer';
import { AiTelegramBotPanel } from './AiTelegramBotPanel';
import { downloadCleanSourceCodeZip } from '../utils/telegramBotApi';

const AUDIT_CATEGORY_META: Record<
  AuditActionCategory,
  { label: string; badgeClass: string }
> = {
  contract: {
    label: 'Hợp đồng',
    badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
  },
  payment: {
    label: 'Thanh toán & HĐ',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  trash: {
    label: 'Thùng rác',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  period: {
    label: 'Chốt sổ kỳ',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  },
  account: {
    label: 'Tài khoản',
    badgeClass: 'bg-purple-50 text-purple-700 border-purple-200',
  },
  security: {
    label: 'Bảo mật',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  config: {
    label: 'Danh mục & Xuất DL',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

interface AdminDashboardProps {
  adminDisplayName: string;
  adminUsername: string;
  activeTab?: AdminPortalTab;
  onTabChange?: (tab: AdminPortalTab) => void;
  savedPairedTelegramChats?: PairedTelegramChatEntry[];
  onSavePairedTelegramChats?: (chats: PairedTelegramChatEntry[]) => Promise<void> | void;
  onInspectMember: (member: UserAccountData) => Promise<void>;
  onRequestConfirm: (title: string, message: string, onOk: () => Promise<void> | void) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type MemberQuickFilter = 'ALL' | 'ONLINE' | 'LOCKED' | 'HAS_DEBT' | 'NO_RECORDS';
type MemberSortBy = 'REVENUE_DESC' | 'DEBT_DESC' | 'CONTRACTS_DESC' | 'NAME_ASC';
type TeamAlertCategory = 'UNPAID' | 'UNBILLED' | 'RENEWAL' | 'DOCS';

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminDisplayName,
  adminUsername,
  activeTab: controlledActiveTab,
  onTabChange,
  savedPairedTelegramChats = [],
  onSavePairedTelegramChats,
  onInspectMember,
  onRequestConfirm,
  showToast,
}) => {
  const [members, setMembers] = useState<UserAccountData[]>([]);
  const [internalActiveTab, setInternalActiveTab] = useState<AdminPortalTab>('members');
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = useCallback(
    (tab: AdminPortalTab) => {
      setInternalActiveTab(tab);
      onTabChange?.(tab);
    },
    [onTabChange]
  );
  const [teamPeriod, setTeamPeriod] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showBulkTools, setShowBulkTools] = useState(false);
  const [bulkPeriodInput, setBulkPeriodInput] = useState(() => getTodayISODate().slice(0, 7));
  const [bulkProcessing, setBulkProcessing] = useState(false);

  // Member Directory filters & sorting
  const [memberStatusFilter, setMemberStatusFilter] = useState<MemberQuickFilter>('ALL');
  const [memberSortBy, setMemberSortBy] = useState<MemberSortBy>('REVENUE_DESC');

  // Team Alerts filters
  const [alertCategory, setAlertCategory] = useState<TeamAlertCategory>('UNPAID');
  const [alertMemberFilter, setAlertMemberFilter] = useState<string>('ALL');

  // Audit Log filters
  const [auditAccountFilter, setAuditAccountFilter] = useState<string>('ALL');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<'ALL' | AuditActionCategory>('ALL');
  const [auditVisibleLimit, setAuditVisibleLimit] = useState<number>(120);

  // Add Sub-Account Form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPhoneNumber, setNewPhoneNumber] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [creating, setCreating] = useState(false);

  // Edit Member Profile sub-modal
  const [editTarget, setEditTarget] = useState<{
    username: string;
    displayName: string;
    employeeCode: string;
    phoneNumber: string;
    jobTitle: string;
    workplace: string;
  } | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  // Reset Password sub-modal
  const [resetTarget, setResetTarget] = useState<{
    username: string;
    displayName: string;
    phoneNumber?: string;
    isLocked?: boolean;
  } | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetForceChange, setResetForceChange] = useState(true);
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [copiedResetPwd, setCopiedResetPwd] = useState(false);

  const loadMembers = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await listAllAdminMembers();
      setMembers(list);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMembers(false);
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      void loadMembers(true);
    }, 60000);
    return () => clearInterval(timer);
  }, [loadMembers]);

  // Strictly separate child accounts (exclude admin root account — admin does not enter work data)
  const subAccounts = useMemo(
    () => members.filter((m) => m.username !== 'admin' && m.role !== 'admin'),
    [members]
  );

  const { activeSubAccounts, deletedSubAccounts, filteredActive, filteredDeleted } = useMemo(() => {
    const kw = search.trim().toLowerCase();
    const activeAll = subAccounts.filter((m) => !m.deletedAt);
    const deletedAll = subAccounts.filter((m) => Boolean(m.deletedAt));
    const nowCheck = Date.now();

    const matchKw = (m: UserAccountData) =>
      !kw ||
      m.username.toLowerCase().includes(kw) ||
      (m.displayName || '').toLowerCase().includes(kw) ||
      (m.employeeCode || '').toLowerCase().includes(kw) ||
      (m.phoneNumber || '').toLowerCase().includes(kw) ||
      (m.jobTitle || '').toLowerCase().includes(kw);

    const calcQuickStats = (m: UserAccountData) => {
      let feePreTax = 0;
      let unpaid = 0;
      const recs = m.records || [];
      recs.forEach((rec) => {
        const cm = computeRecordMetrics(rec, 'ALL');
        feePreTax += cm.feePreTax;
        if (!cm.isPaid) unpaid += cm.feeAfterTax;
      });
      return { feePreTax, unpaid, count: recs.length };
    };

    const filteredMembers = activeAll
      .filter(matchKw)
      .filter((m) => {
        if (memberStatusFilter === 'ONLINE') {
          return Boolean(
            m.lastActiveAt && nowCheck - new Date(m.lastActiveAt).getTime() <= ONLINE_ACTIVE_WINDOW_MS
          );
        }
        if (memberStatusFilter === 'LOCKED') return Boolean(m.isLocked);
        if (memberStatusFilter === 'HAS_DEBT') return calcQuickStats(m).unpaid > 0;
        if (memberStatusFilter === 'NO_RECORDS') return (m.records || []).length === 0;
        return true;
      })
      .sort((a, b) => {
        if (memberSortBy === 'NAME_ASC') {
          return (a.displayName || a.username).localeCompare(b.displayName || b.username, 'vi');
        }
        const sa = calcQuickStats(a);
        const sb = calcQuickStats(b);
        if (memberSortBy === 'DEBT_DESC') return sb.unpaid - sa.unpaid;
        if (memberSortBy === 'CONTRACTS_DESC') return sb.count - sa.count;
        return sb.feePreTax - sa.feePreTax;
      });

    return {
      activeSubAccounts: activeAll,
      deletedSubAccounts: deletedAll,
      filteredActive: filteredMembers,
      filteredDeleted: deletedAll.filter(matchKw),
    };
  }, [subAccounts, search, memberStatusFilter, memberSortBy]);

  const onlineSubCount = useMemo(() => {
    const nowMs = Date.now();
    return activeSubAccounts.filter(
      (m) => m.lastActiveAt && nowMs - new Date(m.lastActiveAt).getTime() <= ONLINE_ACTIVE_WINDOW_MS
    ).length;
  }, [activeSubAccounts]);

  const lockedSubCount = useMemo(
    () => activeSubAccounts.filter((m) => Boolean(m.isLocked)).length,
    [activeSubAccounts]
  );

  // Aggregated Audit Logs across all accounts (sorted newest first)
  const allAuditLogs = useMemo<AuditLogEntry[]>(() => {
    const dedup = new Map<string, AuditLogEntry>();
    members.forEach((m) => {
      const logs = Array.isArray(m.auditLogs) ? m.auditLogs : [];
      logs.forEach((entry) => {
        if (!entry || !entry.id) return;
        if (!dedup.has(entry.id)) {
          dedup.set(entry.id, entry);
        }
      });
    });
    return Array.from(dedup.values()).sort((a, b) =>
      String(b.timestamp || '').localeCompare(String(a.timestamp || ''))
    );
  }, [members]);

  const auditAccountsList = useMemo(() => {
    return members
      .slice()
      .sort((a, b) => {
        if (a.username === 'admin') return -1;
        if (b.username === 'admin') return 1;
        return (a.displayName || a.username).localeCompare(b.displayName || b.username, 'vi');
      });
  }, [members]);

  const auditSummaryStats = useMemo(() => {
    const d = new Date();
    const todayPrefix = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
    let todayCount = 0;
    let contractPaymentCount = 0;
    let securityAccountCount = 0;

    allAuditLogs.forEach((log) => {
      if (log.timestamp) {
        const dt = new Date(log.timestamp);
        if (!Number.isNaN(dt.getTime())) {
          const localDay = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
            2,
            '0'
          )}-${String(dt.getDate()).padStart(2, '0')}`;
          if (localDay === todayPrefix) todayCount += 1;
        }
      }
      if (log.category === 'contract' || log.category === 'payment') {
        contractPaymentCount += 1;
      }
      if (log.category === 'security' || log.category === 'account') {
        securityAccountCount += 1;
      }
    });

    return {
      total: allAuditLogs.length,
      todayCount,
      contractPaymentCount,
      securityAccountCount,
    };
  }, [allAuditLogs]);

  const filteredAuditLogs = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return allAuditLogs.filter((log) => {
      if (
        auditAccountFilter !== 'ALL' &&
        log.targetUsername !== auditAccountFilter &&
        log.actorUsername !== auditAccountFilter
      ) {
        return false;
      }
      if (auditCategoryFilter !== 'ALL' && log.category !== auditCategoryFilter) {
        return false;
      }
      if (kw) {
        const haystack = [
          log.actorUsername,
          log.actorDisplayName,
          log.targetUsername,
          log.targetDisplayName || '',
          log.action,
          log.summary,
          log.details || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(kw)) return false;
      }
      return true;
    });
  }, [allAuditLogs, auditAccountFilter, auditCategoryFilter, search]);

  const availableTeamPeriods = useMemo(() => {
    const set = new Set<string>();
    activeSubAccounts.forEach((m) => {
      (m.records || []).forEach((rec) => {
        const c = (rec.contractDate || '').slice(0, 7);
        const i = (rec.invoiceDate || '').slice(0, 7);
        const p = (rec.paymentDate || '').slice(0, 7);
        if (/^\d{4}-\d{2}$/.test(c)) set.add(c);
        if (/^\d{4}-\d{2}$/.test(i)) set.add(i);
        if (/^\d{4}-\d{2}$/.test(p)) set.add(p);
      });
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [activeSubAccounts]);

  const { teamLeaderboard, teamTotals, teamServiceBreakdown, teamDetailRows } = useMemo(() => {
    const filterByPeriod = (rec: ContractRecord) => isRecordVisibleInPeriod(rec, teamPeriod);

    const serviceAggMap = new Map<string, { service: string; count: number; revenuePreTax: number }>();
    const detailRows: Array<{
      member: UserAccountData;
      rec: ContractRecord;
      metrics: ReturnType<typeof computeRecordMetrics>;
      services: string[];
    }> = [];

    const rows = activeSubAccounts.map((member) => {
      const periodRecords = (member.records || []).filter(filterByPeriod);
      let feePreTax = 0;
      let equipFeePreTax = 0;
      let feeAfterTax = 0;
      let paidAmount = 0;
      let unpaidAmount = 0;
      let unbilledCount = 0;
      let unitSalaryTotal = 0;
      let commissionTotal = 0;
      let netSalaryTotal = 0;
      const memberServiceCounts = new Map<string, number>();

      periodRecords.forEach((rec) => {
        const m = computeRecordMetrics(rec, teamPeriod);
        const svcs = parseRecordServices(rec);
        const isRevenueInPeriod =
          teamPeriod === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT';

        if (m.hasInvoiceDate) {
          if (isRevenueInPeriod) {
            feePreTax += m.feePreTax;
            equipFeePreTax += m.equipFeePreTax;
            feeAfterTax += m.feeAfterTax;
          }

          if (teamPeriod === 'ALL') {
            if (m.isPaid) paidAmount += m.feeAfterTax;
            else unpaidAmount += m.feeAfterTax;
          } else {
            if (m.isPaid && m.paymentMonth === teamPeriod) {
              paidAmount += m.feeAfterTax;
            } else if (!m.isPaid || (m.paymentMonth && m.paymentMonth > teamPeriod)) {
              unpaidAmount += m.feeAfterTax;
            }
          }
        } else {
          unbilledCount += 1;
        }
        unitSalaryTotal += m.unitSalaryAmount;
        commissionTotal += m.commissionAmount;
        netSalaryTotal += m.netIncomeAmount;

        detailRows.push({ member, rec, metrics: m, services: svcs });

        const splitShare =
          m.hasInvoiceDate && isRevenueInPeriod && svcs.length > 0 ? m.feePreTax / svcs.length : 0;
        svcs.forEach((svc) => {
          if (isRevenueInPeriod) {
            memberServiceCounts.set(svc, (memberServiceCounts.get(svc) || 0) + 1);
          }
          if (m.hasInvoiceDate && isRevenueInPeriod) {
            const prev = serviceAggMap.get(svc) || { service: svc, count: 0, revenuePreTax: 0 };
            prev.count += 1;
            prev.revenuePreTax += splitShare;
            serviceAggMap.set(svc, prev);
          }
        });
      });

      const topServices = Array.from(memberServiceCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, count]) => ({ name, count }));

      const billedTotalForCollection = paidAmount + unpaidAmount;
      const collectionRatePct =
        billedTotalForCollection > 0
          ? Math.round((paidAmount / billedTotalForCollection) * 100)
          : 0;

      return {
        member,
        contractCount: periodRecords.length,
        feePreTax,
        equipFeePreTax,
        feeAfterTax,
        paidAmount,
        unpaidAmount,
        unbilledCount,
        unitSalaryTotal,
        commissionTotal,
        netSalaryTotal,
        collectionRatePct,
        topServices,
      };
    });

    rows.sort((a, b) => {
      if (b.feePreTax !== a.feePreTax) return b.feePreTax - a.feePreTax;
      if (b.paidAmount !== a.paidAmount) return b.paidAmount - a.paidAmount;
      if (b.contractCount !== a.contractCount) return b.contractCount - a.contractCount;
      return (a.member.displayName || a.member.username).localeCompare(
        b.member.displayName || b.member.username,
        'vi'
      );
    });

    const totals = rows.reduce(
      (acc, r) => {
        acc.contractCount += r.contractCount;
        acc.feePreTax += r.feePreTax;
        acc.equipFeePreTax += r.equipFeePreTax;
        acc.feeAfterTax += r.feeAfterTax;
        acc.paidAmount += r.paidAmount;
        acc.unpaidAmount += r.unpaidAmount;
        acc.unbilledCount += r.unbilledCount;
        acc.unitSalaryTotal += r.unitSalaryTotal;
        acc.commissionTotal += r.commissionTotal;
        acc.netSalaryTotal += r.netSalaryTotal;
        return acc;
      },
      {
        memberCount: rows.length,
        contractCount: 0,
        feePreTax: 0,
        equipFeePreTax: 0,
        feeAfterTax: 0,
        paidAmount: 0,
        unpaidAmount: 0,
        unbilledCount: 0,
        unitSalaryTotal: 0,
        commissionTotal: 0,
        netSalaryTotal: 0,
      }
    );

    const servicesList = Array.from(serviceAggMap.values())
      .map((item) => ({
        ...item,
        revenuePreTax: Math.round(item.revenuePreTax),
        sharePct:
          totals.feePreTax > 0 ? Math.round((item.revenuePreTax / totals.feePreTax) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.revenuePreTax - a.revenuePreTax);

    return {
      teamLeaderboard: rows,
      teamTotals: totals,
      teamServiceBreakdown: servicesList,
      teamDetailRows: detailRows,
    };
  }, [activeSubAccounts, teamPeriod]);

  // 6-Month Aggregated Team Trend
  const teamMonthlyTrend = useMemo(() => {
    const monthsSet = new Set<string>();
    activeSubAccounts.forEach((m) => {
      (m.records || []).forEach((rec) => {
        const cm = getYearMonth(rec.contractDate);
        const im = getYearMonth(rec.invoiceDate);
        const pm = getYearMonth(rec.paymentDate);
        if (cm) monthsSet.add(cm);
        if (im) monthsSet.add(im);
        if (pm) monthsSet.add(pm);
      });
    });
    if (monthsSet.size === 0) monthsSet.add(getTodayISODate().slice(0, 7));

    const sortedAsc = Array.from(monthsSet).sort();
    let windowMonths = sortedAsc.slice(-6);
    if (teamPeriod !== 'ALL' && !windowMonths.includes(teamPeriod) && monthsSet.has(teamPeriod)) {
      windowMonths = [...windowMonths.slice(0, 5), teamPeriod].sort();
    }

    const points = windowMonths.map((ym) => {
      let feePreTax = 0;
      let paidAmount = 0;
      let count = 0;
      activeSubAccounts.forEach((member) => {
        (member.records || []).forEach((rec) => {
          const cm = computeRecordMetrics(rec, ym);
          if (cm.hasInvoiceDate && cm.invoiceMonth === ym) {
            feePreTax += cm.feePreTax;
          }
          if (cm.hasInvoiceDate && cm.isPaid && (cm.paymentMonth === ym || (!cm.paymentMonth && cm.invoiceMonth === ym))) {
            paidAmount += cm.feeAfterTax;
          }
          if (
            cm.contractMonth === ym ||
            (cm.hasInvoiceDate && cm.invoiceMonth === ym) ||
            (cm.isPaid && cm.paymentMonth === ym)
          ) {
            count += 1;
          }
        });
      });
      const [yStr, mStr] = ym.split('-');
      return {
        ym,
        label: `T${Number(mStr)}/${yStr.slice(-2)}`,
        fullLabel: formatPeriodLabel(ym),
        feePreTax,
        paidAmount,
        count,
      };
    });

    const maxVal = points.reduce((max, p) => Math.max(max, p.feePreTax, p.paidAmount), 0);
    return { points, maxVal };
  }, [activeSubAccounts, teamPeriod]);

  // Team-Wide Alerts Radar (Unpaid, Unbilled, Renewal, Incomplete Docs)
  const teamAlertsData = useMemo(() => {
    interface TeamAlertRow {
      id: string;
      member: UserAccountData;
      rec: ContractRecord;
      services: string[];
      amountPreTax: number;
      amountAfterTax: number;
      daysInfo: string;
      statusTag: string;
      severity: 'high' | 'warn' | 'info';
    }

    const unpaid: TeamAlertRow[] = [];
    const unbilled: TeamAlertRow[] = [];
    const renewal: TeamAlertRow[] = [];
    const docs: TeamAlertRow[] = [];
    const nowRef = Date.now();
    const kw = search.trim().toLowerCase();

    activeSubAccounts.forEach((member) => {
      if (alertMemberFilter !== 'ALL' && member.username !== alertMemberFilter) return;

      (member.records || []).forEach((rec) => {
        const svcs = parseRecordServices(rec);
        const m = computeRecordMetrics(rec, 'ALL');
        const renInfo = computeRenewalInfo(rec);
        const docStatus = (rec.docStatus || 'Đủ hồ sơ').trim() || 'Đủ hồ sơ';

        if (kw) {
          const hay = `${member.displayName} ${member.username} ${rec.customerName} ${rec.taxId} ${svcs.join(' ')} ${rec.invoiceNo}`.toLowerCase();
          if (!hay.includes(kw)) return;
        }

        if (m.hasInvoiceDate && !m.isPaid) {
          let pendingDays = 0;
          const refDate = rec.invoiceDate || rec.contractDate;
          if (refDate) {
            const ms = new Date(`${refDate}T00:00:00`).getTime();
            if (!Number.isNaN(ms)) pendingDays = Math.max(0, Math.floor((nowRef - ms) / 86400000));
          }
          unpaid.push({
            id: `unpaid_${member.username}_${rec.id}`,
            member,
            rec,
            services: svcs,
            amountPreTax: m.feePreTax,
            amountAfterTax: m.feeAfterTax,
            daysInfo: pendingDays > 0 ? `Chờ ${pendingDays} ngày` : 'Mới phát sinh',
            statusTag: `Đã xuất HĐ ${rec.invoiceNo || ''}`.trim(),
            severity: pendingDays >= 15 ? 'high' : 'warn',
          });
        }

        if (!m.hasInvoiceDate) {
          unbilled.push({
            id: `unbilled_${member.username}_${rec.id}`,
            member,
            rec,
            services: svcs,
            amountPreTax: m.feePreTax,
            amountAfterTax: m.feeAfterTax,
            daysInfo: rec.contractDate ? `HĐ ngày ${formatDateVN(rec.contractDate)}` : 'Chưa rõ ngày',
            statusTag: m.isPaid ? 'Đã TT · Chờ xuất HĐ' : 'Chưa xuất HĐ',
            severity: 'high',
          });
        }

        if (renInfo.status === 'EXPIRED' || renInfo.status === 'EXPIRING_60') {
          renewal.push({
            id: `ren_${member.username}_${rec.id}`,
            member,
            rec,
            services: svcs,
            amountPreTax: m.feePreTax,
            amountAfterTax: m.feeAfterTax,
            daysInfo: renInfo.expiryVN ? `Hết hạn ${renInfo.expiryVN}` : '—',
            statusTag:
              renInfo.status === 'EXPIRED'
                ? `Quá hạn ${Math.abs(renInfo.daysLeft ?? 0)} ngày`
                : `Còn ${renInfo.daysLeft ?? 0} ngày`,
            severity: renInfo.status === 'EXPIRED' ? 'high' : 'warn',
          });
        }

        if (docStatus !== 'Đủ hồ sơ' && docStatus !== 'Đã bàn giao') {
          docs.push({
            id: `doc_${member.username}_${rec.id}`,
            member,
            rec,
            services: svcs,
            amountPreTax: m.feePreTax,
            amountAfterTax: m.feeAfterTax,
            daysInfo: rec.contractDate ? formatDateVN(rec.contractDate) : '—',
            statusTag: docStatus,
            severity: 'info',
          });
        }
      });
    });

    unpaid.sort((a, b) => b.amountAfterTax - a.amountAfterTax);
    unbilled.sort((a, b) => b.amountAfterTax - a.amountAfterTax);
    renewal.sort((a, b) => (a.severity === 'high' ? -1 : 1) - (b.severity === 'high' ? -1 : 1));

    const currentRows =
      alertCategory === 'UNPAID'
        ? unpaid
        : alertCategory === 'UNBILLED'
          ? unbilled
          : alertCategory === 'RENEWAL'
            ? renewal
            : docs;

    return {
      unpaid,
      unbilled,
      renewal,
      docs,
      currentRows,
      totalAlertsCount: unpaid.length + renewal.length,
    };
  }, [activeSubAccounts, alertCategory, alertMemberFilter, search]);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = newUsername.trim().toLowerCase();
    const dname = newDisplayName.trim();
    const phone = normalizePhoneVN(newPhoneNumber);
    const pwd = newPassword;

    if (!uname || !dname || pwd.length < 4) {
      showToast('Vui lòng nhập đầy đủ username, họ tên và mật khẩu (>= 4 ký tự).', 'error');
      return;
    }
    if (phone && !isValidPhoneVN(phone)) {
      showToast('Số điện thoại không hợp lệ (cần 10–11 chữ số, VD: 0912345678).', 'error');
      return;
    }
    if (members.some((m) => m.username === uname)) {
      showToast(`Tên đăng nhập "@${uname}" đã tồn tại.`, 'error');
      return;
    }

    setCreating(true);
    try {
      const newMember: UserAccountData = {
        username: uname,
        displayName: dname,
        password: pwd,
        role: 'member',
        ...createDefaultProfile({
          phoneNumber: phone,
          jobTitle: newJobTitle.trim(),
        }),
        records: [],
        services: [...DEFAULT_SERVICES],
        docStatuses: [...DEFAULT_DOC_STATUSES],
        lockedPeriods: {},
        googleClientId: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };

      await saveFullUserData(uname, newMember);
      await appendAuditLog(uname, {
        actorUsername: adminUsername,
        actorDisplayName: adminDisplayName,
        targetUsername: uname,
        targetDisplayName: dname,
        category: 'account',
        action: 'Cấp tài khoản thành viên mới',
        summary: `Admin khởi tạo tài khoản @${uname} (${dname})`,
        details: [newJobTitle.trim() ? `Chức danh: ${newJobTitle.trim()}` : '', phone ? `SĐT: ${phone}` : '']
          .filter(Boolean)
          .join(' · ') || undefined,
      });
      setNewUsername('');
      setNewDisplayName('');
      setNewPhoneNumber('');
      setNewPassword('');
      setNewJobTitle('');
      setShowCreateForm(false);
      showToast(`Đã cấp tài khoản mới cho "${dname}" (@${uname}).`, 'success');
      await loadMembers(true);
    } finally {
      setCreating(false);
    }
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetNewPwd.length < 4) {
      showToast('Mật khẩu mới tối thiểu 4 ký tự.', 'error');
      return;
    }

    setResetSubmitting(true);
    try {
      const cleanPwd = resetNewPwd.trim();
      await saveFullUserData(resetTarget.username, {
        password: cleanPwd,
        mustChangePassword: resetForceChange,
        passwordResetReason: resetForceChange ? 'admin_reset' : '',
        passwordResetAt: resetForceChange ? new Date().toISOString() : '',
        isLocked: false,
        failedLoginAttempts: 0,
        lockedAt: '',
        lockedUntil: '',
      });

      await appendAuditLog(resetTarget.username, {
        actorUsername: adminUsername,
        actorDisplayName: adminDisplayName,
        targetUsername: resetTarget.username,
        targetDisplayName: resetTarget.displayName,
        category: 'security',
        action: resetTarget.isLocked ? 'Mở khóa & cấp lại mật khẩu' : 'Cấp lại mật khẩu',
        summary: `Admin đặt lại mật khẩu cho @${resetTarget.username}${resetForceChange ? ' (bắt buộc đổi khi đăng nhập)' : ''}`,
      });

      showToast(
        `Đã cấp lại mật khẩu và mở khóa tài khoản @${resetTarget.username}.`,
        'success'
      );
      setResetTarget(null);
      setResetNewPwd('');
      setResetForceChange(true);
      setCopiedResetPwd(false);
      await loadMembers(true);
    } finally {
      setResetSubmitting(false);
    }
  };

  const handleSoftDelete = (m: UserAccountData) => {
    onRequestConfirm(
      'Khóa & xóa tạm tài khoản thành viên',
      `Tài khoản "${m.displayName}" (@${m.username}) sẽ bị vô hiệu hóa ngay và lưu dự phòng 12 giờ để khôi phục nếu cần. Bạn có chắc chắn muốn xóa?`,
      async () => {
        await saveFullUserData(m.username, { deletedAt: new Date().toISOString() });
        await appendAuditLog(m.username, {
          actorUsername: adminUsername,
          actorDisplayName: adminDisplayName,
          targetUsername: m.username,
          targetDisplayName: m.displayName || m.username,
          category: 'account',
          action: 'Xóa tạm tài khoản (12h)',
          summary: `Chuyển @${m.username} vào danh sách khôi phục 12 giờ`,
        });
        showToast(
          `Đã chuyển tài khoản @${m.username} vào danh sách khôi phục 12h.`,
          'warning'
        );
        await loadMembers(true);
      }
    );
  };

  const handleRestore = async (m: UserAccountData) => {
    await saveFullUserData(m.username, { deletedAt: null });
    await appendAuditLog(m.username, {
      actorUsername: adminUsername,
      actorDisplayName: adminDisplayName,
      targetUsername: m.username,
      targetDisplayName: m.displayName || m.username,
      category: 'account',
      action: 'Khôi phục tài khoản',
      summary: `Admin khôi phục hoạt động cho @${m.username}`,
    });
    showToast(`Đã khôi phục tài khoản "${m.displayName}" (@${m.username}).`, 'success');
    await loadMembers(true);
  };

  const handleToggleLockMember = async (m: UserAccountData) => {
    const nextLocked = !Boolean(m.isLocked);
    await saveFullUserData(m.username, {
      isLocked: nextLocked,
      failedLoginAttempts: nextLocked ? m.failedLoginAttempts || 0 : 0,
      lockedAt: nextLocked ? new Date().toISOString() : '',
      lockedUntil: '',
    });
    await appendAuditLog(m.username, {
      actorUsername: adminUsername,
      actorDisplayName: adminDisplayName,
      targetUsername: m.username,
      targetDisplayName: m.displayName || m.username,
      category: 'security',
      action: nextLocked ? 'Khóa tài khoản thành viên' : 'Mở khóa tài khoản thành viên',
      summary: `Admin ${nextLocked ? 'tạm khóa' : 'mở khóa'} tài khoản @${m.username}`,
    });
    showToast(
      nextLocked
        ? `Đã tạm khóa tài khoản @${m.username}.`
        : `Đã mở khóa tài khoản @${m.username}.`,
      nextLocked ? 'warning' : 'success'
    );
    await loadMembers(true);
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || !editTarget.displayName.trim()) {
      showToast('Vui lòng nhập họ tên nhân viên.', 'error');
      return;
    }
    const cleanPhone = normalizePhoneVN(editTarget.phoneNumber);
    if (cleanPhone && !isValidPhoneVN(cleanPhone)) {
      showToast('Số điện thoại không hợp lệ (cần 10–11 chữ số, VD: 0912345678).', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      await saveFullUserData(editTarget.username, {
        displayName: editTarget.displayName.trim(),
        employeeCode: editTarget.employeeCode.trim(),
        phoneNumber: cleanPhone,
        jobTitle: editTarget.jobTitle.trim(),
        workplace: editTarget.workplace.trim(),
      });
      await appendAuditLog(editTarget.username, {
        actorUsername: adminUsername,
        actorDisplayName: adminDisplayName,
        targetUsername: editTarget.username,
        targetDisplayName: editTarget.displayName.trim(),
        category: 'account',
        action: 'Cập nhật hồ sơ thành viên',
        summary: `Admin chỉnh sửa thông tin @${editTarget.username}`,
        details: [editTarget.employeeCode, cleanPhone, editTarget.jobTitle, editTarget.workplace]
          .filter(Boolean)
          .join(' · '),
      });
      showToast(`Đã cập nhật thông tin cho @${editTarget.username}.`, 'success');
      setEditTarget(null);
      await loadMembers(true);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleBulkTogglePeriodLock = async (lock: boolean) => {
    if (!/^\d{4}-\d{2}$/.test(bulkPeriodInput)) {
      showToast('Kỳ chốt sổ không hợp lệ.', 'error');
      return;
    }
    if (activeSubAccounts.length === 0) {
      showToast('Chưa có tài khoản thành viên nào.', 'warning');
      return;
    }
    setBulkProcessing(true);
    try {
      for (const member of activeSubAccounts) {
        const nextLocked = { ...(member.lockedPeriods || {}), [bulkPeriodInput]: lock };
        await saveFullUserData(member.username, { lockedPeriods: nextLocked });
      }
      await appendAuditLog(adminUsername, {
        actorUsername: adminUsername,
        actorDisplayName: adminDisplayName,
        targetUsername: adminUsername,
        targetDisplayName: adminDisplayName,
        category: 'period',
        action: lock ? 'Chốt sổ kỳ hàng loạt' : 'Mở khóa kỳ hàng loạt',
        summary: `${lock ? 'Chốt sổ' : 'Mở khóa'} kỳ ${formatPeriodLabel(bulkPeriodInput)} cho ${activeSubAccounts.length} tài khoản thành viên`,
      });
      showToast(
        `${lock ? 'Đã chốt sổ' : 'Đã mở khóa'} kỳ ${formatPeriodLabel(bulkPeriodInput)} cho toàn bộ ${activeSubAccounts.length} thành viên.`,
        'success'
      );
      await loadMembers(true);
    } finally {
      setBulkProcessing(false);
    }
  };

  const handleExportAllBackupJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      exportedBy: adminUsername,
      memberCount: members.length,
      members,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `VNPT_Admin_Backup_${getTodayISODate()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Đã xuất sao lưu JSON toàn hệ thống (${members.length} tài khoản).`, 'success');
  };

  const [exportingCleanSource, setExportingCleanSource] = useState(false);
  const handleExportCleanSourceZip = async () => {
    setExportingCleanSource(true);
    try {
      const res = await downloadCleanSourceCodeZip({ keepAuthorCredit: false });
      showToast(
        `Đã tải mã nguồn thô sạch: ${res.fileName} (${res.fileCount} tệp · ${res.sizeKb} KB — đã xóa sạch dữ liệu & cấu hình cá nhân).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể xuất mã nguồn thô.',
        'error'
      );
    } finally {
      setExportingCleanSource(false);
    }
  };

  const handleExportTeamAlertsExcel = () => {
    if (teamAlertsData.currentRows.length === 0) {
      showToast('Không có dữ liệu cảnh báo nào để xuất Excel.', 'warning');
      return;
    }
    const rows = teamAlertsData.currentRows.map((item, idx) => ({
      STT: idx + 1,
      'Nhân viên': item.member.displayName || item.member.username,
      Username: `@${item.member.username}`,
      'Khách hàng': item.rec.customerName || '',
      'MST / CCCD': item.rec.taxId || '',
      'Dịch vụ': item.services.join(', '),
      'Trạng thái': item.statusTag,
      'Ghi chú thời gian': item.daysInfo,
      'Sau thuế': item.amountAfterTax,
    }));
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Canh_Bao_Doi');
    XLSX.writeFile(wb, `Canh_Bao_${alertCategory}_VNPT_${getTodayISODate()}.xlsx`);
    showToast(`Đã xuất ${rows.length} dòng cảnh báo ra Excel!`, 'success');
  };

  const handleExportTeamExcel = () => {
    if (teamLeaderboard.length === 0) {
      showToast('Chưa có dữ liệu tài khoản thành viên để xuất Excel.', 'warning');
      return;
    }

    const rankingData = teamLeaderboard.map((row, idx) => ({
      'Hạng': idx + 1,
      'Nhân viên': row.member.displayName || row.member.username,
      'Username': `@${row.member.username}`,
      'Số HĐ': row.contractCount,
      'Doanh thu DV trước thuế': row.feePreTax,
      'Phí thiết bị': row.equipFeePreTax,
      'Doanh thu sau thuế': row.feeAfterTax,
      'Đã thu tiền': row.paidAmount,
      'Công nợ chưa thu': row.unpaidAmount,
      'Tỷ lệ thu (%)': row.collectionRatePct,
      'Lương ĐG': row.unitSalaryTotal,
      'Hoa hồng': row.commissionTotal,
      'Tổng Lương + HH': row.netSalaryTotal,
      'Dịch vụ chủ lực': row.topServices.map((s) => `${s.name} (${s.count})`).join(', '),
    }));

    rankingData.push({
      'Hạng': 0,
      'Nhân viên': `TỔNG TOÀN ĐỘI (${teamTotals.memberCount} TK thành viên)`,
      'Username': teamPeriod === 'ALL' ? 'Tất cả các kỳ' : `Tháng ${formatPeriodLabel(teamPeriod)}`,
      'Số HĐ': teamTotals.contractCount,
      'Doanh thu DV trước thuế': teamTotals.feePreTax,
      'Phí thiết bị': teamTotals.equipFeePreTax,
      'Doanh thu sau thuế': teamTotals.feeAfterTax,
      'Đã thu tiền': teamTotals.paidAmount,
      'Công nợ chưa thu': teamTotals.unpaidAmount,
      'Tỷ lệ thu (%)':
        teamTotals.feeAfterTax > 0
          ? Math.round((teamTotals.paidAmount / teamTotals.feeAfterTax) * 100)
          : 0,
      'Lương ĐG': teamTotals.unitSalaryTotal,
      'Hoa hồng': teamTotals.commissionTotal,
      'Tổng Lương + HH': teamTotals.netSalaryTotal,
      'Dịch vụ chủ lực': '',
    });

    const serviceData = teamServiceBreakdown.map((item, idx) => ({
      'STT': idx + 1,
      'Loại dịch vụ': item.service,
      'Số lượt HĐ': item.count,
      'Doanh thu trước thuế': item.revenuePreTax,
      'Tỷ trọng (%)': item.sharePct,
    }));

    const detailData = teamDetailRows.map((d, idx) => ({
      'STT': idx + 1,
      'Nhân viên': d.member.displayName || d.member.username,
      'Username': `@${d.member.username}`,
      'Ngày HĐ': formatDateVN(d.rec.contractDate),
      'Trạng thái hồ sơ': d.rec.docStatus || '',
      'Mã thanh toán': d.rec.paymentCode || '',
      'Mã thuê bao': d.rec.subscriberCode || '',
      'Dịch vụ': d.services.join(', '),
      'MST / CCCD': d.rec.taxId || '',
      'Khách hàng': d.rec.customerName || '',
      'Gói cước': d.rec.packageName || '',
      'Phí DV trước thuế': d.metrics.feePreTax,
      'Phí thiết bị': d.metrics.equipFeePreTax,
      'Tổng sau thuế': d.metrics.feeAfterTax,
      'Ngày xuất HĐ': formatDateVN(d.rec.invoiceDate),
      'Số hóa đơn': d.rec.invoiceNo || '',
      'Ngày thanh toán': formatDateVN(d.rec.paymentDate),
      'Trạng thái TT': d.metrics.isPaid ? 'Đã thanh toán' : 'Chưa thanh toán',
      'Lương ĐG': d.metrics.unitSalaryAmount,
      'Hoa hồng': d.metrics.commissionAmount,
    }));

    const wb = XLSX.utils.book_new();
    const wsRank = XLSX.utils.json_to_sheet(rankingData);
    const wsService = XLSX.utils.json_to_sheet(
      serviceData.length > 0 ? serviceData : [{ 'Thông báo': 'Chưa có dữ liệu dịch vụ' }]
    );
    const wsDetails = XLSX.utils.json_to_sheet(
      detailData.length > 0 ? detailData : [{ 'Thông báo': 'Chưa có hợp đồng nào' }]
    );

    XLSX.utils.book_append_sheet(wb, wsRank, 'Xep_Hang_Nhan_Vien');
    XLSX.utils.book_append_sheet(wb, wsService, 'San_Luong_Dich_Vu');
    XLSX.utils.book_append_sheet(wb, wsDetails, 'Chi_Tiet_Hop_Dong');

    const suffix = teamPeriod === 'ALL' ? 'TatCaKy' : teamPeriod;
    XLSX.writeFile(wb, `Bao_Cao_Quan_Tri_VNPT_${suffix}.xlsx`);
    void appendAuditLog(adminUsername, {
      actorUsername: adminUsername,
      actorDisplayName: adminDisplayName,
      targetUsername: adminUsername,
      targetDisplayName: adminDisplayName,
      category: 'config',
      action: 'Xuất báo cáo Excel toàn đội',
      summary: `Xuất báo cáo tổng hợp ${teamLeaderboard.length} nhân viên (${teamPeriod === 'ALL' ? 'Tất cả các kỳ' : formatPeriodLabel(teamPeriod)})`,
    });
    showToast('Đã xuất báo cáo Excel tổng hợp toàn đội (3 sheet)!', 'success');
  };

  const handleExportAuditLogsExcel = () => {
    if (filteredAuditLogs.length === 0) {
      showToast('Không có dòng nhật ký nào khớp bộ lọc để xuất Excel.', 'warning');
      return;
    }

    const rows = filteredAuditLogs.map((log, idx) => ({
      'STT': idx + 1,
      'Thời gian': formatDateTimeVN(log.timestamp),
      'Người thao tác': log.actorDisplayName || log.actorUsername,
      'TK thực hiện': `@${log.actorUsername}`,
      'Tài khoản tác động': log.targetDisplayName
        ? `${log.targetDisplayName} (@${log.targetUsername})`
        : `@${log.targetUsername}`,
      'Phân loại': AUDIT_CATEGORY_META[log.category]?.label || log.category,
      'Hành động': log.action,
      'Tóm tắt': log.summary,
      'Chi tiết thay đổi': log.details || '',
    }));

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'Nhat_Ky_Thao_Tac');
    const today = new Date();
    const dateStamp = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(
      today.getDate()
    ).padStart(2, '0')}`;
    XLSX.writeFile(wb, `Nhat_Ky_He_Thong_VNPT_${dateStamp}.xlsx`);
    showToast(`Đã xuất ${filteredAuditLogs.length} dòng nhật ký ra file Excel!`, 'success');
  };

  const handleClearOldAuditLogs = (olderThanDays?: number) => {
    const usernames = members.map((m) => m.username).filter(Boolean);
    if (usernames.length === 0 || allAuditLogs.length === 0) {
      showToast('Hiện chưa có dữ liệu nhật ký để dọn dẹp.', 'info');
      return;
    }

    const isAll = typeof olderThanDays !== 'number';
    onRequestConfirm(
      isAll ? 'Xóa toàn bộ nhật ký thao tác' : `Dọn nhật ký cũ hơn ${olderThanDays} ngày`,
      isAll
        ? `Toàn bộ ${allAuditLogs.length} dòng nhật ký thao tác trên tất cả tài khoản sẽ bị xóa khỏi lịch sử. Dữ liệu hợp đồng vẫn được giữ nguyên. Tiếp tục?`
        : `Các bản ghi nhật ký phát sinh trước ${olderThanDays} ngày sẽ được xóa để làm gọn hệ thống. Dữ liệu hợp đồng không bị ảnh hưởng. Tiếp tục?`,
      async () => {
        await clearAuditLogsForAccounts(usernames, olderThanDays);
        if (isAll) {
          await appendAuditLog(adminUsername, {
            actorUsername: adminUsername,
            actorDisplayName: adminDisplayName,
            targetUsername: adminUsername,
            targetDisplayName: adminDisplayName,
            category: 'security',
            action: 'Dọn sạch nhật ký hệ thống',
            summary: `Admin đã xóa ${allAuditLogs.length} dòng nhật ký lịch sử`,
          });
        }
        showToast(
          isAll
            ? 'Đã dọn sạch toàn bộ nhật ký thao tác.'
            : `Đã xóa các nhật ký cũ hơn ${olderThanDays} ngày.`,
          'success'
        );
        await loadMembers(true);
      }
    );
  };

  const nowMs = Date.now();
  const collectionPct =
    teamTotals.feeAfterTax > 0
      ? Math.round((teamTotals.paidAmount / teamTotals.feeAfterTax) * 100)
      : 0;

  return (
    <div className="flex-1 flex flex-col gap-3">
      {/* EXECUTIVE ADMIN HEADER BANNER */}
      <section className="bg-white rounded-lg border border-slate-200 px-4 py-3.5 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[#005aab] text-white flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900">
              Cổng Điều Hành Quản Trị Tài Khoản Thành Viên
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span>Quản trị viên: <strong className="text-slate-900">{adminDisplayName}</strong></span>
              <span className="text-slate-300" aria-hidden="true">·</span>
              <span className="font-mono font-semibold text-[#005aab]">@{adminUsername}</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
              <span className="hidden sm:inline">Điều phối tài khoản nhân viên &amp; giám sát doanh số toàn đội</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
          >
            {showCreateForm ? <X className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
            <span>{showCreateForm ? 'Đóng biểu mẫu' : 'Cấp tài khoản thành viên'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportTeamExcel}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Xuất báo cáo đội</span>
          </button>

          <button
            type="button"
            onClick={() => setShowBulkTools((v) => !v)}
            className={`h-9 inline-flex items-center gap-1.5 px-3 rounded-md border text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 interactive-tile ${
              showBulkTools
                ? 'bg-blue-50 border-blue-200 text-[#005aab]'
                : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-300'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Công cụ hàng loạt</span>
          </button>

          <button
            type="button"
            onClick={() => loadMembers(false)}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0 interactive-tile"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#005aab]' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </section>

      {/* COLLAPSIBLE BULK ADMIN TOOLS */}
      {showBulkTools && (
        <section className="bg-white rounded-lg border border-blue-200 px-4 py-3 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-bold text-slate-800 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Chốt sổ / Mở khóa kỳ cho toàn đội ({activeSubAccounts.length} TK):</span>
            </span>
            <input
              type="month"
              value={bulkPeriodInput}
              onChange={(e) => setBulkPeriodInput(e.target.value)}
              className="h-8 px-2 rounded-md border border-slate-300 bg-white text-xs font-semibold"
            />
            <button
              type="button"
              disabled={bulkProcessing}
              onClick={() =>
                onRequestConfirm(
                  'Chốt sổ toàn đội',
                  `Khóa kỳ tháng ${formatPeriodLabel(bulkPeriodInput)} trên tất cả ${activeSubAccounts.length} tài khoản thành viên?`,
                  () => handleBulkTogglePeriodLock(true)
                )
              }
              className="h-8 px-3 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer interactive-tile disabled:opacity-50"
            >
              <Lock className="w-3 h-3" />
              <span>Chốt sổ kỳ</span>
            </button>
            <button
              type="button"
              disabled={bulkProcessing}
              onClick={() =>
                onRequestConfirm(
                  'Mở khóa kỳ toàn đội',
                  `Mở khóa kỳ tháng ${formatPeriodLabel(bulkPeriodInput)} trên tất cả ${activeSubAccounts.length} tài khoản thành viên?`,
                  () => handleBulkTogglePeriodLock(false)
                )
              }
              className="h-8 px-3 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer interactive-tile disabled:opacity-50"
            >
              <Unlock className="w-3 h-3" />
              <span>Mở khóa kỳ</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingCleanSource}
              onClick={() => void handleExportCleanSourceZip()}
              className="h-8 px-3 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer interactive-tile disabled:opacity-60"
            >
              {exportingCleanSource ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Code2 className="w-3.5 h-3.5" />
              )}
              <span>{exportingCleanSource ? 'Đang đóng gói...' : 'Xuất mã nguồn thô (.ZIP)'}</span>
            </button>
            <button
              type="button"
              onClick={handleExportAllBackupJson}
              className="h-8 px-3 rounded-md bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer interactive-tile"
            >
              <DatabaseBackup className="w-3.5 h-3.5" />
              <span>Sao lưu JSON toàn hệ thống</span>
            </button>
          </div>
        </section>
      )}

      {/* EXECUTIVE KPI STRIP (INTERACTIVE) */}
      <section className="bg-white rounded-lg border border-slate-200 overflow-hidden shadow-xs">
        <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-slate-800 flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5 text-[#005aab]" />
            <span>Tổng hợp dữ liệu từ {activeSubAccounts.length} tài khoản thành viên</span>
          </span>
          <div className="flex items-center gap-2">
            <span className="text-slate-500 text-[11px] font-medium">Kỳ báo cáo:</span>
            <select
              value={teamPeriod}
              onChange={(e) => setTeamPeriod(e.target.value)}
              className="bg-white border border-slate-300 rounded px-2.5 py-1 text-xs font-semibold text-slate-800"
            >
              <option value="ALL">Tất cả các kỳ</option>
              {availableTeamPeriods.map((p) => (
                <option key={p} value={p}>
                  Tháng {formatPeriodLabel(p)}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 -mt-px -ml-px tabular-nums">
          <button
            type="button"
            onClick={() => {
              setActiveTab('members');
              setMemberStatusFilter((prev) => (prev === 'ONLINE' ? 'ALL' : 'ONLINE'));
            }}
            title="Nhấn để lọc nhanh tài khoản đang Online"
            className="text-left px-4 py-2.5 border-t border-l border-slate-200 bg-white hover:bg-slate-50 cursor-pointer interactive-tile"
          >
            <div className="text-[11px] font-medium text-slate-500">
              Tài khoản thành viên đang hoạt động
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-slate-900 mt-0.5">
              {activeSubAccounts.length} tài khoản
            </div>
            <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
              {onlineSubCount} đang Online · {deletedSubAccounts.length} chờ khôi phục
              {lockedSubCount > 0 && (
                <span className="text-rose-700 font-semibold"> · {lockedSubCount} đang khóa</span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('teamStats')}
            title="Nhấn để xem Xếp hạng & Xu hướng đội"
            className="text-left px-4 py-2.5 border-t border-l border-slate-200 bg-white hover:bg-slate-50 cursor-pointer interactive-tile"
          >
            <div className="text-[11px] font-medium text-slate-500">
              Doanh thu DV toàn đội (Trước thuế)
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-[#005aab] mt-0.5 truncate">
              {formatVND(teamTotals.feePreTax)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Tổng {teamTotals.contractCount} hợp đồng · Thiết bị {formatVND(teamTotals.equipFeePreTax)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setAlertCategory('UNPAID');
              setActiveTab('teamAlerts');
            }}
            title="Nhấn để mở danh sách Công nợ & Cảnh báo toàn đội"
            className="text-left px-4 py-2.5 border-t border-l border-slate-200 bg-white hover:bg-slate-50 cursor-pointer interactive-tile"
          >
            <div className="text-[11px] font-medium text-slate-500">
              Công nợ chưa thu (Sau thuế)
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-amber-700 mt-0.5 truncate">
              {formatVND(teamTotals.unpaidAmount)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Đã thu {collectionPct}% · Chưa xuất HĐ: {teamTotals.unbilledCount} HĐ
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('teamStats')}
            title="Nhấn để xem chi tiết Lương & Hoa hồng theo nhân viên"
            className="text-left px-4 py-2.5 border-t border-l border-slate-200 bg-white hover:bg-slate-50 cursor-pointer interactive-tile"
          >
            <div className="text-[11px] font-medium text-slate-500">
              Tổng Lương ĐG + Hoa hồng đội
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-emerald-700 mt-0.5 truncate">
              {formatVND(teamTotals.netSalaryTotal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Đã thu tiền: {formatVND(teamTotals.paidAmount)}
            </div>
          </button>
        </div>
      </section>

      {/* COLLAPSIBLE CREATE SUB-ACCOUNT FORM */}
      {showCreateForm && (
        <section className="bg-white rounded-lg border border-blue-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
              <UserPlus className="w-4 h-4 text-[#005aab]" />
              <span>Khởi Tạo Tài Khoản Thành Viên Mới</span>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <form
            onSubmit={handleAddMember}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tên đăng nhập <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) =>
                  setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                }
                placeholder="VD: nguyenvanb"
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Họ và tên nhân viên <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="VD: Nguyễn Văn B"
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Số điện thoại
              </label>
              <input
                type="tel"
                value={newPhoneNumber}
                onChange={(e) => setNewPhoneNumber(e.target.value)}
                placeholder="VD: 0912345678"
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Chức danh / Địa bàn
              </label>
              <input
                type="text"
                value={newJobTitle}
                onChange={(e) => setNewJobTitle(e.target.value)}
                placeholder="VD: Chuyên viên KD"
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Mật khẩu khởi tạo <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 4 ký tự"
                className="w-full h-9 px-3 rounded-md border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="w-full h-9 px-4 rounded-md btn-primary-vnpt text-xs font-bold transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? 'Đang tạo...' : 'Tạo tài khoản'}</span>
            </button>
          </form>
        </section>
      )}

      {/* MAIN MANAGEMENT PANEL (TABS + SEARCH + TABLES) */}
      <section className="flex-1 flex flex-col bg-white rounded-lg border border-slate-200 shadow-xs overflow-hidden min-h-[420px]">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              data-active={activeTab === 'members'}
              onClick={() => setActiveTab('members')}
              className={`boat-nav-link h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'members'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Thành viên ({activeSubAccounts.length})</span>
            </button>

            <button
              type="button"
              data-active={activeTab === 'teamStats'}
              onClick={() => setActiveTab('teamStats')}
              className={`boat-nav-link h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'teamStats'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Xếp hạng &amp; Hiệu suất</span>
            </button>

            <button
              type="button"
              data-active={activeTab === 'teamAlerts'}
              onClick={() => setActiveTab('teamAlerts')}
              className={`boat-nav-link h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'teamAlerts'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Cảnh báo ({teamAlertsData.totalAlertsCount})</span>
            </button>

            <button
              type="button"
              data-active={activeTab === 'deleted'}
              onClick={() => setActiveTab('deleted')}
              className={`boat-nav-link h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'deleted'
                  ? 'bg-amber-50 text-amber-800 shadow-2xs'
                  : 'text-amber-700 hover:bg-amber-50/70'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục 12h ({deletedSubAccounts.length})</span>
            </button>

            <button
              type="button"
              data-active={activeTab === 'auditLogs'}
              onClick={() => {
                setAuditVisibleLimit(120);
                setActiveTab('auditLogs');
              }}
              className={`boat-nav-link h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'auditLogs'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Nhật ký ({allAuditLogs.length})</span>
            </button>

            <button
              type="button"
              data-active={activeTab === 'telegramBot'}
              onClick={() => setActiveTab('telegramBot')}
              className={`boat-nav-link h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'telegramBot'
                  ? 'bg-white text-[#005aab] shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-white/70'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Bot Telegram</span>
            </button>
          </div>

          {activeTab !== 'telegramBot' && (
            <div className="relative w-full xl:w-72 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  activeTab === 'auditLogs'
                    ? 'Tìm khách hàng, hành động, người thao tác...'
                    : activeTab === 'teamAlerts'
                      ? 'Tìm khách hàng, MST, nhân viên...'
                      : 'Tìm tên nhân viên, @username, mã NV...'
                }
                className="w-full h-8 pl-8 pr-7 rounded-md border border-slate-300 bg-white text-xs text-slate-800"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <div key={activeTab} className="animate-tab-panel flex-1 flex flex-col">
        {/* TAB 1: SUB-ACCOUNTS DIRECTORY */}
        {activeTab === 'members' && (
          <div className="flex-1 flex flex-col">
            {/* Quick Member Filters & Sort Bar */}
            <div className="px-4 py-2 bg-slate-50/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="flex flex-wrap items-center gap-1">
                {(
                  [
                    { id: 'ALL' as MemberQuickFilter, label: `Tất cả (${activeSubAccounts.length})` },
                    { id: 'ONLINE' as MemberQuickFilter, label: `Online (${onlineSubCount})` },
                    { id: 'LOCKED' as MemberQuickFilter, label: `Đang khóa (${lockedSubCount})` },
                    { id: 'HAS_DEBT' as MemberQuickFilter, label: 'Có công nợ' },
                    { id: 'NO_RECORDS' as MemberQuickFilter, label: 'Chưa có HĐ' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMemberStatusFilter(f.id)}
                    className={`px-2.5 py-1 rounded font-semibold transition cursor-pointer interactive-tile ${
                      memberStatusFilter === f.id
                        ? 'bg-[#005aab] text-white'
                        : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Sắp xếp:</span>
                <select
                  value={memberSortBy}
                  onChange={(e) => setMemberSortBy(e.target.value as MemberSortBy)}
                  className="h-7 px-2 rounded border border-slate-300 bg-white text-[11px] font-semibold text-slate-800"
                >
                  <option value="REVENUE_DESC">Doanh thu cao → thấp</option>
                  <option value="DEBT_DESC">Công nợ cao → thấp</option>
                  <option value="CONTRACTS_DESC">Số HĐ nhiều → ít</option>
                  <option value="NAME_ASC">Tên A → Z</option>
                </select>
              </div>
            </div>
            {/* Mobile Compact Cards */}
            <div className="md:hidden divide-y divide-slate-200 tabular-nums">
              {loading && filteredActive.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  Đang tải danh sách tài khoản thành viên...
                </div>
              ) : filteredActive.length === 0 ? (
                <div className="py-10 px-4 text-center text-xs text-slate-500">
                  {search.trim()
                    ? `Không tìm thấy tài khoản thành viên khớp "${search.trim()}"`
                    : 'Chưa có tài khoản thành viên nào. Bấm "Cấp tài khoản thành viên" để tạo.'}
                </div>
              ) : (
                filteredActive.map((m, idx) => {
                  const mRecords = m.records || [];
                  let totalPreTax = 0;
                  let unpaid = 0;
                  mRecords.forEach((rec) => {
                    const cm = computeRecordMetrics(rec, 'ALL');
                    totalPreTax += cm.feePreTax;
                    if (!cm.isPaid) unpaid += cm.feeAfterTax;
                  });
                  const isOnline = Boolean(
                    m.lastActiveAt &&
                      nowMs - new Date(m.lastActiveAt).getTime() <= ONLINE_ACTIVE_WINDOW_MS
                  );
                  const onlineDuration = isOnline
                    ? formatOnlineDuration(m.sessionStartedAt)
                    : '';

                  return (
                    <div key={m.username} className="p-3.5 space-y-2.5 bg-white">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {idx + 1}. {m.displayName || m.username}
                          </div>
                          <div className="text-[11px] font-mono text-blue-700 mt-0.5">
                            @{m.username}
                            {m.phoneNumber ? ` · ${m.phoneNumber}` : ''}
                            {m.jobTitle ? ` · ${m.jobTitle}` : ''}
                          </div>
                        </div>
                        {m.isLocked ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 whitespace-nowrap shrink-0">
                            <Lock className="w-3 h-3" />
                            <span>Tạm khóa</span>
                          </span>
                        ) : (
                          <span
                            className={`text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                              isOnline ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {isOnline ? `Online (${onlineDuration || 'vừa xong'})` : 'Offline'}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px] bg-slate-50 rounded-md px-2.5 py-2 border border-slate-200">
                        <div>
                          <div className="text-slate-500">Số HĐ</div>
                          <div className="font-bold text-slate-900">{mRecords.length}</div>
                        </div>
                        <div>
                          <div className="text-slate-500">DT trước thuế</div>
                          <div className="font-bold text-blue-700 truncate">
                            {formatVND(totalPreTax)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Công nợ</div>
                          <div className="font-bold text-amber-700 truncate">
                            {formatVND(unpaid)}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onInspectMember(m)}
                          className="flex-1 h-8 px-2.5 rounded-md bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200 text-[11px] font-semibold transition inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap interactive-tile"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Giám sát</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setEditTarget({
                              username: m.username,
                              displayName: m.displayName || m.username,
                              employeeCode: m.employeeCode || '',
                              phoneNumber: m.phoneNumber || '',
                              jobTitle: m.jobTitle || '',
                              workplace: m.workplace || '',
                            })
                          }
                          title="Chỉnh sửa thông tin thành viên"
                          className="h-8 w-8 rounded-md bg-slate-50 hover:bg-slate-200 text-slate-700 border border-slate-200 transition inline-flex items-center justify-center cursor-pointer shrink-0 interactive-tile"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleLockMember(m)}
                          title={m.isLocked ? 'Mở khóa tài khoản' : 'Tạm khóa tài khoản'}
                          className={`h-8 w-8 rounded-md border transition inline-flex items-center justify-center cursor-pointer shrink-0 interactive-tile ${
                            m.isLocked
                              ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border-emerald-200'
                              : 'bg-slate-50 hover:bg-amber-500 text-slate-700 hover:text-white border-slate-200'
                          }`}
                        >
                          {m.isLocked ? <Unlock className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget({
                              username: m.username,
                              displayName: m.displayName || m.username,
                              phoneNumber: m.phoneNumber || '',
                              isLocked: Boolean(m.isLocked),
                            });
                            setResetNewPwd('');
                            setResetForceChange(true);
                            setCopiedResetPwd(false);
                          }}
                          title="Cấp lại mật khẩu"
                          className="h-8 w-8 rounded-md bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border border-amber-200 transition inline-flex items-center justify-center cursor-pointer shrink-0 interactive-tile"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSoftDelete(m)}
                          title="Xóa tạm tài khoản (khôi phục trong 12h)"
                          className="h-8 w-8 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition inline-flex items-center justify-center cursor-pointer shrink-0 interactive-tile"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Ledger Table */}
            <div className="hidden md:block flex-1 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700 w-12">
                      STT
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 min-w-[200px]">
                      Nhân viên / Chức danh
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700">
                      Tài khoản
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Trạng thái
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Online
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Số HĐ
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-right border-r border-slate-700">
                      DT trước thuế
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-right border-r border-slate-700">
                      Công nợ chưa thu
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center min-w-[240px]">
                      Điều hành &amp; Quản trị
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {loading && filteredActive.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        Đang tải danh sách tài khoản thành viên...
                      </td>
                    </tr>
                  ) : filteredActive.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="py-12 text-center text-slate-400">
                        <p className="text-sm font-semibold text-slate-600">
                          {search.trim()
                            ? `Không tìm thấy tài khoản thành viên khớp "${search.trim()}"`
                            : 'Chưa có tài khoản thành viên nào. Bấm "Cấp tài khoản thành viên" để tạo tài khoản nhân viên.'}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredActive.map((m, idx) => {
                      const mRecords = m.records || [];
                      let totalPreTax = 0;
                      let unpaid = 0;
                      mRecords.forEach((rec) => {
                        const cm = computeRecordMetrics(rec, 'ALL');
                        totalPreTax += cm.feePreTax;
                        if (!cm.isPaid) unpaid += cm.feeAfterTax;
                      });
                      const isOnline = Boolean(
                        m.lastActiveAt &&
                          nowMs - new Date(m.lastActiveAt).getTime() <= ONLINE_ACTIVE_WINDOW_MS
                      );
                      const onlineDuration = isOnline
                        ? formatOnlineDuration(m.sessionStartedAt)
                        : '';

                      return (
                        <tr key={m.username} className="hover:bg-slate-50 transition-colors">
                          <td className="px-3 py-3 text-center font-semibold text-slate-500 border-r border-slate-100">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-3 border-r border-slate-100">
                            <div className="font-bold text-slate-900">
                              {m.displayName || m.username}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-[260px] 2xl:max-w-[400px]">
                              {[m.employeeCode, m.jobTitle || 'Nhân viên KD', m.workplace]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          </td>
                          <td className="px-3 py-3 font-mono font-semibold text-blue-700 border-r border-slate-100 whitespace-nowrap">
                            <div>@{m.username}</div>
                            {m.phoneNumber ? (
                              <div className="text-[10px] font-medium text-slate-500 inline-flex items-center gap-1 mt-0.5">
                                <Phone className="w-2.5 h-2.5 text-emerald-600" />
                                <span>{m.phoneNumber}</span>
                              </div>
                            ) : (
                              <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                                Chưa có SĐT
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-3 text-center border-r border-slate-100 whitespace-nowrap">
                            {m.isLocked ? (
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700">
                                <Lock className="w-3 h-3" />
                                <span>Tạm khóa</span>
                              </span>
                            ) : isOnline ? (
                              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                Online
                              </span>
                            ) : (
                              <span className="text-[11px] font-medium text-slate-500">
                                Offline
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-3 py-3 text-center text-[11px] font-medium border-r border-slate-100 whitespace-nowrap ${
                              isOnline ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {isOnline ? onlineDuration || 'Vừa truy cập' : '—'}
                          </td>
                          <td className="px-3 py-3 text-center font-bold text-slate-900 border-r border-slate-100">
                            {mRecords.length}
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-blue-700 border-r border-slate-100 whitespace-nowrap">
                            {formatVND(totalPreTax)}
                          </td>
                          <td className="px-3 py-3 text-right font-semibold text-amber-700 border-r border-slate-100 whitespace-nowrap">
                            {formatVND(unpaid)}
                          </td>
                          <td className="px-3 py-3 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => onInspectMember(m)}
                                className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200 text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap interactive-tile"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Giám sát bảng</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setEditTarget({
                                    username: m.username,
                                    displayName: m.displayName || m.username,
                                    employeeCode: m.employeeCode || '',
                                    phoneNumber: m.phoneNumber || '',
                                    jobTitle: m.jobTitle || '',
                                    workplace: m.workplace || '',
                                  })
                                }
                                title="Sửa họ tên, mã NV, SĐT, chức danh, đơn vị"
                                className="h-7 w-7 rounded-md bg-slate-50 hover:bg-slate-200 text-slate-700 border border-slate-200 transition inline-flex items-center justify-center cursor-pointer interactive-tile"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleToggleLockMember(m)}
                                title={m.isLocked ? 'Mở khóa tài khoản' : 'Tạm khóa tài khoản'}
                                className={`h-7 w-7 rounded-md border transition inline-flex items-center justify-center cursor-pointer interactive-tile ${
                                  m.isLocked
                                    ? 'bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border-emerald-200'
                                    : 'bg-slate-50 hover:bg-amber-500 text-slate-700 hover:text-white border-slate-200'
                                }`}
                              >
                                {m.isLocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({
                                    username: m.username,
                                    displayName: m.displayName || m.username,
                                    phoneNumber: m.phoneNumber || '',
                                    isLocked: Boolean(m.isLocked),
                                  });
                                  setResetNewPwd('');
                                  setResetForceChange(true);
                                  setCopiedResetPwd(false);
                                }}
                                title={
                                  m.isLocked
                                    ? 'Mở khóa và cấp lại mật khẩu mới'
                                    : 'Cấp lại mật khẩu cho tài khoản này'
                                }
                                className={`h-7 px-2 rounded-md border text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap interactive-tile ${
                                  m.isLocked
                                    ? 'bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border-rose-200'
                                    : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border-amber-200'
                                }`}
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>MK</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSoftDelete(m)}
                                title="Xóa tạm tài khoản (khôi phục trong 12h)"
                                className="h-7 w-7 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition inline-flex items-center justify-center cursor-pointer interactive-tile"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: TEAM PERFORMANCE LEADERBOARD & SERVICE MIX */}
        {activeTab === 'teamStats' && (
          <div className="p-4 space-y-4">
            {/* 6-Month Aggregated Team Trend */}
            {teamMonthlyTrend.points.length > 0 && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2 tabular-nums">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <BarChart3 className="w-4 h-4 text-[#005aab]" />
                    <span>Xu hướng doanh số &amp; thu tiền toàn đội (6 kỳ gần nhất)</span>
                  </div>
                  <div className="flex items-center gap-3 text-[10px] font-medium text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-[#005aab] inline-block" />
                      <span>DT trước thuế</span>
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="w-2 h-2 rounded-[2px] bg-emerald-600 inline-block" />
                      <span>Đã thu</span>
                    </span>
                    {teamPeriod !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setTeamPeriod('ALL')}
                        className="text-[#005aab] font-semibold hover:underline cursor-pointer"
                      >
                        Xem tất cả kỳ
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-6 gap-2 items-end h-[86px] border-b border-slate-200 pb-1.5">
                  {teamMonthlyTrend.points.map((pt) => {
                    const isSelected = teamPeriod === pt.ym;
                    const revH =
                      teamMonthlyTrend.maxVal > 0
                        ? Math.max(pt.feePreTax > 0 ? 8 : 3, Math.round((pt.feePreTax / teamMonthlyTrend.maxVal) * 100))
                        : 3;
                    const paidH =
                      teamMonthlyTrend.maxVal > 0
                        ? Math.max(pt.paidAmount > 0 ? 8 : 3, Math.round((pt.paidAmount / teamMonthlyTrend.maxVal) * 100))
                        : 3;
                    return (
                      <button
                        key={pt.ym}
                        type="button"
                        onClick={() => setTeamPeriod(isSelected ? 'ALL' : pt.ym)}
                        title={`Tháng ${pt.fullLabel} (${pt.count} HĐ) • DT: ${formatVND(pt.feePreTax)} • Đã thu: ${formatVND(pt.paidAmount)}`}
                        className={`h-full flex flex-col justify-end items-center rounded px-1 pt-1 cursor-pointer interactive-tile ${
                          isSelected ? 'bg-blue-50 ring-1 ring-inset ring-blue-300' : 'hover:bg-white'
                        }`}
                      >
                        <span className="text-[9.5px] font-semibold text-slate-600 truncate max-w-full mb-1">
                          {pt.feePreTax >= 1_000_000
                            ? `${Math.round(pt.feePreTax / 1_000_000)}tr`
                            : pt.feePreTax >= 1_000
                              ? `${Math.round(pt.feePreTax / 1_000)}k`
                              : '0'}
                        </span>
                        <div className="w-full flex-1 flex items-end justify-center gap-1 min-h-0">
                          <div
                            className={`w-3 rounded-t-[2px] ${pt.feePreTax > 0 ? 'bg-[#005aab]' : 'bg-slate-200'}`}
                            style={{ height: `${revH}%` }}
                          />
                          <div
                            className={`w-3 rounded-t-[2px] ${pt.paidAmount > 0 ? 'bg-emerald-600' : 'bg-slate-200'}`}
                            style={{ height: `${paidH}%` }}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-6 gap-2 text-center text-[10px]">
                  {teamMonthlyTrend.points.map((pt) => (
                    <span
                      key={`${pt.ym}_lbl`}
                      className={teamPeriod === pt.ym ? 'font-bold text-[#005aab]' : 'text-slate-600'}
                    >
                      {pt.label}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {teamLeaderboard.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 tabular-nums">
                {/* Visual Member Revenue vs Collected Comparison */}
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                      <BarChart3 className="w-4 h-4 text-[#005aab]" />
                      <span>So sánh Doanh số &amp; Đã thu theo nhân viên</span>
                    </div>
                    <div className="flex items-center gap-2.5 text-[10px] font-medium text-slate-600 shrink-0">
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-[2px] bg-[#005aab] inline-block" />
                        <span>DT trước thuế</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="w-2 h-2 rounded-[2px] bg-emerald-600 inline-block" />
                        <span>Đã thu</span>
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {(() => {
                      const topMembers = teamLeaderboard.slice(0, 6);
                      const maxTeamAmount = topMembers.reduce(
                        (m, r) => Math.max(m, r.feePreTax, r.paidAmount),
                        0
                      );
                      return topMembers.map((row, idx) => {
                        const revWidth =
                          maxTeamAmount > 0
                            ? Math.max(row.feePreTax > 0 ? 3 : 0, Math.round((row.feePreTax / maxTeamAmount) * 100))
                            : 0;
                        const paidWidth =
                          maxTeamAmount > 0
                            ? Math.max(row.paidAmount > 0 ? 3 : 0, Math.round((row.paidAmount / maxTeamAmount) * 100))
                            : 0;
                        return (
                          <button
                            key={row.member.username}
                            type="button"
                            onClick={() => onInspectMember(row.member)}
                            title="Nhấn để xem chi tiết bảng hợp đồng của nhân viên này"
                            className="w-full text-left px-2.5 py-1.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 transition cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] mb-1">
                              <span className="font-semibold text-slate-900 truncate">
                                #{idx + 1} {row.member.displayName || row.member.username}
                              </span>
                              <span className="flex items-center gap-2 shrink-0">
                                <span className="font-bold text-[#005aab]">
                                  {formatVND(row.feePreTax)}
                                </span>
                                <span className="text-slate-300">·</span>
                                <span className="font-semibold text-emerald-700">
                                  {formatVND(row.paidAmount)}
                                </span>
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#005aab] transition-all"
                                  style={{ width: `${revWidth}%` }}
                                />
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-600 transition-all"
                                  style={{ width: `${paidWidth}%` }}
                                />
                              </div>
                            </div>
                          </button>
                        );
                      });
                    })()}
                  </div>
                </div>

                {/* Team Collection Progress & Top Services Visual Bars */}
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-800">
                        Tiến độ thu tiền toàn đội
                      </span>
                      <span className="text-xs font-bold text-emerald-700">
                        {teamTotals.feeAfterTax > 0
                          ? Math.round((teamTotals.paidAmount / teamTotals.feeAfterTax) * 1000) / 10
                          : 0}
                        % đã thu
                      </span>
                    </div>
                    {(() => {
                      const paidPct =
                        teamTotals.feeAfterTax > 0
                          ? Math.round((teamTotals.paidAmount / teamTotals.feeAfterTax) * 1000) / 10
                          : 0;
                      const debtPct = Math.max(0, Math.round((100 - paidPct) * 10) / 10);
                      return (
                        <>
                          <div className="w-full h-2.5 rounded-full bg-slate-200 overflow-hidden flex">
                            {paidPct > 0 && (
                              <div
                                className="h-full bg-emerald-600 transition-all"
                                style={{ width: `${paidPct}%` }}
                              />
                            )}
                            {debtPct > 0 && (
                              <div
                                className="h-full bg-amber-500 transition-all"
                                style={{ width: `${debtPct}%` }}
                              />
                            )}
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-[11px] pt-0.5">
                            <div className="px-2.5 py-1.5 rounded-md bg-white border border-slate-200 flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1.5 text-slate-600">
                                <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />
                                <span>Đã thu</span>
                              </span>
                              <span className="font-bold text-emerald-700">
                                {formatVND(teamTotals.paidAmount)}
                              </span>
                            </div>
                            <div className="px-2.5 py-1.5 rounded-md bg-white border border-slate-200 flex items-center justify-between gap-1">
                              <span className="inline-flex items-center gap-1.5 text-slate-600">
                                <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
                                <span>Công nợ</span>
                              </span>
                              <span className="font-bold text-amber-700">
                                {formatVND(teamTotals.unpaidAmount)}
                              </span>
                            </div>
                          </div>
                        </>
                      );
                    })()}
                  </div>

                  {teamServiceBreakdown.length > 0 && (
                    <div className="space-y-1.5 pt-2 border-t border-slate-200">
                      <div className="text-[11px] font-bold text-slate-700">
                        Top dịch vụ đóng góp doanh số toàn đội
                      </div>
                      {teamServiceBreakdown.slice(0, 4).map((svc, sIdx) => {
                        const maxSvc = teamServiceBreakdown[0]?.revenuePreTax || 0;
                        const w =
                          maxSvc > 0
                            ? Math.max(4, Math.round((svc.revenuePreTax / maxSvc) * 100))
                            : 0;
                        const fill =
                          sIdx === 0
                            ? 'bg-[#005aab]'
                            : sIdx === 1
                              ? 'bg-sky-600'
                              : sIdx === 2
                                ? 'bg-emerald-600'
                                : 'bg-indigo-500';
                        return (
                          <div key={svc.service} className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-medium text-slate-800 truncate">
                                {svc.service}
                              </span>
                              <span className="flex items-center gap-1.5 shrink-0">
                                <span className="font-semibold text-slate-900">
                                  {formatVND(svc.revenuePreTax)}
                                </span>
                                <span className="text-[10px] text-slate-500 w-9 text-right">
                                  {svc.sharePct}%
                                </span>
                              </span>
                            </div>
                            <div className="w-full h-1.5 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${fill} transition-all`}
                                style={{ width: `${w}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700 w-12">
                      Hạng
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 min-w-[175px]">
                      Nhân viên
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Số HĐ
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-right border-r border-slate-700">
                      DT DV trước thuế
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-right border-r border-slate-700">
                      Đã thu (Sau thuế)
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-right border-r border-slate-700">
                      Công nợ
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Tỷ lệ thu
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-right border-r border-slate-700">
                      Lương ĐG + HH
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 min-w-[170px]">
                      Dịch vụ chủ lực
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {teamLeaderboard.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-400">
                        Chưa có dữ liệu từ tài khoản thành viên.
                      </td>
                    </tr>
                  ) : (
                    teamLeaderboard.map((row, idx) => {
                      const rankBadge =
                        idx === 0
                          ? 'bg-amber-400 text-slate-950'
                          : idx === 1
                            ? 'bg-slate-300 text-slate-900'
                            : idx === 2
                              ? 'bg-orange-300 text-slate-950'
                              : 'bg-slate-100 text-slate-700';

                      return (
                        <tr key={row.member.username} className="hover:bg-slate-50 transition">
                          <td className="px-3 py-2.5 text-center border-r border-slate-100">
                            <span
                              className={`inline-flex items-center justify-center w-6 h-6 rounded-md text-[11px] font-bold ${rankBadge}`}
                            >
                              {idx + 1}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-100">
                            <div className="font-bold text-slate-900">
                              {row.member.displayName || row.member.username}
                            </div>
                            <div className="text-[11px] font-mono text-blue-700">
                              @{row.member.username}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800 border-r border-slate-100">
                            {row.contractCount}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-blue-700 border-r border-slate-100 whitespace-nowrap">
                            {formatVND(row.feePreTax)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-emerald-700 border-r border-slate-100 whitespace-nowrap">
                            {formatVND(row.paidAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold text-amber-700 border-r border-slate-100 whitespace-nowrap">
                            {formatVND(row.unpaidAmount)}
                          </td>
                          <td className="px-3 py-2.5 text-center border-r border-slate-100">
                            <div className="inline-flex flex-col items-center gap-1">
                              <span
                                className={`text-[11px] font-bold leading-none ${
                                  row.collectionRatePct >= 80
                                    ? 'text-emerald-700'
                                    : row.collectionRatePct >= 40
                                      ? 'text-amber-700'
                                      : 'text-slate-600'
                                }`}
                              >
                                {row.collectionRatePct}%
                              </span>
                              <div className="w-14 h-1.5 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.collectionRatePct >= 80
                                      ? 'bg-emerald-600'
                                      : row.collectionRatePct >= 40
                                        ? 'bg-amber-500'
                                        : 'bg-slate-400'
                                  }`}
                                  style={{ width: `${Math.min(100, Math.max(0, row.collectionRatePct))}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-indigo-700 border-r border-slate-100 whitespace-nowrap">
                            {formatVND(row.netSalaryTotal)}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-100">
                            {row.topServices.length === 0 ? (
                              <span className="text-slate-400">—</span>
                            ) : (
                              <div className="text-[11px] text-slate-700 truncate max-w-[230px] 2xl:max-w-[380px]">
                                {row.topServices.map((s) => `${s.name} (${s.count})`).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onInspectMember(row.member)}
                              className="px-2.5 py-1 rounded bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200 text-[11px] font-semibold transition cursor-pointer whitespace-nowrap"
                            >
                              Xem bảng
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {teamServiceBreakdown.length > 0 && (
              <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                  <BarChart3 className="w-4 h-4 text-[#005aab]" />
                  <span>Cơ cấu sản lượng &amp; doanh thu theo loại dịch vụ</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-2 tabular-nums">
                  {teamServiceBreakdown.map((item) => (
                    <div
                      key={item.service}
                      className="px-3 py-2.5 rounded-md bg-white border border-slate-200 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {item.service}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {item.count} lượt HĐ · {item.sharePct}% tỷ trọng
                        </div>
                      </div>
                      <div className="text-xs font-bold text-blue-700 whitespace-nowrap shrink-0">
                        {formatVND(item.revenuePreTax)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* NEW TAB: TEAM-WIDE ALERTS RADAR */}
        {activeTab === 'teamAlerts' && (
          <div className="p-4 space-y-3.5 flex-1 flex flex-col tabular-nums">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {(
                [
                  {
                    id: 'UNPAID' as TeamAlertCategory,
                    label: 'Công nợ chờ thu',
                    count: teamAlertsData.unpaid.length,
                    cls: 'text-amber-700',
                  },
                  {
                    id: 'UNBILLED' as TeamAlertCategory,
                    label: 'Chưa xuất hóa đơn',
                    count: teamAlertsData.unbilled.length,
                    cls: 'text-rose-700',
                  },
                  {
                    id: 'RENEWAL' as TeamAlertCategory,
                    label: 'Hết hạn / Sắp hết hạn',
                    count: teamAlertsData.renewal.length,
                    cls: 'text-rose-700',
                  },
                  {
                    id: 'DOCS' as TeamAlertCategory,
                    label: 'Thiếu hồ sơ / Chưa ký',
                    count: teamAlertsData.docs.length,
                    cls: 'text-[#005aab]',
                  },
                ] as const
              ).map((card) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setAlertCategory(card.id)}
                  className={`p-3 rounded-lg border text-left cursor-pointer interactive-tile ${
                    alertCategory === card.id
                      ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-200'
                      : 'bg-white hover:bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="text-[11px] font-medium text-slate-500">{card.label}</div>
                  <div className={`text-lg font-bold mt-0.5 ${card.cls}`}>{card.count} HĐ</div>
                </button>
              ))}
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-semibold text-slate-700">Lọc nhân viên:</span>
                <select
                  value={alertMemberFilter}
                  onChange={(e) => setAlertMemberFilter(e.target.value)}
                  className="h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-800"
                >
                  <option value="ALL">Tất cả thành viên ({activeSubAccounts.length})</option>
                  {activeSubAccounts.map((acc) => (
                    <option key={acc.username} value={acc.username}>
                      {acc.displayName || acc.username} (@{acc.username})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleExportTeamAlertsExcel}
                className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer interactive-tile"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Xuất Excel cảnh báo</span>
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-x-auto max-h-[54vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="px-3 py-2 font-semibold text-center border-r border-slate-700 w-10">STT</th>
                    <th className="px-3 py-2 font-semibold border-r border-slate-700 min-w-[140px]">Nhân viên</th>
                    <th className="px-3 py-2 font-semibold border-r border-slate-700 min-w-[200px]">Khách hàng / MST</th>
                    <th className="px-3 py-2 font-semibold border-r border-slate-700">Dịch vụ</th>
                    <th className="px-3 py-2 font-semibold border-r border-slate-700">Tình trạng</th>
                    <th className="px-3 py-2 font-semibold text-right border-r border-slate-700">Sau thuế</th>
                    <th className="px-3 py-2 font-semibold text-center">Mở bảng</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {teamAlertsData.currentRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-400">
                        Không có hợp đồng nào thuộc nhóm cảnh báo này.
                      </td>
                    </tr>
                  ) : (
                    teamAlertsData.currentRows.slice(0, 150).map((row, idx) => (
                      <tr key={row.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-3 py-2 text-center text-slate-500 border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-100">
                          <div className="font-semibold text-slate-900">
                            {row.member.displayName || row.member.username}
                          </div>
                          <div className="text-[10px] font-mono text-blue-700">
                            @{row.member.username}
                          </div>
                        </td>
                        <td className="px-3 py-2 border-r border-slate-100">
                          <div className="font-semibold text-slate-900 truncate max-w-[260px]">
                            {row.rec.customerName || 'Khách hàng lẻ'}
                          </div>
                          {row.rec.taxId && (
                            <div className="text-[10px] font-mono text-slate-500">MST: {row.rec.taxId}</div>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-700 border-r border-slate-100 truncate max-w-[180px]">
                          {row.services.join(', ') || '—'}
                        </td>
                        <td className="px-3 py-2 border-r border-slate-100">
                          <div
                            className={`font-semibold ${
                              row.severity === 'high'
                                ? 'text-rose-700'
                                : row.severity === 'warn'
                                  ? 'text-amber-700'
                                  : 'text-[#005aab]'
                            }`}
                          >
                            {row.statusTag}
                          </div>
                          <div className="text-[10px] text-slate-500">{row.daysInfo}</div>
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-slate-900 border-r border-slate-100 whitespace-nowrap">
                          {formatVND(row.amountAfterTax)}
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => onInspectMember(row.member)}
                            className="px-2.5 py-1 rounded bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200 text-[11px] font-semibold cursor-pointer interactive-tile"
                          >
                            Vào bảng NV
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: RECOVERABLE DELETED ACCOUNTS (12H) */}
        {activeTab === 'deleted' && (
          <div className="p-4 space-y-3">
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Tài khoản thành viên đã xóa được lưu giữ tạm trong <strong>12 giờ</strong> để khôi phục nguyên vẹn hợp đồng và danh mục. Sau 12 giờ dữ liệu sẽ tự động xóa vĩnh viễn.
              </span>
            </div>

            <div className="rounded-lg border border-slate-200 overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700 w-12">
                      STT
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 min-w-[180px]">
                      Thành viên
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700">
                      Tài khoản
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Số HĐ lưu trữ
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700">
                      Thời gian còn lại
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredDeleted.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-slate-400">
                        Không có tài khoản thành viên nào đang chờ khôi phục trong 12 giờ qua.
                      </td>
                    </tr>
                  ) : (
                    filteredDeleted.map((m, idx) => (
                      <tr key={m.username} className="hover:bg-amber-50/40 transition">
                        <td className="px-3 py-2.5 text-center font-semibold text-slate-500 border-r border-slate-100">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2.5 font-bold text-slate-900 border-r border-slate-100">
                          {m.displayName}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-semibold text-blue-700 border-r border-slate-100 whitespace-nowrap">
                          @{m.username}
                        </td>
                        <td className="px-3 py-2.5 text-center font-bold text-slate-800 border-r border-slate-100">
                          {(m.records || []).length}
                        </td>
                        <td className="px-3 py-2.5 text-center border-r border-slate-100">
                          <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-bold">
                            {formatRemainingRestoreTime(m.deletedAt)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => handleRestore(m)}
                            className="px-3 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Khôi phục ngay</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: SYSTEM AUDIT LOGS (ADMIN ONLY) */}
        {activeTab === 'auditLogs' && (
          <div className="p-4 space-y-3.5 flex-1 flex flex-col">
            {/* Compact Audit Summary Strip */}
            <div className="rounded-lg border border-slate-200 overflow-hidden bg-white">
              <div className="grid grid-cols-2 lg:grid-cols-4 -mt-px -ml-px tabular-nums">
                <div className="px-3.5 py-2.5 border-t border-l border-slate-200 bg-white">
                  <div className="text-[11px] font-medium text-slate-500">Tổng sự kiện đã ghi</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {auditSummaryStats.total} dòng
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Khớp bộ lọc: {filteredAuditLogs.length}
                  </div>
                </div>

                <div className="px-3.5 py-2.5 border-t border-l border-slate-200 bg-white">
                  <div className="text-[11px] font-medium text-slate-500">Phát sinh hôm nay</div>
                  <div className="text-base font-bold text-[#005aab] mt-0.5">
                    {auditSummaryStats.todayCount} thao tác
                  </div>
                  <div className="text-[11px] text-slate-500">Tự động cập nhật theo thao tác</div>
                </div>

                <div className="px-3.5 py-2.5 border-t border-l border-slate-200 bg-white">
                  <div className="text-[11px] font-medium text-slate-500">
                    Hợp đồng &amp; Thanh toán
                  </div>
                  <div className="text-base font-bold text-emerald-700 mt-0.5">
                    {auditSummaryStats.contractPaymentCount} sự kiện
                  </div>
                  <div className="text-[11px] text-slate-500">Thêm mới, chỉnh sửa, thu tiền</div>
                </div>

                <div className="px-3.5 py-2.5 border-t border-l border-slate-200 bg-white">
                  <div className="text-[11px] font-medium text-slate-500">Bảo mật &amp; Tài khoản</div>
                  <div className="text-base font-bold text-rose-700 mt-0.5">
                    {auditSummaryStats.securityAccountCount} sự kiện
                  </div>
                  <div className="text-[11px] text-slate-500">Đăng nhập, khóa TK, đổi/cấp MK</div>
                </div>
              </div>
            </div>

            {/* Filter & Export Controls */}
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={auditAccountFilter}
                  onChange={(e) => {
                    setAuditAccountFilter(e.target.value);
                    setAuditVisibleLimit(120);
                  }}
                  className="h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-800"
                  aria-label="Lọc theo tài khoản"
                >
                  <option value="ALL">Tất cả tài khoản ({auditAccountsList.length})</option>
                  {auditAccountsList.map((acc) => (
                    <option key={acc.username} value={acc.username}>
                      {acc.displayName || acc.username} (@{acc.username})
                    </option>
                  ))}
                </select>

                <select
                  value={auditCategoryFilter}
                  onChange={(e) => {
                    setAuditCategoryFilter(e.target.value as 'ALL' | AuditActionCategory);
                    setAuditVisibleLimit(120);
                  }}
                  className="h-8 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-medium text-slate-800"
                  aria-label="Lọc theo phân loại thao tác"
                >
                  <option value="ALL">Tất cả phân loại thao tác</option>
                  {(Object.keys(AUDIT_CATEGORY_META) as AuditActionCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {AUDIT_CATEGORY_META[cat].label}
                    </option>
                  ))}
                </select>

                {(auditAccountFilter !== 'ALL' ||
                  auditCategoryFilter !== 'ALL' ||
                  search.trim() !== '') && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuditAccountFilter('ALL');
                      setAuditCategoryFilter('ALL');
                      setSearch('');
                    }}
                    className="h-8 px-2.5 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Xóa bộ lọc
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleExportAuditLogsExcel}
                  className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Xuất Excel nhật ký</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleClearOldAuditLogs(30)}
                  className="h-8 px-2.5 rounded-md bg-white hover:bg-amber-50 text-amber-800 border border-amber-300 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  Xóa &gt; 30 ngày
                </button>
                <button
                  type="button"
                  onClick={() => handleClearOldAuditLogs()}
                  className="h-8 px-2.5 rounded-md bg-white hover:bg-red-50 text-rose-700 border border-rose-200 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  Dọn tất cả
                </button>
              </div>
            </div>

            {/* Mobile Audit Log Cards */}
            <div className="md:hidden space-y-2 tabular-nums">
              {filteredAuditLogs.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 border border-slate-200 rounded-lg bg-white">
                  Chưa có bản ghi nhật ký nào khớp điều kiện lọc.
                </div>
              ) : (
                filteredAuditLogs.slice(0, auditVisibleLimit).map((log) => {
                  const catMeta = AUDIT_CATEGORY_META[log.category] || AUDIT_CATEGORY_META.config;
                  const isProxyAction =
                    Boolean(log.actorUsername) &&
                    Boolean(log.targetUsername) &&
                    log.actorUsername !== log.targetUsername;

                  return (
                    <div
                      key={log.id}
                      className="p-3 rounded-lg border border-slate-200 bg-white space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold ${catMeta.badgeClass}`}
                        >
                          {catMeta.label}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                          {formatDateTimeVN(log.timestamp)}
                        </span>
                      </div>

                      <div className="text-xs font-bold text-slate-900">{log.action}</div>
                      <div className="text-xs text-slate-700">{log.summary}</div>
                      {log.details && (
                        <div className="text-[11px] text-slate-500 bg-slate-50 rounded px-2 py-1 border border-slate-200 break-words">
                          {log.details}
                        </div>
                      )}

                      <div className="pt-1 flex flex-wrap items-center justify-between gap-1 text-[11px] text-slate-500 border-t border-slate-100">
                        <span>
                          Thực hiện:{' '}
                          <strong className="text-slate-800">
                            {log.actorDisplayName || log.actorUsername}
                          </strong>{' '}
                          <span className="font-mono text-blue-700">@{log.actorUsername}</span>
                        </span>
                        <span>
                          TK:{' '}
                          <span className="font-mono font-semibold text-slate-700">
                            @{log.targetUsername}
                          </span>
                          {isProxyAction && (
                            <span className="ml-1 text-amber-700 font-semibold">(Thao tác hộ)</span>
                          )}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Desktop Audit Log Table */}
            <div className="hidden md:block rounded-lg border border-slate-200 overflow-x-auto max-h-[58vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs tabular-nums">
                <thead className="sticky-thead text-[11px]">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 whitespace-nowrap w-[145px]">
                      Thời gian
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 whitespace-nowrap min-w-[160px]">
                      Người thao tác
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 whitespace-nowrap min-w-[150px]">
                      Tài khoản tác động
                    </th>
                    <th className="px-3 py-2.5 font-semibold text-center border-r border-slate-700 whitespace-nowrap w-[135px]">
                      Phân loại
                    </th>
                    <th className="px-3 py-2.5 font-semibold border-r border-slate-700 min-w-[190px]">
                      Hành động
                    </th>
                    <th className="px-3 py-2.5 font-semibold min-w-[280px]">
                      Nội dung &amp; Chi tiết thay đổi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredAuditLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-400">
                        Chưa có bản ghi nhật ký nào khớp điều kiện lọc.
                      </td>
                    </tr>
                  ) : (
                    filteredAuditLogs.slice(0, auditVisibleLimit).map((log) => {
                      const catMeta = AUDIT_CATEGORY_META[log.category] || AUDIT_CATEGORY_META.config;
                      const isProxyAction =
                        Boolean(log.actorUsername) &&
                        Boolean(log.targetUsername) &&
                        log.actorUsername !== log.targetUsername;

                      return (
                        <tr key={log.id} className="hover:bg-slate-50 transition-colors align-top">
                          <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600 border-r border-slate-100 whitespace-nowrap">
                            {formatDateTimeVN(log.timestamp)}
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-100">
                            <div className="font-semibold text-slate-900">
                              {log.actorDisplayName || log.actorUsername}
                            </div>
                            <div className="text-[11px] font-mono text-blue-700">
                              @{log.actorUsername}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 border-r border-slate-100">
                            <div className="font-semibold text-slate-800">
                              {log.targetDisplayName || log.targetUsername}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 flex items-center gap-1 flex-wrap">
                              <span>@{log.targetUsername}</span>
                              {isProxyAction && (
                                <span className="px-1 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-sans font-semibold">
                                  Thao tác hộ
                                </span>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2.5 text-center border-r border-slate-100 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${catMeta.badgeClass}`}
                            >
                              {catMeta.label}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-slate-900 border-r border-slate-100">
                            {log.action}
                          </td>
                          <td className="px-3 py-2.5 text-slate-700">
                            <div className="font-medium text-slate-800">{log.summary}</div>
                            {log.details && (
                              <div className="text-[11px] text-slate-500 mt-0.5 break-words">
                                {log.details}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredAuditLogs.length > auditVisibleLimit && (
              <div className="flex items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                <span>
                  Đang hiển thị {auditVisibleLimit}/{filteredAuditLogs.length} dòng mới nhất
                </span>
                <button
                  type="button"
                  onClick={() => setAuditVisibleLimit((prev) => prev + 120)}
                  className="px-3 py-1.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Tải thêm 120 dòng
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: ADMIN-ONLY TELEGRAM BOT MANAGEMENT */}
        {activeTab === 'telegramBot' && (
          <AiTelegramBotPanel
            isAdminUser={true}
            availableMembers={activeSubAccounts.map((m) => ({
              username: m.username,
              displayName: m.displayName || m.username,
            }))}
            ownerUsername={adminUsername}
            ownerDisplayName={adminDisplayName}
            services={DEFAULT_SERVICES}
            quotes={[]}
            customerDirectory={[]}
            savedPairedChats={savedPairedTelegramChats}
            onSavePairedChats={onSavePairedTelegramChats}
            showToast={showToast}
          />
        )}
        </div>
      </section>

      {/* Sub-modal: Edit Member Info */}
      {editTarget && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[105] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-5 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">
                Cập nhật thông tin · @{editTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveEditMember} className="mt-4 space-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Họ và tên nhân viên *
                </label>
                <input
                  type="text"
                  required
                  value={editTarget.displayName}
                  onChange={(e) =>
                    setEditTarget((prev) => (prev ? { ...prev, displayName: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Mã nhân viên
                  </label>
                  <input
                    type="text"
                    value={editTarget.employeeCode}
                    onChange={(e) =>
                      setEditTarget((prev) => (prev ? { ...prev, employeeCode: e.target.value } : null))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    Chức danh
                  </label>
                  <input
                    type="text"
                    value={editTarget.jobTitle}
                    onChange={(e) =>
                      setEditTarget((prev) => (prev ? { ...prev, jobTitle: e.target.value } : null))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Số điện thoại nhân viên
                </label>
                <input
                  type="tel"
                  value={editTarget.phoneNumber}
                  onChange={(e) =>
                    setEditTarget((prev) => (prev ? { ...prev, phoneNumber: e.target.value } : null))
                  }
                  placeholder="VD: 0912345678 (nhận MK khi quên mật khẩu)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Đơn vị / Địa bàn công tác
                </label>
                <input
                  type="text"
                  value={editTarget.workplace}
                  onChange={(e) =>
                    setEditTarget((prev) => (prev ? { ...prev, workplace: e.target.value } : null))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                />
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-1.5 rounded-lg btn-primary-vnpt text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sub-modal: Admin Reset Password */}
      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[105] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-5 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">
                Cấp Lại Mật Khẩu Tài Khoản Thành Viên
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleResetPasswordSubmit} className="mt-4 space-y-3">
              <div className="text-xs text-slate-600 space-y-1">
                <p>
                  Cấp mật khẩu mới cho tài khoản{' '}
                  <strong className="text-slate-900">
                    {resetTarget.displayName} (@{resetTarget.username})
                  </strong>
                  {resetTarget.isLocked ? ' (sẽ tự động mở khóa)' : ''}:
                </p>
                <p className="text-[11px] text-slate-500">
                  SĐT nhân viên:{' '}
                  <span className="font-mono font-semibold text-slate-800">
                    {resetTarget.phoneNumber || 'Chưa cập nhật'}
                  </span>
                </p>
              </div>

              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  required
                  minLength={4}
                  autoFocus
                  value={resetNewPwd}
                  onChange={(e) => {
                    setResetNewPwd(e.target.value);
                    setCopiedResetPwd(false);
                  }}
                  placeholder="Nhập MK mới hoặc bấm Tạo 8 số"
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    const rnd = generateRandomNumericPassword(8);
                    setResetNewPwd(rnd);
                    setResetForceChange(true);
                    setCopiedResetPwd(false);
                  }}
                  className="px-2.5 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                >
                  Ngẫu nhiên 8 số
                </button>
                {resetNewPwd && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(resetNewPwd);
                      setCopiedResetPwd(true);
                    }}
                    title="Sao chép mật khẩu"
                    className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer shrink-0"
                  >
                    {copiedResetPwd ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={resetForceChange}
                  onChange={(e) => setResetForceChange(e.target.checked)}
                  className="rounded border-slate-300 text-[#005aab]"
                />
                <span>Bắt buộc nhân viên đổi mật khẩu mới ngay khi đăng nhập</span>
              </label>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div>
                  {resetTarget.phoneNumber && resetNewPwd.trim().length >= 4 && (
                    <a
                      href={`sms:${resetTarget.phoneNumber}?body=${encodeURIComponent(
                        `[VNPT] Mat khau tam thoi cua tai khoan @${resetTarget.username} la: ${resetNewPwd.trim()}. Vui long dang nhap va doi mat khau moi ngay.`
                      )}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Mở ứng dụng SMS</span>
                    </a>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setResetTarget(null)}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={resetSubmitting}
                    className="px-4 py-1.5 rounded-lg btn-primary-vnpt text-xs font-bold cursor-pointer disabled:opacity-60"
                  >
                    {resetSubmitting ? 'Đang lưu...' : 'Cập nhật mật khẩu'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
