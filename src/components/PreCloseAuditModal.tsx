import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Edit3,
  FileText,
  Lock,
  PanelRightOpen,
  Printer,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ContractRecord } from '../types';
import { formatDateVN, formatPeriodLabel, formatVND } from '../utils/formatters';
import {
  PreCloseAuditReport,
  PreCloseIssueCode,
} from '../utils/preCloseAudit';

interface PreCloseAuditModalProps {
  open: boolean;
  selectedPeriod: string;
  isSelectedPeriodLocked: boolean;
  report: PreCloseAuditReport;
  onClose: () => void;
  onEditRecord: (rec: ContractRecord) => void;
  onInspectRecord: (rec: ContractRecord) => void;
  onOpenPaymentNotice: (rec: ContractRecord) => void;
  onOpenCustomer360: (rec: ContractRecord) => void;
  onToggleLockPeriod: (ym: string) => void | Promise<void>;
  onOpenPayslip: () => void;
}

type AuditFilter = 'ALL' | 'ERROR' | 'WARNING' | PreCloseIssueCode;

const ISSUE_FILTER_LABELS: { id: PreCloseIssueCode; label: string }[] = [
  { id: 'DUPLICATE_INVOICE_NO', label: 'Trùng số HĐĐT' },
  { id: 'DUPLICATE_CONTRACT_NO', label: 'Trùng số HĐ' },
  { id: 'PAID_MISSING_INVOICE', label: 'Đã thu thiếu HĐ' },
  { id: 'DATE_ORDER_INVALID', label: 'Sai thứ tự ngày' },
  { id: 'BILLED_MISSING_INVOICE_NO', label: 'Thiếu số HĐĐT' },
  { id: 'OVERDUE_UNPAID_30D', label: 'Nợ > 30 ngày' },
  { id: 'MISSING_CONTACT_INFO', label: 'Thiếu MST/SĐT' },
  { id: 'ZERO_AMOUNT', label: 'Giá trị 0đ' },
];

