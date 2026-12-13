import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  FilePlus2,
  Loader2,
  MessageCircle,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatVND,
  parseRecordServices,
} from '../utils/formatters';
import { QuoteTemplateMeta, collectSuggestedPackages } from '../utils/quoteStore';
import {
  AiComposeZaloResult,
  OutreachGoal,
  OutreachTone,
  requestAiComposeZalo,
} from '../utils/aiWorkspaceTools';

interface AiOutreachWriterPanelProps {
  records: ContractRecord[];
  services: string[];
  quotes: QuoteTemplateMeta[];
  senderName: string;
  onCreateUpsellRecord: (params: {
    baseRecord: ContractRecord;
    serviceName: string;
    packageName?: string;
    feePreTax?: number;
    registrationType: 'NEW' | 'RENEW';
  }) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type CohortFilter = 'EXPIRING' | 'UNPAID' | 'UNBILLED' | 'ALL';

export const AiOutreachWriterPanel: React.FC<AiOutreachWriterPanelProps> = ({
  records,
  services,
  quotes,
  senderName,
  onCreateUpsellRecord,
  showToast,
}) => {
  const [cohort, setCohort] = useState<CohortFilter>('EXPIRING');
  const [search, setSearch] = useState('');
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');
  const [goal, setGoal] = useState<OutreachGoal>('RENEWAL');
  const [tone, setTone] = useState<OutreachTone>('POLITE');
  const [extraInstruction, setExtraInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiComposeZaloResult | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const enriched = useMemo(() => {
    return records
      .map((rec) => {
        const metrics = computeRecordMetrics(rec, 'ALL');
        const renewal = computeRenewalInfo(rec);
        const isExpiring =
          renewal.hasCycle && (renewal.status === 'EXPIRED' || renewal.status === 'EXPIRING_60');
        const isUnpaid = metrics.hasInvoiceDate && !metrics.isPaid;
        const isUnbilled = !metrics.hasInvoiceDate;
        return {
          rec,
          metrics,
          renewal,
          svcs: parseRecordServices(rec),
          isExpiring,
          isUnpaid,
          isUnbilled,
        };
      })
      .sort((a, b) => (b.rec.contractDate || '').localeCompare(a.rec.contractDate || ''));
  }, [records]);

  const cohortCounts = useMemo(
    () => ({
      EXPIRING: enriched.filter((i) => i.isExpiring).length,
      UNPAID: enriched.filter((i) => i.isUnpaid).length,
      UNBILLED: enriched.filter((i) => i.isUnbilled).length,
      ALL: enriched.length,
    }),
    [enriched]
  );

  const filteredList = useMemo(() => {
    let list = enriched;
    if (cohort === 'EXPIRING') list = list.filter((i) => i.isExpiring);
    else if (cohort === 'UNPAID') list = list.filter((i) => i.isUnpaid);
    else if (cohort === 'UNBILLED') list = list.filter((i) => i.isUnbilled);

    const kw = search.trim().toLowerCase();
    if (kw) {
      list = list.filter(({ rec, svcs }) =>
        [rec.customerName, rec.taxId, rec.subscriberCode, rec.invoiceNo, svcs.join(' ')]
          .join(' ')
          .toLowerCase()
          .includes(kw)
      );
    }
    return list.slice(0, 80);
  }, [enriched, cohort, search]);

  const activeItem = useMemo(() => {
    if (selectedRecordId) {
      const found = enriched.find((i) => i.rec.id === selectedRecordId);
      if (found) return found;
    }
    return filteredList[0] || null;
  }, [enriched, filteredList, selectedRecordId]);

  const handleSelectRecord = (id: string, itemCohortHint?: { isExpiring: boolean; isUnpaid: boolean }) => {
    setSelectedRecordId(id);
    setResult(null);
    if (itemCohortHint?.isExpiring && cohort === 'EXPIRING') setGoal('RENEWAL');
    else if (itemCohortHint?.isUnpaid && cohort === 'UNPAID') setGoal('PAYMENT_REMINDER');
  };

  const handleCompose = async () => {
    if (!activeItem || loading) return;
    setLoading(true);
    try {
      const allPackages = collectSuggestedPackages(quotes, [], '').slice(0, 35);
      const { rec, metrics, renewal, svcs } = activeItem;
      const res = await requestAiComposeZalo({
        goal,
        tone,
        senderName,
        extraInstruction,
        availableServices: services,
        quotePackagesSummary: allPackages.map((q) => ({
          serviceName: q.resolvedServiceName || q.quoteServiceName || '',
          packageName: q.pkg.packageName,
          cycleMonths: q.pkg.cycleMonths || 0,
          feePreTax: q.pkg.feePreTax || 0,
        })),
        customer: {
          customerName: rec.customerName,
          taxId: rec.taxId,
          representativeName: rec.representativeName,
          handoverContactName: rec.handoverContactName,
          services: svcs,
          packageName: rec.packageName,
          cycleMonths: rec.cycleMonths,
          contractDate: rec.contractDate,
          contractNumber: rec.contractNumber,
          subscriberCode: rec.subscriberCode,
          paymentCode: rec.paymentCode,
          invoiceNo: rec.invoiceNo,
          invoiceDate: rec.invoiceDate,
          paymentDate: rec.paymentDate,
          feePreTax: metrics.feePreTax + metrics.equipFeePreTax,
          feeAfterTax: metrics.feeAfterTax,
          expiryDateVN: renewal.expiryVN,
          daysLeftToExpire: renewal.daysLeft,
          renewalStatus: renewal.status,
          allUsedServicesByThisCustomer: Array.from(
            new Set(
              records
                .filter(
                  (other) =>
                    (rec.taxId && other.taxId === rec.taxId) ||
                    other.customerName.trim().toLowerCase() === rec.customerName.trim().toLowerCase()
                )
                .flatMap((other) => parseRecordServices(other))
            )
          ),
        },
      });
      setResult(res);
      showToast('AI đã soạn xong 3 mẫu tin nhắn Zalo cá nhân hóa.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể soạn tin nhắn Zalo.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyVariant = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 1800);
      showToast('Đã sao chép tin nhắn Zalo vào bộ nhớ tạm.', 'success');
    } catch {
      showToast('Không thể sao chép tự động, vui lòng bôi đen để copy.', 'warning');
    }
  };

  return (
    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
      {/* LEFT: Customer & Contract Cohort Selector */}
      <div className="lg:col-span-5 flex flex-col gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3 flex-1 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800">
              1. Chọn khách hàng cần nhắn Zalo
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {filteredList.length} hồ sơ
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {[
              { id: 'EXPIRING' as const, label: `Sắp hết hạn (${cohortCounts.EXPIRING})` },
              { id: 'UNPAID' as const, label: `Chưa TT (${cohortCounts.UNPAID})` },
              { id: 'UNBILLED' as const, label: `Chưa HĐ (${cohortCounts.UNBILLED})` },
              { id: 'ALL' as const, label: `Tất cả (${cohortCounts.ALL})` },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setCohort(tab.id);
                  if (tab.id === 'EXPIRING') setGoal('RENEWAL');
                  else if (tab.id === 'UNPAID') setGoal('PAYMENT_REMINDER');
                  else if (tab.id === 'UNBILLED') setGoal('HANDOVER');
                }}
                className={`px-2 py-1 rounded-md text-[11px] font-semibold transition cursor-pointer whitespace-nowrap tabular-nums ${
                  cohort === tab.id
                    ? 'bg-white text-[#005aab] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm tên KH, MST, mã TB, số hóa đơn..."
              className="w-full h-8 pl-8 pr-3 rounded-lg border border-slate-300 bg-white text-xs"
            />
          </div>

          <div className="flex-1 min-h-[260px] max-h-[430px] overflow-y-auto divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
            {filteredList.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Không có hồ sơ nào trong nhóm đang chọn.
              </div>
            ) : (
              filteredList.map((item) => {
                const selected = activeItem?.rec.id === item.rec.id;
                return (
                  <button
                    key={item.rec.id}
                    type="button"
                    onClick={() => handleSelectRecord(item.rec.id, item)}
                    className={`w-full text-left px-3 py-2.5 transition cursor-pointer ${
                      selected ? 'bg-blue-50/90' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs font-semibold truncate ${
                          selected ? 'text-[#005aab]' : 'text-slate-900'
                        }`}
                      >
                        {item.rec.customerName}
                      </span>
                      <span className="text-[11px] font-semibold text-slate-700 tabular-nums shrink-0">
                        {formatVND(item.metrics.feeAfterTax)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-1.5 mt-0.5 tabular-nums">
                      <span>{item.svcs[0] || item.rec.service}</span>
                      {item.rec.taxId && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{item.rec.taxId}</span>
                        </>
                      )}
                      {item.isExpiring && item.renewal.expiryVN && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 font-medium">
                            Hạn {item.renewal.expiryVN}
                          </span>
                        </>
                      )}
                      {item.isUnpaid && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-rose-700 font-medium">
                            HĐ {item.rec.invoiceNo || formatDateVN(item.rec.invoiceDate)} chưa TT
                          </span>
                        </>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* RIGHT: Controls & AI Generated Zalo Variants + Cross-Sell */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <MessageCircle className="w-4 h-4 text-[#005aab]" />
              <span>2. Cấu hình nội dung &amp; Mục tiêu gửi Zalo</span>
            </span>
            {activeItem && (
              <span className="text-[11px] text-slate-500 truncate max-w-xs">
                Đang chọn: <strong className="text-slate-800">{activeItem.rec.customerName}</strong>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mục tiêu tin nhắn
              </label>
              <select
                value={goal}
                onChange={(e) => setGoal(e.target.value as OutreachGoal)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="RENEWAL">Nhắc gia hạn dịch vụ sắp/đã hết hạn</option>
                <option value="PAYMENT_REMINDER">Nhắc thanh toán hóa đơn / công nợ</option>
                <option value="UPSELL">Chào bán thêm dịch vụ bổ sung (Bán chéo)</option>
                <option value="HANDOVER">Thông báo bàn giao &amp; hoàn tất nghiệm thu</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Giọng văn
              </label>
              <select
                value={tone}
                onChange={(e) => setTone(e.target.value as OutreachTone)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="POLITE">Chuyên nghiệp, trang trọng (Doanh nghiệp / Trường học)</option>
                <option value="FRIENDLY">Thân thiện, gần gũi (Khách quen qua Zalo)</option>
                <option value="CONCISE">Ngắn gọn, đi thẳng vào số tiền &amp; hạn xử lý</option>
              </select>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={extraInstruction}
              onChange={(e) => setExtraInstruction(e.target.value)}
              placeholder="Ghi chú thêm cho AI (VD: tặng thêm 3 tháng khi gia hạn 3 năm, hoặc gửi kèm số TK SHB VNPT...)"
              className="flex-1 h-9 px-3 rounded-lg border border-slate-300 text-xs"
            />
            <button
              type="button"
              disabled={!activeItem || loading}
              onClick={() => void handleCompose()}
              className="h-9 px-4 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>AI đang soạn...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Soạn tin Zalo</span>
                </>
              )}
            </button>
          </div>
        </div>

        {!result ? (
          <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 p-6 flex flex-col items-center justify-center text-center gap-2">
            <MessageCircle className="w-8 h-8 text-[#005aab]" />
            <div className="text-sm font-semibold text-slate-900">
              Soạn tin nhắn CSKH &amp; Gợi ý bán chéo theo từng hồ sơ
            </div>
            <p className="text-xs text-slate-500 max-w-md">
              Chọn một khách hàng ở cột trái, chọn mục tiêu rồi bấm <strong>AI Soạn tin Zalo</strong> để nhận ngay 3 mẫu tin nhắn chuẩn số liệu thật và gợi ý dịch vụ bán thêm.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 3 Message Variants */}
            <div className="space-y-2.5">
              {result.variants.map((variant, idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#005aab]">{variant.label}</span>
                    <button
                      type="button"
                      onClick={() => void handleCopyVariant(variant.message, idx)}
                      className="h-7 px-2.5 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-slate-700 hover:text-[#005aab] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {copiedIndex === idx ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                          <span className="text-emerald-700">Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Sao chép Zalo</span>
                        </>
                      )}
                    </button>
                  </div>
                  <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line">
                    {variant.message}
                  </p>
                </div>
              ))}
            </div>

            {/* Cross-sell Recommendations */}
            {result.crossSellSuggestions.length > 0 && activeItem && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
                <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <TrendingUp className="w-4 h-4 text-emerald-600" />
                  <span>Cơ hội bán chéo &amp; gia hạn cho {activeItem.rec.customerName}</span>
                </div>
                <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white overflow-hidden">
                  {result.crossSellSuggestions.map((sug, idx) => (
                    <div
                      key={idx}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-semibold text-slate-900 flex flex-wrap items-center gap-1.5">
                          <span>{sug.serviceName}</span>
                          {sug.recommendedPackage && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="text-[#005aab]">{sug.recommendedPackage}</span>
                            </>
                          )}
                          {sug.estimatedFeePreTax > 0 && (
                            <>
                              <span className="text-slate-300" aria-hidden="true">
                                ·
                              </span>
                              <span className="tabular-nums text-emerald-700">
                                ~{formatVND(sug.estimatedFeePreTax)}
                              </span>
                            </>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed">{sug.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onCreateUpsellRecord({
                            baseRecord: activeItem.rec,
                            serviceName: sug.serviceName,
                            packageName: sug.recommendedPackage,
                            feePreTax: sug.estimatedFeePreTax,
                            registrationType: goal === 'RENEWAL' ? 'RENEW' : 'NEW',
                          })
                        }
                        className="h-8 px-3 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Tạo công việc</span>
                      </button>
                    </div>
                  ))}
                </div>
                {result.callTip && (
                  <p className="text-xs text-slate-600 pt-0.5">
                    <strong className="text-slate-800">Mẹo chốt nhanh:</strong> {result.callTip}
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
