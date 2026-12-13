import React, { useMemo, useState } from 'react';
import {
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FileSignature,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { CustomerDirectoryItem, ToastType } from '../types';
import { formatVND } from '../utils/formatters';
import { QuoteTemplateMeta, collectSuggestedPackages } from '../utils/quoteStore';
import {
  AiIndustryProposalResult,
  AiQuotePlanOption,
  requestAiIndustryProposal,
} from '../utils/aiWorkspaceTools';
import { generateIndustryProposalDocx } from '../utils/customDocxMerge';

interface AiIndustryProposalPanelProps {
  services: string[];
  quotes: QuoteTemplateMeta[];
  customerDirectory: CustomerDirectoryItem[];
  senderName: string;
  onApplyPlanToWork: (params: {
    plan: AiQuotePlanOption;
    customer?: CustomerDirectoryItem | null;
    customerNameInput: string;
    taxIdInput: string;
    openWordExportAfterSave: boolean;
  }) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const INDUSTRY_PRESETS = [
  {
    label: 'Trường học / Giáo dục',
    scale: 'Đơn vị sự nghiệp / Trường học',
    note: 'Cần ký số học bạ điện tử, biên lai thu học phí và hóa đơn điện tử.',
  },
  {
    label: 'Phòng khám / Nhà thuốc',
    scale: 'Doanh nghiệp vừa & nhỏ',
    note: 'Cần hóa đơn điện tử khởi tạo từ máy tính tiền và ký số đơn thuốc điện tử.',
  },
  {
    label: 'Doanh nghiệp Xây dựng',
    scale: 'Doanh nghiệp vừa & nhỏ',
    note: 'Cần chữ ký số đấu thầu qua mạng, ký hồ sơ nghiệm thu, hóa đơn & BHXH.',
  },
  {
    label: 'Hộ kinh doanh / F&B',
    scale: 'Hộ kinh doanh / Siêu nhỏ',
    note: 'Cần hóa đơn điện tử máy tính tiền và chữ ký số kê khai thuế tiết kiệm.',
  },
  {
    label: 'Hợp tác xã / Nông nghiệp',
    scale: 'Hợp tác xã / Tổ chức',
    note: 'Cần hóa đơn điện tử xuất bán nông sản, chữ ký số và khai BHXH.',
  },
  {
    label: 'Cơ quan hành chính / UBND',
    scale: 'Cơ quan Nhà nước',
    note: 'Cần SmartCA ký số văn bản điều hành, chứng thư số tổ chức và biên lai điện tử.',
  },
];

function triggerBlobDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const AiIndustryProposalPanel: React.FC<AiIndustryProposalPanelProps> = ({
  services,
  quotes,
  customerDirectory,
  senderName,
  onApplyPlanToWork,
  showToast,
}) => {
  const [industryName, setIndustryName] = useState('Trường học / Giáo dục');
  const [companyScale, setCompanyScale] = useState('Đơn vị sự nghiệp / Trường học');
  const [selectedCustomerKey, setSelectedCustomerKey] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [extraNeed, setExtraNeed] = useState('');
  const [loading, setLoading] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [copiedZalo, setCopiedZalo] = useState(false);
  const [result, setResult] = useState<AiIndustryProposalResult | null>(null);

  const allQuotePackages = useMemo(
    () => collectSuggestedPackages(quotes, [], ''),
    [quotes]
  );

  const pickedDirectoryCustomer = useMemo(() => {
    if (!selectedCustomerKey) return null;
    return (
      customerDirectory.find(
        (c) => `${c.taxId}__${c.customerName}` === selectedCustomerKey
      ) || null
    );
  }, [customerDirectory, selectedCustomerKey]);

  const handleGenerate = async () => {
    if (!industryName.trim() || loading) {
      showToast('Vui lòng chọn hoặc nhập ngành nghề của khách hàng.', 'warning');
      return;
    }
    setLoading(true);
    try {
      const res = await requestAiIndustryProposal({
        industryName: industryName.trim(),
        companyScale,
        customerName: customerName.trim(),
        taxId: taxId.trim(),
        extraNeed: extraNeed.trim(),
        senderName,
        availableServices: services,
        quotePackages: allQuotePackages.map((item) => ({
          quoteName: item.quoteName,
          serviceName: item.resolvedServiceName || item.quoteServiceName || '',
          packageName: item.pkg.packageName,
          cycleMonths: item.pkg.cycleMonths || 12,
          feePreTax: item.pkg.feePreTax || 0,
          equipmentFee: item.pkg.equipmentFee || 0,
          note: item.pkg.note || '',
        })),
      });
      setResult(res);
      showToast('AI đã thiết kế xong Đề xuất giải pháp & Combo gói cước.', 'success');
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Không thể tạo đề xuất giải pháp theo ngành.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyZalo = async () => {
    if (!result?.zaloProposalMessage) return;
    try {
      await navigator.clipboard.writeText(result.zaloProposalMessage);
      setCopiedZalo(true);
      window.setTimeout(() => setCopiedZalo(false), 1800);
      showToast('Đã sao chép tin nhắn đề xuất giải pháp gửi Zalo.', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  const handleDownloadDocx = async () => {
    if (!result || exportingDocx) return;
    setExportingDocx(true);
    try {
      const { blob, fileName } = await generateIndustryProposalDocx({
        industryName,
        companyScale,
        customerName: customerName.trim() || undefined,
        senderName,
        result,
      });
      triggerBlobDownload(blob, fileName);
      showToast(`Đã tải file đề xuất Word: ${fileName}`, 'success');
    } catch {
      showToast('Không thể xuất file Word đề xuất giải pháp.', 'error');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleCreateWorkFromCombo = (openWordExportAfterSave: boolean) => {
    if (!result || result.recommendedServices.length === 0) return;
    const svcs = Array.from(
      new Set(result.recommendedServices.map((s) => s.serviceName).filter(Boolean))
    );
    const totalSvcPreTax = result.recommendedServices.reduce(
      (sum, s) => sum + (Number(s.estimatedFeePreTax) || 0),
      0
    );
    const totalEquipFee = result.recommendedServices.reduce(
      (sum, s) => sum + (Number(s.equipmentFee) || 0),
      0
    );
    const maxCycle = Math.max(
      12,
      ...result.recommendedServices.map((s) => Number(s.cycleMonths) || 12)
    );
    const comboPkgSummary = result.recommendedServices
      .map((s) => `${s.serviceName}: ${s.packageName}`)
      .join(' + ')
      .slice(0, 120);

    const plan: AiQuotePlanOption = {
      planName: result.solutionTitle,
      badge: industryName,
      summary: result.industryOverview,
      services: svcs,
      packageName: comboPkgSummary,
      cycleMonths: maxCycle,
      serviceQty: 1,
      feePreTax: totalSvcPreTax,
      equipmentFee: totalEquipFee,
      equipmentQty: totalEquipFee > 0 ? 1 : 0,
      priceSourceNote: 'Combo giải pháp theo ngành AI',
    };

    onApplyPlanToWork({
      plan,
      customer: pickedDirectoryCustomer,
      customerNameInput: customerName.trim(),
      taxIdInput: taxId.trim(),
      openWordExportAfterSave,
    });
  };

  return (
    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
      {/* LEFT: Industry & Customer Context */}
      <div className="lg:col-span-5 flex flex-col gap-3">
        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Briefcase className="w-4 h-4 text-[#005aab]" />
              <span>Thông tin ngành nghề &amp; khách hàng</span>
            </span>
            <span className="text-[11px] text-slate-500 tabular-nums">
              {allQuotePackages.length} gói giá tham chiếu
            </span>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-600 mb-1.5">
              Chọn nhanh ngành nghề phổ biến
            </div>
            <div className="flex flex-wrap gap-1.5">
              {INDUSTRY_PRESETS.map((preset) => {
                const active =
                  industryName.trim().toLowerCase() === preset.label.toLowerCase();
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setIndustryName(preset.label);
                      setCompanyScale(preset.scale);
                      if (!extraNeed.trim()) setExtraNeed(preset.note);
                    }}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? 'bg-blue-50 border-[#005aab] text-[#005aab] font-semibold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Ngành nghề / Lĩnh vực *
              </label>
              <input
                type="text"
                value={industryName}
                onChange={(e) => setIndustryName(e.target.value)}
                placeholder="VD: Phòng khám nha khoa, Spa, Logistics..."
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs focus:outline-none focus:border-[#005aab]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Quy mô đơn vị
              </label>
              <select
                value={companyScale}
                onChange={(e) => setCompanyScale(e.target.value)}
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
              >
                <option value="Hộ kinh doanh / Siêu nhỏ">Hộ kinh doanh / Siêu nhỏ</option>
                <option value="Doanh nghiệp vừa & nhỏ">Doanh nghiệp vừa &amp; nhỏ</option>
                <option value="Đơn vị sự nghiệp / Trường học">Đơn vị sự nghiệp / Trường học</option>
                <option value="Cơ quan Nhà nước">Cơ quan Nhà nước</option>
                <option value="Hợp tác xã / Tổ chức">Hợp tác xã / Tổ chức</option>
                <option value="Doanh nghiệp lớn / Chuỗi chi nhánh">
                  Doanh nghiệp lớn / Chuỗi chi nhánh
                </option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Chọn khách hàng trong Danh bạ (tùy chọn)
            </label>
            <select
              value={selectedCustomerKey}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedCustomerKey(val);
                const found = customerDirectory.find(
                  (c) => `${c.taxId}__${c.customerName}` === val
                );
                if (found) {
                  setCustomerName(found.customerName);
                  setTaxId(found.taxId || '');
                }
              }}
              className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
            >
              <option value="">-- Nhập khách mới hoặc tư vấn chung theo ngành --</option>
              {customerDirectory.slice(0, 120).map((c) => {
                const key = `${c.taxId}__${c.customerName}`;
                return (
                  <option key={key} value={key}>
                    {c.customerName} {c.taxId ? `(${c.taxId})` : ''}
                  </option>
                );
              })}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Tên khách hàng (nếu có)
              </label>
              <input
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="VD: Trường THCS Nguyễn Du"
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                MST / CCCD
              </label>
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="10 hoặc 13 chữ số..."
                className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Bối cảnh hoặc yêu cầu cụ thể (tùy chọn)
            </label>
            <textarea
              rows={3}
              value={extraNeed}
              onChange={(e) => setExtraNeed(e.target.value)}
              placeholder="VD: Phòng khám có 3 bác sĩ cần ký số đơn thuốc điện tử và xuất khoảng 500 hóa đơn/tháng..."
              className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-xs leading-relaxed focus:outline-none focus:border-[#005aab]"
            />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleGenerate()}
            className="w-full h-10 rounded-lg btn-primary-vnpt text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI đang thiết kế combo giải pháp ngành...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>AI Thiết kế Đề xuất &amp; Combo gói cước</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* RIGHT: Generated Solution Proposal */}
      <div className="lg:col-span-7 flex flex-col gap-3">
        {!result ? (
          <div className="flex-1 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-8 flex flex-col items-center justify-center text-center space-y-2.5">
            <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 text-[#005aab] flex items-center justify-center">
              <Briefcase className="w-5 h-5" />
            </div>
            <div className="text-sm font-bold text-slate-800">
              Chưa có đề xuất giải pháp nào được tạo
            </div>
            <p className="text-xs text-slate-500 max-w-md leading-relaxed">
              Chọn ngành nghề ở cột bên trái để AI phân tích quy định pháp lý đặc thù của ngành đó, đề xuất combo dịch vụ VNPT tối ưu từ Kho báo giá và soạn sẵn bản Word + tin nhắn Zalo chào hàng.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Overview */}
            <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900">{result.solutionTitle}</h3>
                <div className="text-xs font-bold text-[#005aab] tabular-nums">
                  Tổng combo dự kiến: {formatVND(result.totalEstimatedPreTax)} (trước VAT)
                </div>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed">
                {result.industryOverview}
              </p>
              {result.painPoints.length > 0 && (
                <div className="pt-1 space-y-1">
                  <div className="text-[11px] font-bold text-slate-700">
                    Nhu cầu &amp; Quy định đặc thù ngành:
                  </div>
                  <ul className="space-y-1 text-xs text-slate-700">
                    {result.painPoints.map((pt, idx) => (
                      <li key={idx} className="flex items-start gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#005aab] shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>

            {/* Recommended Services Table */}
            <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
              <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                Combo dịch vụ VNPT đề xuất ({result.recommendedServices.length} dịch vụ)
              </div>
              <div className="divide-y divide-slate-200">
                {result.recommendedServices.map((item, idx) => (
                  <div key={idx} className="p-3.5 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900">
                        {idx + 1}. {item.serviceName}
                        {item.packageName ? ` — ${item.packageName}` : ''}
                      </div>
                      <div className="font-bold text-[#005aab] tabular-nums">
                        {formatVND(item.estimatedFeePreTax + item.equipmentFee)} /{' '}
                        {item.cycleMonths}T
                      </div>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      {item.whyThisIndustryNeedsIt}
                    </p>
                    <div className="text-[11px] text-slate-500 flex flex-wrap gap-3 tabular-nums">
                      <span>Phí DV: {formatVND(item.estimatedFeePreTax)}</span>
                      {item.equipmentFee > 0 && (
                        <span>Thiết bị/Token: {formatVND(item.equipmentFee)}</span>
                      )}
                      <span>Nguồn giá: {item.priceSourceNote}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Benefits & Timeline */}
            {(result.comboBenefits.length > 0 || result.implementationTimeline) && (
              <div className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2 text-xs">
                {result.comboBenefits.length > 0 && (
                  <div className="space-y-1">
                    <div className="font-bold text-slate-800">Lợi ích khi dùng đồng bộ VNPT:</div>
                    <ul className="space-y-1 text-slate-700">
                      {result.comboBenefits.map((b, i) => (
                        <li key={i}>• {b}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.implementationTimeline && (
                  <div className="pt-1.5 border-t border-slate-100 text-slate-700">
                    <strong>Lộ trình triển khai:</strong> {result.implementationTimeline}
                  </div>
                )}
              </div>
            )}

            {/* Zalo Proposal Message */}
            {result.zaloProposalMessage && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Tin nhắn Zalo chào giải pháp gửi khách
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyZalo()}
                    className="h-7 px-2.5 rounded-md bg-white hover:bg-blue-50 border border-slate-300 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedZalo ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Sao chép Zalo</span>
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  rows={5}
                  value={result.zaloProposalMessage}
                  onChange={(e) =>
                    setResult((prev) =>
                      prev ? { ...prev, zaloProposalMessage: e.target.value } : prev
                    )
                  }
                  className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-[#005aab]"
                />
              </div>
            )}

            {/* Actions Footer */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                disabled={exportingDocx}
                onClick={() => void handleDownloadDocx()}
                className="h-9 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {exportingDocx ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5 text-[#005aab]" />
                )}
                <span>Tải Đề xuất (.docx)</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleCreateWorkFromCombo(false)}
                  className="h-9 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Đưa Combo vào Công việc</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleCreateWorkFromCombo(true)}
                  className="h-9 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Tạo CV &amp; Xuất Hợp đồng</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