export const PreCloseAuditModal: React.FC<PreCloseAuditModalProps> = ({
  open,
  selectedPeriod,
  isSelectedPeriodLocked,
  report,
  onClose,
  onEditRecord,
  onInspectRecord,
  onOpenPaymentNotice,
  onOpenCustomer360,
  onToggleLockPeriod,
  onOpenPayslip,
}) => {
  const [activeFilter, setActiveFilter] = useState<AuditFilter>('ALL');

  useEffect(() => {
    if (!open) return;
    setActiveFilter('ALL');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredIssues = useMemo(() => {
    return report.issues.filter((item) => {
      if (activeFilter === 'ALL') return true;
      if (activeFilter === 'ERROR') return item.severity === 'error';
      if (activeFilter === 'WARNING') return item.severity === 'warning';
      return item.code === activeFilter;
    });
  }, [report.issues, activeFilter]);

  if (!open) return null;

  const periodTitle =
    selectedPeriod === 'ALL'
      ? 'Toàn bộ hợp đồng'
      : `Kỳ lương T${formatPeriodLabel(selectedPeriod)}`;

  const activeCategoryFilters = ISSUE_FILTER_LABELS.filter(
    (item) => report.countsByCode[item.id] > 0
  );

  return (
    <div
      className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[92] flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[90vh] flex flex-col border border-slate-200 overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
                report.errorCount > 0
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : report.warningCount > 0
                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
              }`}
            >
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold text-slate-900">
                Rà soát dữ liệu trước khi chốt sổ · {periodTitle}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                Đã kiểm tra {report.checkedCount} hợp đồng · {report.errorCount} lỗi nghiêm trọng ·{' '}
                {report.warningCount} cảnh báo · {report.cleanCount} hồ sơ đạt chuẩn
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Summary Strip */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 bg-slate-50/70 space-y-2.5 shrink-0">
          <div className="grid grid-cols-3 border border-slate-200 rounded-xl divide-x divide-slate-200 bg-white tabular-nums">
            <button
              type="button"
              onClick={() => setActiveFilter('ERROR')}
              className={`p-3 text-left transition-colors cursor-pointer ${
                activeFilter === 'ERROR' ? 'bg-rose-50/80' : 'hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-500">Lỗi cần sửa</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  report.errorCount > 0 ? 'text-rose-700' : 'text-slate-900'
                }`}
              >
                {report.errorCount}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('WARNING')}
              className={`p-3 text-left transition-colors cursor-pointer ${
                activeFilter === 'WARNING' ? 'bg-amber-50/80' : 'hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-500">Cảnh báo lưu ý</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  report.warningCount > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {report.warningCount}
              </div>
            </button>
            <button
              type="button"
              onClick={() => setActiveFilter('ALL')}
              className={`p-3 text-left transition-colors cursor-pointer ${
                activeFilter === 'ALL' ? 'bg-emerald-50/60' : 'hover:bg-slate-50'
              }`}
            >
              <div className="text-[11px] font-medium text-slate-500">Hồ sơ đạt chuẩn</div>
              <div className="text-lg font-bold text-emerald-700 mt-0.5">
                {report.cleanCount}/{report.checkedCount}
              </div>
            </button>
          </div>

          {report.issues.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setActiveFilter('ALL')}
                className={`h-7 px-2.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  activeFilter === 'ALL'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Tất cả ({report.issues.length})
              </button>
              {activeCategoryFilters.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveFilter(cat.id)}
                  className={`h-7 px-2.5 rounded-md font-semibold cursor-pointer transition-colors tabular-nums ${
                    activeFilter === cat.id
                      ? 'bg-[#005aab] text-white'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {cat.label} ({report.countsByCode[cat.id]})
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Issue List */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          {report.issues.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h4 className="text-base font-bold text-slate-900">
                Dữ liệu {periodTitle.toLowerCase()} hoàn toàn sạch!
              </h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                Không phát hiện trùng số hóa đơn, trùng số hợp đồng, thiếu thông tin hóa đơn hay ngày thanh toán bất thường. Bạn đã sẵn sàng xuất phiếu lương và chốt sổ kỳ này.
              </p>
            </div>
          ) : filteredIssues.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              Không có mục nào thuộc nhóm bộ lọc đang chọn.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
              {filteredIssues.map((issue) => {
                const isError = issue.severity === 'error';
                return (
                  <div
                    key={issue.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <div className="flex items-start gap-2.5 min-w-0 flex-1">
                      <div
                        className={`mt-0.5 shrink-0 ${
                          isError ? 'text-rose-600' : 'text-amber-600'
                        }`}
                      >
                        {isError ? (
                          <AlertOctagon className="w-4 h-4" />
                        ) : (
                          <AlertTriangle className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-bold ${
                              isError ? 'text-rose-700' : 'text-amber-800'
                            }`}
                          >
                            {issue.categoryLabel}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="font-semibold text-slate-900">{issue.title}</span>
                        </div>

                        <p className="text-[11.5px] text-slate-600 leading-snug">{issue.detail}</p>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 pt-0.5 tabular-nums">
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onOpenCustomer360(issue.record);
                            }}
                            className="inline-flex items-center gap-1 font-semibold text-[#005aab] hover:underline cursor-pointer"
                          >
                            <Building2 className="w-3 h-3" />
                            <span>{issue.record.customerName || 'Khách hàng'}</span>
                          </button>
                          <span>·</span>
                          <span>Ngày ký: {formatDateVN(issue.record.contractDate) || '-'}</span>
                          {issue.record.paymentCode && (
                            <>
                              <span>·</span>
                              <span className="font-mono">Mã TT: {issue.record.paymentCode}</span>
                            </>
                          )}
                          <span>·</span>
                          <span className="font-semibold text-slate-700">
                            {formatVND(issue.amountAfterTax)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pl-6 sm:pl-0">
                      {issue.code === 'OVERDUE_UNPAID_30D' && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenPaymentNotice(issue.record);
                          }}
                          className="h-7 px-2.5 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          <span>Báo phí Zalo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onInspectRecord(issue.record);
                        }}
                        className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <PanelRightOpen className="w-3.5 h-3.5" />
                        <span>Chi tiết</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onEditRecord(issue.record);
                        }}
                        className="h-7 px-2.5 rounded-md btn-primary-vnpt text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Mở sửa</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            {report.errorCount > 0
              ? `Nên xử lý ${report.errorCount} lỗi nghiêm trọng trước khi chốt sổ kỳ lương.`
              : 'Không có lỗi nghiêm trọng — có thể chốt sổ an toàn.'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenPayslip();
              }}
              className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Mở Phiếu lương</span>
            </button>

            {selectedPeriod !== 'ALL' && !isSelectedPeriodLocked && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onToggleLockPeriod(selectedPeriod);
                }}
                className={`h-8 px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  report.errorCount === 0
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-amber-600 hover:bg-amber-700 text-white'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>
                  {report.errorCount === 0
                    ? `Chốt sổ kỳ T${formatPeriodLabel(selectedPeriod)}`
                    : `Vẫn chốt sổ T${formatPeriodLabel(selectedPeriod)}`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
