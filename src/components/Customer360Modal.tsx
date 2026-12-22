import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Edit3,
  FilePlus2,
  FileText,
  Mail,
  MapPin,
  PanelRightOpen,
  Phone,
  QrCode,
  User,
  X,
} from 'lucide-react';
import {
  ContractRecord,
  CustomerDirectoryItem,
  SavedCustomerEntry,
  ToastType,
} from '../types';
import {
  canEditPaymentDate,
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatVND,
  isRecordLocked,
  parseRecordServices,
} from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';

export interface Customer360Target {
  taxId?: string;
  customerName: string;
}

interface Customer360ModalProps {
  target: Customer360Target | null;
  records: ContractRecord[];
  savedCustomers: SavedCustomerEntry[];
  availableServices: string[];
  lockedPeriods: Record<string, boolean>;
  onClose: () => void;
  onCreateContractForCustomer: (item: CustomerDirectoryItem) => void;
  onInspectRecord: (rec: ContractRecord) => void;
  onEditRecord: (rec: ContractRecord) => void;
  onOpenPaymentNotice: (rec: ContractRecord) => void;
  onOpenQr: (rec: ContractRecord) => void;
  onToggleQuickPayment: (recordId: string) => void | Promise<void>;
  showToast: (msg: string, type?: ToastType) => void;
}

type HistoryFilter = 'ALL' | 'UNPAID' | 'EXPIRING' | 'PAID';

function normTax(v?: string): string {
  return (v || '').replace(/\s+/g, '').trim().toUpperCase();
}

function normName(v?: string): string {
  return (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
}

function parseIsoDayMs(iso?: string): number | null {
  if (!iso || !iso.trim()) return null;
  const parts = iso.trim().split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2]).getTime();
}

