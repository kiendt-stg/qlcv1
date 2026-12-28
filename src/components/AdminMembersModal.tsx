import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  FileSpreadsheet,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Trophy,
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
import { appendAuditLog, listAllAdminMembers, saveFullUserData } from '../services/storage';
import { ContractRecord, ToastType, UserAccountData } from '../types';
import {
  computeRecordMetrics,
  createDefaultProfile,
  formatDateVN,
  formatOnlineDuration,
  formatPeriodLabel,
  formatRemainingRestoreTime,
  formatVND,
  generateRandomNumericPassword,
  isRecordVisibleInPeriod,
  isValidPhoneVN,
  normalizePhoneVN,
  parseRecordServices,
} from '../utils/formatters';

interface AdminMembersModalProps {
  open: boolean;
  initialTab?: 'active' | 'teamStats' | 'deleted';
  viewedMemberUsername: string;
  currentSessionStartedAt: string | null;
  onClose: () => void;
  onInspectMember: (member: UserAccountData) => Promise<void>;
  onExitMemberView: () => Promise<void>;
  onRequestConfirm: (title: string, message: string, onOk: () => Promise<void> | void) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AdminMembersModal: React.FC<AdminMembersModalProps> = ({
  open,
  initialTab = 'active',
  viewedMemberUsername,
  currentSessionStartedAt,
  onClose,
  onInspectMember,
  onExitMemberView,
  onRequestConfirm,
  showToast,
}) => {
  const [members, setMembers] = useState<UserAccountData[]>([]);
  const [viewMode, setViewMode] = useState<'active' | 'teamStats' | 'deleted'>('active');
  const [teamPeriod, setTeamPeriod] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  // Add Member Form
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPhoneNumber, setNewPhoneNumber] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Reset Password sub-modal
  const [resetTarget, setResetTarget] = useState<{
    username: string;
    displayName: string;
    phoneNumber?: string;
    isLocked?: boolean;
  } | null>(null);
  const [resetNewPwd, setResetNewPwd] = useState('');

