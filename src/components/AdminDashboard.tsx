import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  Download,
  Eye,
  FileSpreadsheet,
  History,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Trophy,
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
  ToastType,
  UserAccountData,
} from '../types';
import {
  computeRecordMetrics,
  createDefaultProfile,
  formatDateTimeVN,
  formatDateVN,
  formatOnlineDuration,
  formatPeriodLabel,
  formatRemainingRestoreTime,
  formatVND,
  parseRecordServices,
} from '../utils/formatters';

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
  onInspectMember: (member: UserAccountData) => Promise<void>;
  onRequestConfirm: (title: string, message: string, onOk: () => Promise<void> | void) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  adminDisplayName,
  adminUsername,
  onInspectMember,
  onRequestConfirm,
  showToast,
}) => {
  const [members, setMembers] = useState<UserAccountData[]>([]);
  const [activeTab, setActiveTab] = useState<'members' | 'teamStats' | 'deleted' | 'auditLogs'>(
    'members'
  );
  const [teamPeriod, setTeamPeriod] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Audit Log filters
  const [auditAccountFilter, setAuditAccountFilter] = useState<string>('ALL');
  const [auditCategoryFilter, setAuditCategoryFilter] = useState<'ALL' | AuditActionCategory>('ALL');
  const [auditVisibleLimit, setAuditVisibleLimit] = useState<number>(120);

  // Add Sub-Account Form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newJobTitle, setNewJobTitle] = useState('');
  const [creating, setCreating] = useState(false);

  // Reset Password sub-modal
  const [resetTarget, setResetTarget] = useState<{
    username: string;
    displayName: string;
    isLocked?: boolean;
  } | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState('');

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

    const matchKw = (m: UserAccountData) =>
      !kw ||
      m.username.toLowerCase().includes(kw) ||
      (m.displayName || '').toLowerCase().includes(kw) ||
      (m.employeeCode || '').toLowerCase().includes(kw) ||
      (m.jobTitle || '').toLowerCase().includes(kw);

    return {
      activeSubAccounts: activeAll,
      deletedSubAccounts: deletedAll,
      filteredActive: activeAll.filter(matchKw),
      filteredDeleted: deletedAll.filter(matchKw),
    };
  }, [subAccounts, search]);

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
    const filterByPeriod = (rec: ContractRecord) => {
      if (teamPeriod === 'ALL') return true;
      const m = computeRecordMetrics(rec, teamPeriod);
      return (
        m.contractMonth === teamPeriod ||
        (m.hasInvoiceDate && m.invoiceMonth === teamPeriod) ||
        (m.isPaid && m.paymentMonth === teamPeriod)
      );
    };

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

        feePreTax += m.feePreTax;
        equipFeePreTax += m.equipFeePreTax;
        feeAfterTax += m.feeAfterTax;
        if (!m.hasInvoiceDate) unbilledCount += 1;
        if (m.isPaid) paidAmount += m.feeAfterTax;
        else unpaidAmount += m.feeAfterTax;
        unitSalaryTotal += m.unitSalaryAmount;
        commissionTotal += m.commissionAmount;
        netSalaryTotal += m.netIncomeAmount;

        detailRows.push({ member, rec, metrics: m, services: svcs });

        const splitShare = svcs.length > 0 ? m.feePreTax / svcs.length : 0;
        svcs.forEach((svc) => {
          memberServiceCounts.set(svc, (memberServiceCounts.get(svc) || 0) + 1);
          const prev = serviceAggMap.get(svc) || { service: svc, count: 0, revenuePreTax: 0 };
          prev.count += 1;
          prev.revenuePreTax += splitShare;
          serviceAggMap.set(svc, prev);
        });
      });

      const topServices = Array.from(memberServiceCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([name, count]) => ({ name, count }));

      const collectionRatePct = feeAfterTax > 0 ? Math.round((paidAmount / feeAfterTax) * 100) : 0;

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

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    const uname = newUsername.trim().toLowerCase();
    const dname = newDisplayName.trim();
    const pwd = newPassword;

    if (!uname || !dname || pwd.length < 4) {
      showToast('Vui lòng nhập đầy đủ username, họ tên và mật khẩu (>= 4 ký tự).', 'error');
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
        details: newJobTitle.trim() ? `Chức danh: ${newJobTitle.trim()}` : undefined,
      });
      setNewUsername('');
      setNewDisplayName('');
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
    await saveFullUserData(resetTarget.username, {
      password: resetNewPwd,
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
      summary: `Admin đặt lại mật khẩu cho @${resetTarget.username}`,
    });
    showToast(
      `Đã cấp lại mật khẩu và mở khóa tài khoản @${resetTarget.username}.`,
      'success'
    );
    setResetTarget(null);
    setResetNewPwd('');
    await loadMembers(true);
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
            onClick={() => loadMembers(false)}
            className="h-9 inline-flex items-center gap-1.5 px-3 rounded-md bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-medium transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#005aab]' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </section>

      {/* EXECUTIVE KPI STRIP (SUB-ACCOUNTS ONLY) */}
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
          <div className="px-4 py-3 border-t border-l border-slate-200 bg-white">
            <div className="text-[11px] font-medium text-slate-500">
              Tài khoản thành viên đang hoạt động
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-slate-900 mt-1">
              {activeSubAccounts.length} tài khoản
            </div>
            <div className="text-[11px] text-emerald-700 font-medium mt-0.5">
              {onlineSubCount} đang Online · {deletedSubAccounts.length} chờ khôi phục
              {lockedSubCount > 0 && (
                <span className="text-rose-700 font-semibold"> · {lockedSubCount} đang khóa</span>
              )}
            </div>
          </div>

          <div className="px-4 py-3 border-t border-l border-slate-200 bg-white">
            <div className="text-[11px] font-medium text-slate-500">
              Doanh thu DV toàn đội (Trước thuế)
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-[#005aab] mt-1 truncate">
              {formatVND(teamTotals.feePreTax)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Tổng {teamTotals.contractCount} hợp đồng · Thiết bị {formatVND(teamTotals.equipFeePreTax)}
            </div>
          </div>

          <div className="px-4 py-3 border-t border-l border-slate-200 bg-white">
            <div className="text-[11px] font-medium text-slate-500">
              Công nợ chưa thu (Sau thuế)
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-amber-700 mt-1 truncate">
              {formatVND(teamTotals.unpaidAmount)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Đã thu {collectionPct}% · Chưa xuất HĐ: {teamTotals.unbilledCount} HĐ
            </div>
          </div>

          <div className="px-4 py-3 border-t border-l border-slate-200 bg-white">
            <div className="text-[11px] font-medium text-slate-500">
              Tổng Lương ĐG + Hoa hồng đội
            </div>
            <div className="text-lg sm:text-[19px] font-bold text-emerald-700 mt-1 truncate">
              {formatVND(teamTotals.netSalaryTotal)}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Đã thu tiền: {formatVND(teamTotals.paidAmount)}
            </div>
          </div>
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
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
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
        <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveTab('members')}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'members'
                  ? 'btn-primary-vnpt'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Danh sách tài khoản thành viên ({activeSubAccounts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('teamStats')}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'teamStats'
                  ? 'btn-primary-vnpt'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Xếp hạng &amp; Hiệu suất đội</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('deleted')}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'deleted'
                  ? 'bg-amber-600 text-white'
                  : 'bg-white hover:bg-amber-50 text-amber-800 border border-amber-300'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Khôi phục 12h ({deletedSubAccounts.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAuditVisibleLimit(120);
                setActiveTab('auditLogs');
              }}
              className={`h-8 px-3 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0 ${
                activeTab === 'auditLogs'
                  ? 'btn-primary-vnpt'
                  : 'bg-white hover:bg-slate-100 text-slate-700 border border-slate-300'
              }`}
            >
              <History className="w-3.5 h-3.5" />
              <span>Nhật ký thao tác ({allAuditLogs.length})</span>
            </button>
          </div>

          <div className="relative w-full xl:w-72 shrink-0">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                activeTab === 'auditLogs'
                  ? 'Tìm khách hàng, hành động, người thao tác...'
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
        </div>

        {/* TAB 1: SUB-ACCOUNTS DIRECTORY */}
        {activeTab === 'members' && (
          <div className="flex-1 flex flex-col">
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
                          className="flex-1 h-8 px-2.5 rounded-md bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200 text-[11px] font-semibold transition inline-flex items-center justify-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Giám sát số liệu</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget({
                              username: m.username,
                              displayName: m.displayName || m.username,
                              isLocked: Boolean(m.isLocked),
                            });
                            setResetNewPwd('');
                          }}
                          className={`h-8 px-2.5 rounded-md border text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                            m.isLocked
                              ? 'bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border-rose-200'
                              : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border-amber-200'
                          }`}
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>{m.isLocked ? 'Mở khóa & MK' : 'Cấp MK'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSoftDelete(m)}
                          title="Xóa tạm tài khoản (khôi phục trong 12h)"
                          className="h-8 w-8 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition inline-flex items-center justify-center cursor-pointer shrink-0"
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
                            @{m.username}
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
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onInspectMember(m)}
                                className="h-7 px-2.5 rounded-md bg-blue-50 hover:bg-[#005aab] text-[#005aab] hover:text-white border border-blue-200 text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                <span>Giám sát bảng số liệu</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({
                                    username: m.username,
                                    displayName: m.displayName || m.username,
                                    isLocked: Boolean(m.isLocked),
                                  });
                                  setResetNewPwd('');
                                }}
                                title={
                                  m.isLocked
                                    ? 'Mở khóa và cấp lại mật khẩu mới'
                                    : 'Cấp lại mật khẩu cho tài khoản này'
                                }
                                className={`h-7 px-2.5 rounded-md border text-[11px] font-semibold transition inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                                  m.isLocked
                                    ? 'bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border-rose-200'
                                    : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white border-amber-200'
                                }`}
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>{m.isLocked ? 'Mở khóa & MK' : 'Cấp MK'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSoftDelete(m)}
                                title="Xóa tạm tài khoản (khôi phục trong 12h)"
                                className="h-7 w-7 rounded-md bg-rose-50 hover:bg-rose-600 text-rose-600 hover:text-white border border-rose-200 transition inline-flex items-center justify-center cursor-pointer"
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
                            <span
                              className={`text-[11px] font-bold ${
                                row.collectionRatePct >= 80
                                  ? 'text-emerald-700'
                                  : row.collectionRatePct >= 40
                                    ? 'text-amber-700'
                                    : 'text-slate-600'
                              }`}
                            >
                              {row.collectionRatePct}%
                            </span>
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
      </section>

      {/* Sub-modal: Admin Reset Password */}
      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[105] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full p-5 border border-slate-200">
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
              <p className="text-xs text-slate-600">
                Nhập mật khẩu mới cho tài khoản{' '}
                <strong className="text-slate-900">
                  {resetTarget.displayName} (@{resetTarget.username})
                </strong>
                {resetTarget.isLocked ? ' (sẽ tự động mở khóa tài khoản sau khi lưu)' : ''}:
              </p>
              <input
                type="text"
                required
                minLength={4}
                autoFocus
                value={resetNewPwd}
                onChange={(e) => setResetNewPwd(e.target.value)}
                placeholder="Nhập mật khẩu mới (tối thiểu 4 ký tự)"
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg btn-primary-vnpt text-xs font-bold cursor-pointer"
                >
                  Cập nhật mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