export const Customer360Modal: React.FC<Customer360ModalProps> = ({
  target,
  records,
  savedCustomers,
  availableServices,
  lockedPeriods,
  onClose,
  onCreateContractForCustomer,
  onInspectRecord,
  onEditRecord,
  onOpenPaymentNotice,
  onOpenQr,
  onToggleQuickPayment,
  showToast,
}) => {
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('ALL');
  const [copiedTax, setCopiedTax] = useState(false);

  useEffect(() => {
    if (!target) return;
    setHistoryFilter('ALL');
    setCopiedTax(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  const customerData = useMemo(() => {
    if (!target) return null;
    const tTax = normTax(target.taxId);
    const tName = normName(target.customerName);

    const matchedRecords = records
      .filter((r) => {
        if (tTax && normTax(r.taxId) === tTax) return true;
        if (tName && normName(r.customerName) === tName) return true;
        return false;
      })
      .sort((a, b) => (b.contractDate || '').localeCompare(a.contractDate || ''));

    const matchedSaved =
      savedCustomers.find(
        (c) =>
          (tTax && normTax(c.taxId) === tTax) ||
          (tName && normName(c.customerName) === tName)
      ) || null;

    const latestRec = matchedRecords[0] || null;
    const firstNonEmpty = <K extends keyof ContractRecord>(key: K): string => {
      const savedVal = matchedSaved?.[key as keyof SavedCustomerEntry];
      if (typeof savedVal === 'string' && savedVal.trim()) return savedVal.trim();
      for (const r of matchedRecords) {
        const val = r[key];
        if (typeof val === 'string' && val.trim()) return val.trim();
      }
      return '';
    };

    const displayName =
      matchedSaved?.customerName?.trim() ||
      latestRec?.customerName?.trim() ||
      target.customerName;
    const taxId = firstNonEmpty('taxId') || target.taxId || '';
    const phone = firstNonEmpty('customerPhone') || firstNonEmpty('handoverContactPhone');
    const email = firstNonEmpty('customerEmail') || firstNonEmpty('handoverContactEmail');
    const address = firstNonEmpty('customerAddress');
    const representativeName = firstNonEmpty('representativeName');
    const representativeTitle = firstNonEmpty('representativeTitle');
    const bankAccount = firstNonEmpty('customerBankAccount');
    const bankName = firstNonEmpty('customerBankName');

    let totalRevenueAfterTax = 0;
    let totalPaidAfterTax = 0;
    let totalUnpaidAfterTax = 0;
    let paidCount = 0;
    let unpaidCount = 0;
    let expiringOrExpiredCount = 0;
    let paymentLagSum = 0;
    let paymentLagSamples = 0;

    const usedServiceMap = new Map<
      string,
      {
        name: string;
        count: number;
        latestDate: string;
        latestExpiryVN: string;
        renewalStatus: 'NONE' | 'EXPIRED' | 'EXPIRING_60' | 'ACTIVE';
        daysLeft: number | null;
      }
    >();

    const enrichedRecords = matchedRecords.map((rec) => {
      const m = computeRecordMetrics(rec, 'ALL');
      const renewal = computeRenewalInfo(rec);
      const svcs = parseRecordServices(rec);

      totalRevenueAfterTax += m.feeAfterTax;
      if (m.isPaid) {
        totalPaidAfterTax += m.feeAfterTax;
        paidCount += 1;
        const invMs = parseIsoDayMs(rec.invoiceDate || rec.contractDate);
        const payMs = parseIsoDayMs(rec.paymentDate);
        if (invMs !== null && payMs !== null && payMs >= invMs) {
          paymentLagSum += Math.round((payMs - invMs) / 86400000);
          paymentLagSamples += 1;
        }
      } else {
        totalUnpaidAfterTax += m.feeAfterTax;
        unpaidCount += 1;
      }

      if (renewal.status === 'EXPIRED' || renewal.status === 'EXPIRING_60') {
        expiringOrExpiredCount += 1;
      }

      svcs.forEach((svcName) => {
        const key = svcName.trim();
        if (!key) return;
        const existing = usedServiceMap.get(key);
        if (!existing) {
          usedServiceMap.set(key, {
            name: key,
            count: 1,
            latestDate: rec.contractDate || '',
            latestExpiryVN: renewal.expiryVN,
            renewalStatus: renewal.status,
            daysLeft: renewal.daysLeft,
          });
        } else {
          existing.count += 1;
          if ((rec.contractDate || '') > existing.latestDate) {
            existing.latestDate = rec.contractDate || '';
            existing.latestExpiryVN = renewal.expiryVN;
            existing.renewalStatus = renewal.status;
            existing.daysLeft = renewal.daysLeft;
          }
        }
      });

      return { rec, metrics: m, renewal, services: svcs };
    });

    const usedServices = Array.from(usedServiceMap.values()).sort((a, b) =>
      b.latestDate.localeCompare(a.latestDate)
    );
    const usedServiceLowerSet = new Set(usedServices.map((s) => s.name.toLowerCase()));
    const suggestedCrossSell = availableServices
      .filter((svc) => svc.trim() && !usedServiceLowerSet.has(svc.trim().toLowerCase()))
      .slice(0, 6);

    const avgPaymentDays =
      paymentLagSamples > 0 ? Math.round(paymentLagSum / paymentLagSamples) : null;

    const directoryItem: CustomerDirectoryItem = {
      id: matchedSaved?.id,
      taxId,
      customerName: displayName,
      customerAddress: address || undefined,
      representativeName: representativeName || undefined,
      representativeTitle: representativeTitle || undefined,
      representativeIdCard: firstNonEmpty('representativeIdCard') || undefined,
      representativeIdDate: firstNonEmpty('representativeIdDate') || undefined,
      representativeIdPlace: firstNonEmpty('representativeIdPlace') || undefined,
      customerPhone: phone || undefined,
      customerEmail: email || undefined,
      customerWebsite: firstNonEmpty('customerWebsite') || undefined,
      customerBankAccount: bankAccount || undefined,
      customerBankName: bankName || undefined,
      businessLicenseNo: firstNonEmpty('businessLicenseNo') || undefined,
      authorizationDoc: firstNonEmpty('authorizationDoc') || undefined,
      customerCategory: matchedSaved?.customerCategory || latestRec?.customerCategory,
      handoverContactName: firstNonEmpty('handoverContactName') || undefined,
      handoverContactTitle: firstNonEmpty('handoverContactTitle') || undefined,
      handoverContactIdCard: firstNonEmpty('handoverContactIdCard') || undefined,
      handoverContactIdDate: firstNonEmpty('handoverContactIdDate') || undefined,
      handoverContactPhone: firstNonEmpty('handoverContactPhone') || undefined,
      handoverContactEmail: firstNonEmpty('handoverContactEmail') || undefined,
      note: matchedSaved?.note || undefined,
      contractCount: matchedRecords.length,
      lastDate: latestRec?.contractDate || '',
      lastServices: usedServices.map((s) => s.name),
      savedAttachments: matchedSaved?.attachments,
      fromSavedDirectory: Boolean(matchedSaved),
    };

    return {
      displayName,
      taxId,
      phone,
      email,
      address,
      representativeName,
      representativeTitle,
      bankAccount,
      bankName,
      totalRevenueAfterTax,
      totalPaidAfterTax,
      totalUnpaidAfterTax,
      paidCount,
      unpaidCount,
      expiringOrExpiredCount,
      avgPaymentDays,
      usedServices,
      suggestedCrossSell,
      enrichedRecords,
      directoryItem,
    };
  }, [target, records, savedCustomers, availableServices]);

  const filteredHistory = useMemo(() => {
    if (!customerData) return [];
    return customerData.enrichedRecords.filter(({ metrics, renewal }) => {
      if (historyFilter === 'UNPAID') return !metrics.isPaid;
      if (historyFilter === 'PAID') return metrics.isPaid;
      if (historyFilter === 'EXPIRING') {
        return renewal.status === 'EXPIRED' || renewal.status === 'EXPIRING_60';
      }
      return true;
    });
  }, [customerData, historyFilter]);

  if (!target || !customerData) return null;

  const cleanTelHref = customerData.phone
    ? `tel:${customerData.phone.replace(/[^\d+]/g, '')}`
    : '';

  const handleCopyTax = async () => {
    if (!customerData.taxId) return;
    const ok = await copyTextValue(customerData.taxId);
    if (ok) {
      setCopiedTax(true);
      window.setTimeout(() => setCopiedTax(false), 1800);
      showToast(`Đã sao chép MST ${customerData.taxId}.`, 'success');
    }
  };

  const paymentSpeedText =
    customerData.avgPaymentDays === null
      ? 'Chưa có lịch sử thu'
      : customerData.avgPaymentDays <= 7
        ? `TB ${customerData.avgPaymentDays} ngày · Trả nhanh`
        : customerData.avgPaymentDays <= 20
          ? `TB ${customerData.avgPaymentDays} ngày · Bình thường`
          : `TB ${customerData.avgPaymentDays} ngày · Hay trễ hạn`;

  const paymentSpeedColor =
    customerData.avgPaymentDays === null
      ? 'text-slate-500'
      : customerData.avgPaymentDays <= 7
        ? 'text-emerald-700'
        : customerData.avgPaymentDays <= 20
          ? 'text-slate-800'
          : 'text-amber-700';

  return (
    <div
      className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[92] flex items-center justify-center p-2.5 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-[#005aab] border border-blue-200 flex items-center justify-center shrink-0 mt-0.5">
              <Building2 className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-[11px] font-medium text-slate-500">
                Hồ sơ tổng hợp khách hàng 360°
              </div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug break-words">
                {customerData.displayName}
              </h3>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1 tabular-nums">
                {customerData.taxId && (
                  <button
                    type="button"
                    onClick={() => void handleCopyTax()}
                    title="Nhấn để sao chép Mã số thuế"
                    className="inline-flex items-center gap-1 font-mono font-semibold text-slate-800 hover:text-[#005aab] cursor-pointer"
                  >
                    <span>MST: {customerData.taxId}</span>
                    {copiedTax ? (
                      <Check className="w-3 h-3 text-emerald-600" />
                    ) : (
                      <Copy className="w-3 h-3 text-slate-400" />
                    )}
                  </button>
                )}
                {customerData.representativeName && (
                  <span className="inline-flex items-center gap-1">
                    <User className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      {customerData.representativeName}
                      {customerData.representativeTitle
                        ? ` (${customerData.representativeTitle})`
                        : ''}
                    </span>
                  </span>
                )}
                {customerData.phone && (
                  <a
                    href={cleanTelHref}
                    className="inline-flex items-center gap-1 font-mono font-semibold text-emerald-700 hover:underline"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>{customerData.phone}</span>
                  </a>
                )}
                {customerData.email && (
                  <span className="inline-flex items-center gap-1 truncate max-w-[240px]">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{customerData.email}</span>
                  </span>
                )}
              </div>
              {customerData.address && (
                <div className="flex items-start gap-1 text-[11.5px] text-slate-500 mt-1">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                  <span>{customerData.address}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {cleanTelHref && (
              <a
                href={cleanTelHref}
                className="h-8 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Gọi</span>
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateContractForCustomer(customerData.directoryItem);
              }}
              className="h-8 px-3 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              <span>Tạo HĐ mới</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {/* 4-Column Financial & Payment Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl divide-y lg:divide-y-0 lg:divide-x divide-slate-200 bg-slate-50/50 tabular-nums">
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Tổng hợp đồng</div>
              <div className="text-lg font-bold text-slate-900 mt-0.5">
                {customerData.enrichedRecords.length}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {customerData.usedServices.length} loại dịch vụ · Tổng {formatVND(customerData.totalRevenueAfterTax)}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Đã thanh toán</div>
              <div className="text-lg font-bold text-emerald-700 mt-0.5">
                {formatVND(customerData.totalPaidAfterTax)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {customerData.paidCount} hợp đồng đã thu
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Công nợ đang treo</div>
              <div
                className={`text-lg font-bold mt-0.5 ${
                  customerData.totalUnpaidAfterTax > 0 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {formatVND(customerData.totalUnpaidAfterTax)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {customerData.unpaidCount > 0
                  ? `${customerData.unpaidCount} hợp đồng chờ thu`
                  : 'Không có công nợ treo'}
              </div>
            </div>
            <div className="p-3.5">
              <div className="text-[11px] font-medium text-slate-500">Tốc độ thanh toán</div>
              <div className={`text-sm font-bold mt-1.5 ${paymentSpeedColor}`}>
                {paymentSpeedText}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {customerData.expiringOrExpiredCount > 0
                  ? `${customerData.expiringOrExpiredCount} HĐ sắp/đã hết hạn`
                  : 'Hiệu lực dịch vụ ổn định'}
              </div>
            </div>
          </div>

          {/* Services Footprint & Cross-Sell Suggestions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
            <div>
              <h4 className="text-xs font-bold text-slate-900 mb-2">
                Dịch vụ đang sử dụng ({customerData.usedServices.length})
              </h4>
              {customerData.usedServices.length === 0 ? (
                <p className="text-xs text-slate-500">Chưa ghi nhận dịch vụ nào.</p>
              ) : (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-200/80 bg-white">
                  {customerData.usedServices.map((svc) => (
                    <div
                      key={svc.name}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900">{svc.name}</span>
                        <span className="text-slate-400"> · </span>
                        <span className="text-slate-500">{svc.count} lần ký</span>
                      </div>
                      <div className="text-right shrink-0 text-[11px]">
                        {svc.renewalStatus === 'EXPIRED' ? (
                          <span className="font-semibold text-rose-700">
                            Đã hết hạn ({svc.latestExpiryVN})
                          </span>
                        ) : svc.renewalStatus === 'EXPIRING_60' ? (
                          <span className="font-semibold text-amber-700">
                            Còn {svc.daysLeft} ngày ({svc.latestExpiryVN})
                          </span>
                        ) : svc.latestExpiryVN ? (
                          <span className="text-slate-600">Đến {svc.latestExpiryVN}</span>
                        ) : (
                          <span className="text-slate-400">
                            Gần nhất {formatDateVN(svc.latestDate) || '-'}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-900 mb-2">
                Dịch vụ chưa dùng — Gợi ý chào bán thêm
              </h4>
              {customerData.suggestedCrossSell.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Khách hàng đã sử dụng đầy đủ các dịch vụ hiện có trong danh mục.
                </p>
              ) : (
                <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/40 space-y-2">
                  <p className="text-[11.5px] text-slate-600 leading-relaxed">
                    Khách hàng đã quen sử dụng dịch vụ VNPT — nhấn tạo hợp đồng mới để chào bán thêm các gói chưa triển khai:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {customerData.suggestedCrossSell.map((svcName) => (
                      <button
                        key={svcName}
                        type="button"
                        onClick={() => {
                          onClose();
                          onCreateContractForCustomer({
                            ...customerData.directoryItem,
                            lastServices: [svcName],
                          });
                        }}
                        className="h-7 px-2.5 rounded-md bg-white hover:bg-blue-50 text-slate-800 hover:text-[#005aab] border border-slate-200 hover:border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                      >
                        <span>+ {svcName}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Full Contract Timeline */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-bold text-slate-900">
                Lịch sử hợp đồng &amp; thanh toán ({filteredHistory.length})
              </h4>

              <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px]">
                {(
                  [
                    { id: 'ALL', label: `Tất cả (${customerData.enrichedRecords.length})` },
                    { id: 'UNPAID', label: `Đang nợ (${customerData.unpaidCount})` },
                    {
                      id: 'EXPIRING',
                      label: `Sắp hết hạn (${customerData.expiringOrExpiredCount})`,
                    },
                    { id: 'PAID', label: `Đã thu (${customerData.paidCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      historyFilter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredHistory.length === 0 ? (
              <div className="border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                Không có hợp đồng nào khớp bộ lọc đang chọn.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 bg-white">
                {filteredHistory.map(({ rec, metrics: m, renewal, services: svcs }) => {
                  const locked = isRecordLocked(rec, lockedPeriods);
                  const canPay = canEditPaymentDate(rec, lockedPeriods);
                  return (
                    <div
                      key={rec.id}
                      className="p-3 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-slate-50/70 transition-colors tabular-nums"
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-bold text-slate-900">
                            {svcs.length > 0 ? svcs.join(', ') : rec.service || 'Dịch vụ VNPT'}
                          </span>
                          {rec.packageName && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span className="text-slate-600">{rec.packageName}</span>
                            </>
                          )}
                          <span className="text-slate-300">·</span>
                          <span
                            className={`font-semibold ${
                              m.isPaid
                                ? 'text-emerald-700'
                                : m.hasInvoiceDate
                                  ? 'text-amber-700'
                                  : 'text-slate-600'
                            }`}
                          >
                            {m.statusLabel}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                          <span>Ngày ký: {formatDateVN(rec.contractDate) || '-'}</span>
                          {rec.contractNumber && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-slate-700">
                                HĐ: {rec.contractNumber}
                              </span>
                            </>
                          )}
                          {rec.invoiceNo && (
                            <>
                              <span>·</span>
                              <span className="font-mono text-slate-700">
                                Số HĐĐT: {rec.invoiceNo}
                              </span>
                            </>
                          )}
                          {rec.paymentDate && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-700">
                                Thu: {formatDateVN(rec.paymentDate)}
                              </span>
                            </>
                          )}
                          {renewal.hasCycle && (
                            <>
                              <span>·</span>
                              <span
                                className={
                                  renewal.status === 'EXPIRED'
                                    ? 'text-rose-700 font-semibold'
                                    : renewal.status === 'EXPIRING_60'
                                      ? 'text-amber-700 font-semibold'
                                      : 'text-slate-600'
                                }
                              >
                                Hết hạn: {renewal.expiryVN}
                                {renewal.daysLeft !== null && renewal.daysLeft <= 60
                                  ? renewal.daysLeft < 0
                                    ? ` (quá ${Math.abs(renewal.daysLeft)} ngày)`
                                    : ` (còn ${renewal.daysLeft} ngày)`
                                  : ''}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                        <div className="text-left sm:text-right mr-1">
                          <div className="text-xs font-bold text-[#005aab]">
                            {formatVND(m.feeAfterTax)}
                          </div>
                          <div className="text-[10.5px] text-emerald-700">
                            TN: {formatVND(m.netIncomeAmount)}
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          {!m.isPaid && canPay && (
                            <button
                              type="button"
                              onClick={() => void onToggleQuickPayment(rec.id)}
                              title="Đánh dấu đã thu tiền hôm nay"
                              className="h-7 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Thu tiền</span>
                            </button>
                          )}
                          {!m.isPaid && (
                            <button
                              type="button"
                              onClick={() => onOpenQr(rec)}
                              title="Mở mã VietQR thanh toán"
                              className="h-7 px-2 rounded-md bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                            >
                              <QrCode className="w-3.5 h-3.5" />
                              <span>QR</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenPaymentNotice(rec)}
                            title="Mở Giấy báo phí / Xuất ảnh PNG gửi Zalo"
                            className="h-7 px-2 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Báo phí</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              onInspectRecord(rec);
                            }}
                            title="Xem chi tiết hợp đồng"
                            className="w-7 h-7 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                          >
                            <PanelRightOpen className="w-3.5 h-3.5" />
                          </button>
                          {!locked && (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onEditRecord(rec);
                              }}
                              title="Sửa hợp đồng"
                              className="w-7 h-7 rounded-md bg-white hover:bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center justify-center cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3 border-t border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 shrink-0">
          <div className="flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            <span>
              Dữ liệu tổng hợp trực tiếp từ {customerData.enrichedRecords.length} hợp đồng và Danh bạ khách hàng.
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3.5 rounded-lg bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