  const loadMembers = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listAllAdminMembers();
      setMembers(list);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setViewMode(initialTab);
      loadMembers();
    }
  }, [open, initialTab, loadMembers]);

  const { activeMembers, deletedMembers } = useMemo(() => {
    const kw = search.trim().toLowerCase();
    const subAccounts = members.filter((m) => m.username !== 'admin' && m.role !== 'admin');
    const active = subAccounts.filter(
      (m) =>
        !m.deletedAt &&
        (!kw || m.username.includes(kw) || (m.displayName || '').toLowerCase().includes(kw))
    );
    const deleted = subAccounts.filter(
      (m) =>
        Boolean(m.deletedAt) &&
        (!kw || m.username.includes(kw) || (m.displayName || '').toLowerCase().includes(kw))
    );
    return { activeMembers: active, deletedMembers: deleted };
  }, [members, search]);

  const totalDeletedCount = useMemo(
    () =>
      members.filter(
        (m) => m.username !== 'admin' && m.role !== 'admin' && Boolean(m.deletedAt)
      ).length,
    [members]
  );

  const availableTeamPeriods = useMemo(() => {
    const set = new Set<string>();
    members.forEach((m) => {
      if (m.username === 'admin' || m.role === 'admin' || m.deletedAt) return;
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
  }, [members]);

  const { teamLeaderboard, teamTotals, teamServiceBreakdown, teamDetailRows } = useMemo(() => {
    const filterByPeriod = (rec: ContractRecord) => isRecordVisibleInPeriod(rec, teamPeriod);

    const serviceAggMap = new Map<string, { service: string; count: number; revenuePreTax: number }>();
    const detailRows: Array<{
      member: UserAccountData;
      rec: ContractRecord;
      metrics: ReturnType<typeof computeRecordMetrics>;
      services: string[];
    }> = [];

    const rows = activeMembers.map((member) => {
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
  }, [activeMembers, teamPeriod]);

  if (!open) return null;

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

    const newMember: UserAccountData = {
      username: uname,
      displayName: dname,
      password: pwd,
      role: 'member',
      ...createDefaultProfile({ phoneNumber: phone }),
      records: [],
      services: [...DEFAULT_SERVICES],
      docStatuses: [...DEFAULT_DOC_STATUSES],
      lockedPeriods: {},
      googleClientId: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    await saveFullUserData(uname, newMember);
    void appendAuditLog(uname, {
      actorUsername: 'admin',
      actorDisplayName: 'Quản trị viên',
      targetUsername: uname,
      targetDisplayName: dname,
      category: 'account',
      action: 'Cấp tài khoản thành viên mới',
      summary: `Admin khởi tạo tài khoản @${uname} (${dname})${phone ? ` · SĐT: ${phone}` : ''}`,
    });
    setNewUsername('');
    setNewDisplayName('');
    setNewPhoneNumber('');
    setNewPassword('');
    showToast(`Đã thêm thành viên "${dname}" (@${uname}).`, 'success');
    await loadMembers();
  };

  const handleResetPasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget || resetNewPwd.length < 4) {
      showToast('Mật khẩu mới tối thiểu 4 ký tự.', 'error');
      return;
    }
    const cleanPwd = resetNewPwd.trim();
    const is8DigitTemp = /^\d{8}$/.test(cleanPwd);
    await saveFullUserData(resetTarget.username, {
      password: cleanPwd,
      mustChangePassword: is8DigitTemp,
      passwordResetReason: is8DigitTemp ? 'admin_reset' : '',
      passwordResetAt: is8DigitTemp ? new Date().toISOString() : '',
      isLocked: false,
      failedLoginAttempts: 0,
      lockedAt: '',
      lockedUntil: '',
    });
    void appendAuditLog(resetTarget.username, {
      actorUsername: 'admin',
      actorDisplayName: 'Quản trị viên',
      targetUsername: resetTarget.username,
      targetDisplayName: resetTarget.displayName,
      category: 'security',
      action: resetTarget.isLocked ? 'Mở khóa & cấp lại mật khẩu' : 'Cấp lại mật khẩu',
      summary: `Admin đặt lại mật khẩu cho @${resetTarget.username}${is8DigitTemp ? ' (MK 8 số — bắt buộc đổi khi đăng nhập)' : ''}`,
    });
    showToast(`Đã cập nhật mật khẩu mới và mở khóa cho @${resetTarget.username}.`, 'success');
    setResetTarget(null);
    setResetNewPwd('');
    await loadMembers();
  };

  const handleSoftDelete = (m: UserAccountData) => {
    if (m.username === 'admin') return;
    onRequestConfirm(
      'Xóa tài khoản thành viên',
      `Tài khoản "${m.displayName}" (@${m.username}) sẽ được chuyển vào danh sách khôi phục trong 12 giờ trước khi xóa vĩnh viễn. Bạn có chắc chắn muốn xóa?`,
      async () => {
        await saveFullUserData(m.username, { deletedAt: new Date().toISOString() });
        void appendAuditLog(m.username, {
          actorUsername: 'admin',
          actorDisplayName: 'Quản trị viên',
          targetUsername: m.username,
          targetDisplayName: m.displayName || m.username,
          category: 'account',
          action: 'Xóa tạm tài khoản (12h)',
          summary: `Chuyển @${m.username} vào danh sách khôi phục 12 giờ`,
        });
        if (viewedMemberUsername === m.username) {
          await onExitMemberView();
        }
        showToast(
          `Đã xóa thành viên @${m.username}. Có thể khôi phục trong vòng 12 giờ.`,
          'warning'
        );
        await loadMembers();
      }
    );
  };

  const handleRestore = async (m: UserAccountData) => {
    await saveFullUserData(m.username, { deletedAt: null });
    void appendAuditLog(m.username, {
      actorUsername: 'admin',
      actorDisplayName: 'Quản trị viên',
      targetUsername: m.username,
      targetDisplayName: m.displayName || m.username,
      category: 'account',
      action: 'Khôi phục tài khoản',
      summary: `Admin khôi phục hoạt động cho @${m.username}`,
    });
    showToast(`Đã khôi phục tài khoản "${m.displayName}" (@${m.username}).`, 'success');
    await loadMembers();
  };

  const handleExportTeamExcel = () => {
    if (teamLeaderboard.length === 0) {
      showToast('Không có dữ liệu đội nhóm để xuất Excel.', 'warning');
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
      'Nhân viên': `TỔNG TOÀN ĐỘI (${teamTotals.memberCount} NV)`,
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
    XLSX.writeFile(wb, `Tong_Hop_Doanh_So_Doi_${suffix}.xlsx`);
    showToast('Đã xuất file Excel tổng hợp doanh số toàn đội!', 'success');
  };

  const now = Date.now();

  return (
    <>
      <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[92] flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
        <div className="bg-white rounded-2xl shadow-2xl max-w-6xl w-full p-5 sm:p-6 border border-slate-200 my-auto">
          <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-extrabold text-slate-900">
                  Quản Trị Thành Viên & Xem Bảng Số Liệu
                </h3>
                <p className="text-xs text-slate-500">
                  Thêm thành viên mới, cấp lại mật khẩu khi quên, xóa thành viên hoặc xem bảng công việc của từng người
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form
            onSubmit={handleAddMember}
            className="mt-4 p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end"
          >
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Tên đăng nhập (Username) <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newUsername}
                onChange={(e) =>
                  setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                }
                placeholder="VD: nguyenvanb"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Họ và tên thành viên <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={newDisplayName}
                onChange={(e) => setNewDisplayName(e.target.value)}
                placeholder="VD: Nguyễn Văn B"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Số điện thoại
              </label>
              <input
                type="tel"
                value={newPhoneNumber}
                onChange={(e) => setNewPhoneNumber(e.target.value)}
                placeholder="VD: 0912345678"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Mật khẩu khởi tạo <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                minLength={4}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Tối thiểu 4 ký tự"
                className="w-full h-9 px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full h-9 py-1.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4 shrink-0" />
              <span>Thêm thành viên</span>
            </button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Tìm thành viên theo tên đăng nhập hoặc họ tên..."
                className="w-full h-9 pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setViewMode('active')}
                className={`h-9 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  viewMode === 'active'
                    ? 'bg-indigo-600 text-white shadow-2xs'
                    : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Đang hoạt động</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('teamStats')}
                className={`h-9 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  viewMode === 'teamStats'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200'
                }`}
              >
                <Trophy className="w-3.5 h-3.5 shrink-0" />
                <span>Tổng hợp & Xếp hạng đội</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('deleted')}
                className={`h-9 px-3.5 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  viewMode === 'deleted'
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'
                }`}
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                <span>Khôi phục tài khoản (12h)</span>
                <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px]">
                  {totalDeletedCount}
                </span>
              </button>
              <button
                type="button"
                onClick={loadMembers}
                className="h-9 px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>
          </div>

          {viewMode === 'teamStats' ? (
            <div className="mt-3 space-y-3.5">
              {/* Filter Bar & Team Excel Export */}
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-blue-600 shrink-0" />
                  <span className="text-xs font-bold text-slate-800">Kỳ tổng hợp toàn đội:</span>
                  <select
                    value={teamPeriod}
                    onChange={(e) => setTeamPeriod(e.target.value)}
                    className="h-9 px-3 rounded-xl border border-slate-300 bg-white text-xs font-bold text-blue-700"
                  >
                    <option value="ALL">Tất cả các kỳ</option>
                    {availableTeamPeriods.map((p) => (
                      <option key={p} value={p}>
                        Tháng {formatPeriodLabel(p)}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={handleExportTeamExcel}
                  className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet className="w-4 h-4 shrink-0" />
                  <span>Xuất Excel Toàn Đội (3 sheet)</span>
                </button>
              </div>

              {/* Team KPI Overview Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 tabular-nums">
                <div className="p-3 rounded-xl bg-blue-50/80 border border-blue-200">
                  <div className="text-[11px] font-semibold text-blue-800">
                    Doanh thu DV trước thuế
                  </div>
                  <div className="text-base font-extrabold text-blue-900 mt-0.5">
                    {formatVND(teamTotals.feePreTax)}
                  </div>
                  <div className="text-[11px] text-blue-700 mt-0.5">
                    {teamTotals.contractCount} HĐ · {teamTotals.memberCount} nhân viên
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50/80 border border-emerald-200">
                  <div className="text-[11px] font-semibold text-emerald-800">
                    Đã thu tiền (Sau thuế)
                  </div>
                  <div className="text-base font-extrabold text-emerald-800 mt-0.5">
                    {formatVND(teamTotals.paidAmount)}
                  </div>
                  <div className="text-[11px] text-emerald-700 mt-0.5">
                    Tỷ lệ thu:{' '}
                    {teamTotals.feeAfterTax > 0
                      ? `${Math.round((teamTotals.paidAmount / teamTotals.feeAfterTax) * 100)}%`
                      : '0%'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-200">
                  <div className="text-[11px] font-semibold text-amber-800">
                    Công nợ chưa thu
                  </div>
                  <div className="text-base font-extrabold text-amber-900 mt-0.5">
                    {formatVND(teamTotals.unpaidAmount)}
                  </div>
                  <div className="text-[11px] text-amber-700 mt-0.5">
                    Chưa xuất HĐ: {teamTotals.unbilledCount} HĐ
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-indigo-50/80 border border-indigo-200">
                  <div className="text-[11px] font-semibold text-indigo-800">
                    Tổng Lương ĐG + Hoa hồng
                  </div>
                  <div className="text-base font-extrabold text-indigo-900 mt-0.5">
                    {formatVND(teamTotals.netSalaryTotal)}
                  </div>
                  <div className="text-[11px] text-indigo-700 mt-0.5">
                    Thiết bị: {formatVND(teamTotals.equipFeePreTax)}
                  </div>
                </div>
              </div>

              {/* Employee Leaderboard Table */}
              <div className="rounded-2xl border border-slate-200 overflow-x-auto max-h-[36vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs tabular-nums">
                  <thead className="bg-slate-800 text-white sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Hạng</th>
                      <th className="px-3 py-2.5 font-bold min-w-[165px] whitespace-nowrap">
                        Nhân viên
                      </th>
                      <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">Số HĐ</th>
                      <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">
                        DT DV trước thuế
                      </th>
                      <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">
                        Đã thu (Sau thuế)
                      </th>
                      <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">
                        Công nợ
                      </th>
                      <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">
                        Tỷ lệ thu
                      </th>
                      <th className="px-3 py-2.5 font-bold text-right whitespace-nowrap">
                        Lương ĐG + HH
                      </th>
                      <th className="px-3 py-2.5 font-bold min-w-[170px] whitespace-nowrap">
                        Dịch vụ chủ lực
                      </th>
                      <th className="px-3 py-2.5 font-bold text-center whitespace-nowrap">
                        Chi tiết
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {teamLeaderboard.length === 0 ? (
                      <tr>
                        <td colSpan={10} className="py-8 text-center text-slate-400">
                          Chưa có dữ liệu nhân viên phù hợp.
                        </td>
                      </tr>
                    ) : (
                      teamLeaderboard.map((row, idx) => {
                        const isSelfAdmin = row.member.username === 'admin';
                        const rankBadge =
                          idx === 0
                            ? 'bg-amber-400 text-slate-950'
                            : idx === 1
                              ? 'bg-slate-300 text-slate-900'
                              : idx === 2
                                ? 'bg-orange-300 text-slate-950'
                                : 'bg-slate-100 text-slate-600';

                        return (
                          <tr key={row.member.username} className="hover:bg-blue-50/40 transition">
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-[11px] font-extrabold ${rankBadge}`}
                              >
                                {idx + 1}
                              </span>
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-slate-900">
                                {row.member.displayName || row.member.username}
                              </div>
                              <div className="text-[10px] font-mono text-blue-700">
                                @{row.member.username}
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-center font-bold text-slate-800">
                              {row.contractCount}
                            </td>
                            <td className="px-3 py-2.5 text-right font-extrabold text-blue-700 whitespace-nowrap">
                              {formatVND(row.feePreTax)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                              {formatVND(row.paidAmount)}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold text-amber-700 whitespace-nowrap">
                              {formatVND(row.unpaidAmount)}
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                  row.collectionRatePct >= 80
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : row.collectionRatePct >= 40
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-600'
                                }`}
                              >
                                {row.collectionRatePct}%
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-right font-bold text-indigo-700 whitespace-nowrap">
                              {formatVND(row.netSalaryTotal)}
                            </td>
                            <td className="px-3 py-2.5">
                              {row.topServices.length === 0 ? (
                                <span className="text-[11px] text-slate-400">—</span>
                              ) : (
                                <div className="flex flex-wrap gap-1">
                                  {row.topServices.map((s) => (
                                    <span
                                      key={s.name}
                                      className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold"
                                    >
                                      {s.name} ({s.count})
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isSelfAdmin) {
                                    await onExitMemberView();
                                    onClose();
                                  } else {
                                    await onInspectMember(row.member);
                                    onClose();
                                  }
                                }}
                                className="px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white text-[11px] font-bold transition cursor-pointer"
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

              {/* Team Service Breakdown */}
              {teamServiceBreakdown.length > 0 && (
                <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div className="text-xs font-extrabold text-slate-800">
                    Sản lượng & Doanh thu theo từng loại dịch vụ (Toàn đội)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 tabular-nums">
                    {teamServiceBreakdown.map((item) => (
                      <div
                        key={item.service}
                        className="px-3 py-2 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {item.service}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {item.count} lượt HĐ · {item.sharePct}% doanh thu
                          </div>
                        </div>
                        <div className="text-xs font-extrabold text-blue-700 whitespace-nowrap shrink-0">
                          {formatVND(item.revenuePreTax)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : viewMode === 'active' ? (
            <div className="mt-3 rounded-2xl border border-slate-200 overflow-x-auto max-h-[50vh] overflow-y-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="bg-slate-800 text-white sticky top-0 z-10">
                  <tr>
                    <th className="px-3 py-3 font-bold w-12 text-center whitespace-nowrap">STT</th>
                    <th className="px-3 py-3 font-bold min-w-[180px] whitespace-nowrap">
                      Thành viên
                    </th>
                    <th className="px-3 py-3 font-bold whitespace-nowrap">Username</th>
                    <th className="px-3 py-3 font-bold text-center whitespace-nowrap">
                      Trạng thái
                    </th>
                    <th className="px-3 py-3 font-bold text-center whitespace-nowrap">Online</th>
                    <th className="px-3 py-3 font-bold text-center whitespace-nowrap">Số HĐ</th>
                    <th className="px-3 py-3 font-bold text-right whitespace-nowrap">
                      Doanh thu trước thuế
                    </th>
                    <th className="px-3 py-3 font-bold text-center min-w-[230px] whitespace-nowrap">
                      Thao tác quản trị
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {activeMembers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-8 text-center text-slate-400">
                        Không tìm thấy thành viên nào phù hợp.
                      </td>
                    </tr>
                  ) : (
                    activeMembers.map((m, idx) => {
                      const totalPreTax = m.records.reduce(
                        (s, r) => s + (Number(r.feePreTax) || 0),
                        0
                      );
                      const isSelfAdmin = m.username === 'admin';
                      const isViewingThis =
                        viewedMemberUsername === m.username ||
                        (!viewedMemberUsername && isSelfAdmin);
                      const isOnline =
                        isSelfAdmin ||
                        Boolean(
                          m.lastActiveAt &&
                            now - new Date(m.lastActiveAt).getTime() <= ONLINE_ACTIVE_WINDOW_MS
                        );
                      const onlineDuration = isOnline
                        ? formatOnlineDuration(
                            isSelfAdmin ? currentSessionStartedAt || undefined : m.sessionStartedAt
                          )
                        : '';

                      return (
                        <tr key={m.username} className="hover:bg-slate-50 transition">
                          <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="font-bold text-slate-900">{m.displayName}</div>
                            {isSelfAdmin ? (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                                Quản trị viên
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400">Nhân viên KD</span>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700 whitespace-nowrap">
                            <div>@{m.username}</div>
                            {m.phoneNumber && (
                              <div className="text-[10px] font-medium text-slate-500">{m.phoneNumber}</div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            {m.isLocked ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                <Lock className="w-3 h-3" />
                                Tạm khóa
                              </span>
                            ) : isOnline ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-bold">
                                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                                Online
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-500 border border-slate-200 text-[11px] font-semibold">
                                <span className="w-2 h-2 rounded-full bg-slate-400" />
                                Offline
                              </span>
                            )}
                          </td>
                          <td
                            className={`px-3 py-2.5 text-center text-[11px] font-semibold whitespace-nowrap ${
                              isOnline ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            {isOnline ? onlineDuration || 'Vừa truy cập' : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800 whitespace-nowrap">
                            {m.records.length}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold text-blue-700 whitespace-nowrap">
                            {formatVND(totalPreTax)}
                          </td>
                          <td className="px-3 py-2.5 text-center whitespace-nowrap">
                            <div className="inline-flex items-center justify-center gap-1.5 flex-nowrap">
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isSelfAdmin) {
                                    await onExitMemberView();
                                    onClose();
                                  } else {
                                    await onInspectMember(m);
                                    onClose();
                                  }
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                                  isViewingThis
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white'
                                }`}
                              >
                                {isViewingThis ? 'Đang xem' : 'Xem bảng số liệu'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setResetTarget({
                                    username: m.username,
                                    displayName: m.displayName,
                                    isLocked: Boolean(m.isLocked),
                                  });
                                  setResetNewPwd('');
                                }}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap cursor-pointer ${
                                  m.isLocked
                                    ? 'bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white border border-rose-200'
                                    : 'bg-amber-50 hover:bg-amber-500 text-amber-800 hover:text-white'
                                }`}
                              >
                                {m.isLocked ? 'Mở khóa & MK' : 'Cấp lại MK'}
                              </button>
                              {!isSelfAdmin && (
                                <button
                                  type="button"
                                  onClick={() => handleSoftDelete(m)}
                                  className="p-1.5 rounded-lg bg-red-50 hover:bg-red-600 text-red-600 hover:text-white transition shrink-0 cursor-pointer"
                                  title="Xóa thành viên (Lưu khôi phục 12h)"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Các tài khoản bị xóa sẽ được lưu tạm tại đây trong vòng <strong>12 giờ</strong> để khôi phục nguyên vẹn dữ liệu. Sau 12 giờ, tài khoản sẽ tự động xóa vĩnh viễn.
                </span>
              </div>
              <div className="rounded-2xl border border-slate-200 overflow-x-auto max-h-[45vh] overflow-y-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead className="bg-slate-800 text-white sticky top-0 z-10">
                    <tr>
                      <th className="px-3 py-3 font-bold w-12 text-center whitespace-nowrap">
                        STT
                      </th>
                      <th className="px-3 py-3 font-bold min-w-[180px] whitespace-nowrap">
                        Thành viên
                      </th>
                      <th className="px-3 py-3 font-bold whitespace-nowrap">Username</th>
                      <th className="px-3 py-3 font-bold text-center whitespace-nowrap">Số HĐ</th>
                      <th className="px-3 py-3 font-bold text-center whitespace-nowrap">
                        Thời gian còn lại
                      </th>
                      <th className="px-3 py-3 font-bold text-center whitespace-nowrap">
                        Khôi phục
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {deletedMembers.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Không có tài khoản nào đang chờ khôi phục trong 12 giờ qua.
                        </td>
                      </tr>
                    ) : (
                      deletedMembers.map((m, idx) => (
                        <tr key={m.username} className="hover:bg-amber-50/50 transition">
                          <td className="px-3 py-2.5 text-center font-bold text-slate-500">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2.5 font-bold text-slate-900">{m.displayName}</td>
                          <td className="px-3 py-2.5 font-mono font-semibold text-blue-700 whitespace-nowrap">
                            @{m.username}
                          </td>
                          <td className="px-3 py-2.5 text-center font-bold text-slate-800">
                            {m.records.length}
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[11px] font-bold">
                              {formatRemainingRestoreTime(m.deletedAt)}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              onClick={() => handleRestore(m)}
                              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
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

          <div className="flex justify-end pt-4 mt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>

      {/* Sub-modal: Admin Reset Password */}
      {resetTarget && (
        <div className="fixed inset-0 bg-slate-900/70 backdrop-blur-xs z-[105] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6 border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900">
                Đặt Lại Mật Khẩu Thành Viên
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
                Nhập mật khẩu mới cho thành viên{' '}
                <strong className="text-slate-900">
                  {resetTarget.displayName} (@{resetTarget.username})
                </strong>
                {resetTarget.isLocked ? ' (tự động mở khóa sau khi cập nhật)' : ''}:
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  required
                  minLength={4}
                  autoFocus
                  value={resetNewPwd}
                  onChange={(e) => setResetNewPwd(e.target.value)}
                  placeholder="Nhập mật khẩu mới hoặc tạo 8 số"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
                <button
                  type="button"
                  onClick={() => setResetNewPwd(generateRandomNumericPassword(8))}
                  className="px-2.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold whitespace-nowrap cursor-pointer"
                >
                  8 số
                </button>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer"
                >
                  Cập nhật mật khẩu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
