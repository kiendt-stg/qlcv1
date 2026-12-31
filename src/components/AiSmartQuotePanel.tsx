import React, { useMemo, useState } from 'react';
import {
  Calculator,
  Check,
  Copy,
  Download,
  FilePlus2,
  FileSignature,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { CustomerDirectoryItem, ToastType } from '../types';
import { formatVND, getDefaultTaxRatePct } from '../utils/formatters';
import { QuoteTemplateMeta, collectSuggestedPackages } from '../utils/quoteStore';
import {
  AiQuoteAdvisorResult,
  AiQuotePlanOption,
  requestAiQuoteAdvisor,
} from '../utils/aiWorkspaceTools';

interface AiSmartQuotePanelProps {
  services: string[];
  quotes: QuoteTemplateMeta[];
  customerDirectory: CustomerDirectoryItem[];
  senderName?: string;
  onApplyPlanToWork: (params: {
    plan: AiQuotePlanOption;
    customer?: CustomerDirectoryItem | null;
    customerNameInput: string;
    taxIdInput: string;
    openWordExportAfterSave: boolean;
  }) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const SAMPLE_NEEDS = [
  {
    label: 'Doanh nghiệp mới (CA + HĐĐT)',
    segment: 'Doanh nghiệp mới thành lập',
    need: 'Công ty mới thành lập cần đăng ký Chữ ký số VNPT-CA gói 3 năm kèm Token và Hóa đơn điện tử khoảng 1.000 số/năm.',
  },
  {
    label: 'Trường học (Học bạ + Biên lai)',
    segment: 'Trường học / Giáo dục',
    need: 'Trường tiểu học khoảng 35 giáo viên cần SmartCA ký số học bạ điện tử và dịch vụ Biên lai điện tử thu học phí cho 800 học sinh.',
  },
  {
    label: 'Hộ kinh doanh (Máy tính tiền)',
    segment: 'Hộ kinh doanh',
    need: 'Hộ kinh doanh quán ăn cần Hóa đơn điện tử khởi tạo từ máy tính tiền và chữ ký số 1 năm chi phí tiết kiệm.',
  },
];

export const AiSmartQuotePanel: React.FC<AiSmartQuotePanelProps> = ({
  services,
  quotes,
  customerDirectory,
  senderName = '',
  onApplyPlanToWork,
  showToast,
}) => {
  const [customerSegment, setCustomerSegment] = useState('Doanh nghiệp');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [customerNeed, setCustomerNeed] = useState('');
  const [loading, setLoading] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [result, setResult] = useState<AiQuoteAdvisorResult | null>(null);
  const [copiedQuote, setCopiedQuote] = useState(false);

  const allQuotePackages = useMemo(() => collectSuggestedPackages(quotes, [], ''), [quotes]);

  const pickedDirectoryCustomer = useMemo(() => {
    if (!selectedCustomerKey) return null;
    return (
      customerDirectory.find(
        (c) => `${c.taxId}__${c.customerName}` === selectedCustomerKey
      ) || null
    );
  }, [customerDirectory, selectedCustomerKey]);

  const handleGenerateAdvice = async () => {
    if (!customerNeed.trim() || loading) {
      showToast('Vui lòng mô tả nhu cầu của khách hàng.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await requestAiQuoteAdvisor({
        customerNeed,
        customerSegment,
        customerName: customerName.trim(),
        taxId: taxId.trim(),
        availableServices: services,
        quotePackages: allQuotePackages.map((item) => ({
          quoteName: item.quoteName,
          serviceName: item.resolvedServiceName || item.quoteServiceName || '',
          packageName: item.pkg.packageName,
          cycleMonths: item.pkg.cycleMonths || 0,
          feePreTax: item.pkg.feePreTax || 0,
          equipmentFee: item.pkg.equipmentFee || 0,
          equipmentQty: item.pkg.equipmentQty || 0,
          note: item.pkg.note || '',
        })),
      });
      setResult(res);
      showToast('AI đã phân tích nhu cầu và lập xong các phương án báo giá.', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể tư vấn báo giá AI.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCopyZaloQuote = async () => {
    if (!result?.zaloQuoteMessage) return;
    try {
      await navigator.clipboard.writeText(result.zaloQuoteMessage);
      setCopiedQuote(true);
      setTimeout(() => setCopiedQuote(false), 1800);
      showToast('Đã sao chép tin nhắn báo giá gửi Zalo.', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  const handleExportWordProposal = async () => {
    if (!result || exportingDocx) return;
    setExportingDocx(true);
    try {
      const { generateQuoteProposalDocx } = await import('../utils/customDocxMerge');
      const { blob, fileName } = await generateQuoteProposalDocx({
        customerSegment,
        customerName: customerName.trim(),
        taxId: taxId.trim(),
        customerNeed,
        senderName,
        result,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast(`Đã xuất file Word đề xuất "${fileName}".`, 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể xuất file Word đề xuất.', 'error');
    } finally {
      setExportingDocx(false);
    }
  };

  return (
    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
      {/* LEFT: Customer Need Input */}
      <div className="lg:col-span-5 flex flex-col gap-3">
        <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Calculator className="w-4 h-4 text-[#005aab]" />
              <span>Nhu cầu khách hàng &amp; Kho báo giá</span>
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {allQuotePackages.length} gói giá sẵn có
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Phân khúc khách hàng
              </label>
              <select
                value={customerSegment}
                onChange={(e) => setCustomerSegment(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="Doanh nghiệp">Doanh nghiệp</option>
                <option value="Doanh nghiệp mới thành lập">Doanh nghiệp mới thành lập</option>
                <option value="Hộ kinh doanh">Hộ kinh doanh</option>
                <option value="Trường học / Giáo dục">Trường học / Giáo dục</option>
                <option value="Cơ quan hành chính / Y tế">Cơ quan hành chính / Y tế</option>
                <option value="Cá nhân">Cá nhân</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Chọn KH cũ (nếu có)
              </label>
              <select
                value={selectedCustomerKey}
                onChange={(e) => {
                  const key = e.target.value;
                  setSelectedCustomerKey(key);
                  const found = customerDirectory.find(
                    (c) => `${c.taxId}__${c.customerName}` === key
                  );
                  if (found) {
                    setCustomerName(found.customerName);
                    setTaxId(found.taxId);
                  }
                }}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="">-- Khách hàng mới --</option>
                {customerDirectory.slice(0, 80).map((c) => (
                  <option
                    key={`${c.taxId}__${c.customerName}`}
                    value={`${c.taxId}__${c.customerName}`}
                  >
                    {c.taxId ? `${c.taxId} - ` : ''}
                    {c.customerName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Tên khách hàng / đơn vị (tùy chọn)"
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
            />
            <input
              type="text"
              value={taxId}
              onChange={(e) => setTaxId(e.target.value)}
              placeholder="MST / CCCD (tùy chọn)"
              className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Mô tả nhu cầu thực tế khách hỏi
            </label>
            <textarea
              rows={5}
              value={customerNeed}
              onChange={(e) => setCustomerNeed(e.target.value)}
              placeholder="VD: Bên trường cần 30 SmartCA cho giáo viên ký học bạ điện tử và gói Biên lai điện tử 500 số trong 1 năm..."
              className="w-full p-3 rounded-xl border border-slate-300 bg-white text-xs leading-relaxed"
            />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerateAdvice()}
            className="w-full h-10 rounded-xl bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI đang đối chiếu bảng giá &amp; lập phương án...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>AI Tư vấn gói &amp; Soạn báo giá</span>
              </>
            )}
          </button>

          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-semibold text-slate-500">
              Chọn nhanh tình huống mẫu:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {SAMPLE_NEEDS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    setCustomerSegment(sample.segment);
                    setCustomerNeed(sample.need);
                  }}
                  className="px-2.5 py-1 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-[11px] font-medium text-slate-700 cursor-pointer"
                >
                  {sample.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* RIGHT: Recommended Plans & Zalo Quote Text */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        {!result ? (
          <div className="flex-1 rounded-xl border border-slate-200 bg-slate-50/50 p-6 flex flex-col items-center justify-center text-center gap-2">
            <Calculator className="w-8 h-8 text-[#005aab]" />
            <div className="text-sm font-semibold text-slate-900">
              Đề xuất phương án gói cước &amp; tính sẵn thuế VAT
            </div>
            <p className="text-xs text-slate-500 max-w-md">
              AI tự đối chiếu nhu cầu khách hàng với toàn bộ bảng báo giá bạn đã tải lên để đề xuất 2–3 phương án kèm tin nhắn báo giá gửi Zalo và nút chuyển thẳng sang Hợp đồng.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5">
              <div className="text-xs font-bold text-slate-900">
                Phương án đề xuất &amp; Dự toán ({result.plans.length} phương án)
              </div>
              <button
                type="button"
                disabled={exportingDocx}
                onClick={() => void handleExportWordProposal()}
                className="h-8 px-3 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
              >
                {exportingDocx ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>Xuất Word Đề xuất</span>
              </button>
            </div>

            {result.needSummary && (
              <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2.5 text-xs text-slate-800">
                <strong className="text-[#005aab]">Phân tích nhu cầu:</strong>{' '}
                {result.needSummary}
              </div>
            )}

            {/* Plans */}
            <div className="space-y-2.5">
              {result.plans.map((plan, idx) => {
                const totalPreTax = plan.feePreTax + plan.equipmentFee;
                const vatPct = getDefaultTaxRatePct();
                const totalAfterVat = Math.round(totalPreTax * (1 + vatPct / 100));
                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-bold text-slate-900">{plan.planName}</span>
                          <span className="text-slate-300" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-semibold text-[#005aab]">{plan.badge}</span>
                        </div>
                        <p className="text-xs text-slate-600">{plan.summary}</p>
                      </div>
                      <div className="text-right tabular-nums shrink-0">
                        <div className="text-sm font-bold text-slate-900">
                          {formatVND(totalAfterVat)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Trước VAT: {formatVND(totalPreTax)}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600 tabular-nums pt-1 border-t border-slate-100">
                      <span>
                        Dịch vụ: <strong className="text-slate-800">{plan.services.join(', ')}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Gói: <strong className="text-slate-800">{plan.packageName}</strong>
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Chu kỳ:{' '}
                        <strong className="text-slate-800">
                          {plan.cycleMonths > 0 ? `${plan.cycleMonths} tháng` : 'Theo gói'}
                        </strong>
                      </span>
                      {plan.equipmentFee > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            Thiết bị: {formatVND(plan.equipmentFee)} (SL {plan.equipmentQty || 1})
                          </span>
                        </>
                      )}
                    </div>

                    {plan.priceSourceNote && (
                      <div className="text-[11px] text-slate-500">{plan.priceSourceNote}</div>
                    )}

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          onApplyPlanToWork({
                            plan,
                            customer: pickedDirectoryCustomer,
                            customerNameInput: customerName,
                            taxIdInput: taxId,
                            openWordExportAfterSave: false,
                          })
                        }
                        className="h-8 px-3 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        <span>Lập công việc</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onApplyPlanToWork({
                            plan,
                            customer: pickedDirectoryCustomer,
                            customerNameInput: customerName,
                            taxIdInput: taxId,
                            openWordExportAfterSave: true,
                          })
                        }
                        className="h-8 px-3 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <FileSignature className="w-3.5 h-3.5" />
                        <span>Chốt &amp; Xuất Hợp đồng</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Ready-to-send Zalo Quote */}
            {result.zaloQuoteMessage && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-900">
                    Tin nhắn Báo giá chuẩn gửi Zalo
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyZaloQuote()}
                    className="h-7 px-2.5 rounded-md bg-white hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    {copiedQuote ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span className="text-emerald-700">Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Sao chép báo giá</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-slate-800 leading-relaxed whitespace-pre-line bg-white rounded-lg border border-slate-200 p-3">
                  {result.zaloQuoteMessage}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
