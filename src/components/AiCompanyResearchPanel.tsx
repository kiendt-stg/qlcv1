import React, { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  PhoneCall,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { CustomerDirectoryItem, ToastType } from '../types';
import {
  AiCompanyResearchResult,
  requestAiCompanyResearch,
} from '../utils/aiMultimodalApi';
import { VNPT_AI_BANNER_IMAGE, VnptBrandBanner } from './VisualEmblems';

interface AiCompanyResearchPanelProps {
  customerDirectory: CustomerDirectoryItem[];
  services: string[];
  senderName: string;
  showToast: (msg: string, type?: ToastType) => void;
}

export const AiCompanyResearchPanel: React.FC<AiCompanyResearchPanelProps> = ({
  customerDirectory,
  services,
  senderName,
  showToast,
}) => {
  const [query, setQuery] = useState('');
  const [taxId, setTaxId] = useState('');
  const [existingServices, setExistingServices] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiCompanyResearchResult | null>(null);
  const [copiedKey, setCopiedKey] = useState<'zalo' | 'call' | null>(null);
  const [customerPickKw, setCustomerPickKw] = useState('');

  const quickCustomers = useMemo(() => {
    const kw = customerPickKw.trim().toLowerCase();
    const list = customerDirectory.filter((c) => {
      if (!kw) return true;
      return (
        c.customerName.toLowerCase().includes(kw) ||
        c.taxId.toLowerCase().includes(kw)
      );
    });
    return list.slice(0, 8);
  }, [customerDirectory, customerPickKw]);

  const handleSelectDirectoryCustomer = (cust: CustomerDirectoryItem) => {
    setQuery(cust.customerName);
    setTaxId(cust.taxId || '');
    setExistingServices(cust.lastServices || []);
  };

  const handleResearch = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (loading) return;
    if (!query.trim() && !taxId.trim()) {
      showToast('Vui lòng nhập Tên doanh nghiệp hoặc Mã số thuế cần tra cứu.', 'warning');
      return;
    }

    setLoading(true);
    try {
      const data = await requestAiCompanyResearch({
        query: query.trim(),
        taxId: taxId.trim(),
        existingServices,
        availableServices: services,
        senderName,
      });
      setResult(data);
      showToast(
        `Đã hoàn tất tra cứu trực tuyến về ${data.companyName} (${data.citations.length} nguồn tham khảo).`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể tra cứu doanh nghiệp qua Google Search AI.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopyText = async (kind: 'zalo' | 'call', text: string) => {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(kind);
      setTimeout(() => setCopiedKey(null), 1800);
      showToast(
        kind === 'zalo' ? 'Đã sao chép tin nhắn tiếp cận Zalo.' : 'Đã sao chép kịch bản gọi điện.',
        'success'
      );
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  return (
    <div className="p-4 sm:p-5 space-y-4 flex-1 flex flex-col">
      <VnptBrandBanner
        imageSrc={VNPT_AI_BANNER_IMAGE}
        imageAlt="AI Tra cứu doanh nghiệp trực tuyến qua Google Search"
        eyebrow="Google Search Grounding · Tình Báo Kinh Doanh B2B"
        title="Tra cứu Doanh nghiệp thời gian thực & Gợi ý Bán chéo dịch vụ VNPT"
        subtitle="Tìm kiếm thông tin hoạt động, ngành nghề, quy mô thực tế trên Internet kèm đường dẫn nguồn kiểm chứng, sau đó gợi ý gói VNPT bán chéo và kịch bản Zalo sát nhu cầu."
        compact
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 flex-1">
        {/* Left Search & Customer Picker (4 cols) */}
        <div className="lg:col-span-4 space-y-3">
          <form
            onSubmit={(e) => void handleResearch(e)}
            className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
          >
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Thông tin doanh nghiệp cần tra cứu</span>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tên công ty / Tổ chức / Trường học
              </label>
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="VD: Công ty TNHH Xây dựng Minh Phát Cần Thơ"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Mã số thuế (nếu có)
              </label>
              <input
                type="text"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
                placeholder="VD: 1801234567"
                className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:border-[#005aab]"
              />
            </div>

            {existingServices.length > 0 && (
              <div className="text-[11px] text-slate-600 bg-white border border-slate-200 rounded-lg px-2.5 py-2">
                <span className="font-semibold text-slate-800">Đang dùng VNPT: </span>
                <span>{existingServices.join(', ')}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-9 px-4 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang tìm kiếm Google &amp; phân tích...</span>
                </>
              ) : (
                <>
                  <Search className="w-3.5 h-3.5" />
                  <span>Tra cứu trực tuyến &amp; Gợi ý bán chéo</span>
                </>
              )}
            </button>
          </form>

          {/* Quick Pick from Customer Directory */}
          {customerDirectory.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-[#005aab]" />
                <span>Chọn nhanh khách hàng trong sổ</span>
              </div>
              <input
                type="text"
                value={customerPickKw}
                onChange={(e) => setCustomerPickKw(e.target.value)}
                placeholder="Lọc theo tên hoặc MST..."
                className="w-full h-8 px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-900 focus:outline-none focus:border-[#005aab]"
              />
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {quickCustomers.map((cust, idx) => (
                  <button
                    key={cust.id || `${cust.taxId}_${cust.customerName}_${idx}`}
                    type="button"
                    onClick={() => handleSelectDirectoryCustomer(cust)}
                    className="w-full py-2 px-1.5 text-left hover:bg-blue-50/70 rounded-md transition cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-slate-800 line-clamp-1">
                      {cust.customerName}
                    </div>
                    <div className="text-[11px] text-slate-500 flex items-center justify-between gap-2 mt-0.5">
                      <span className="font-mono">{cust.taxId || 'Chưa có MST'}</span>
                      <span className="truncate max-w-[140px]">
                        {(cust.lastServices || []).slice(0, 2).join(', ')}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Grounded Intelligence Results (8 cols) */}
        <div className="lg:col-span-8 flex flex-col">
          {!result ? (
            <div className="flex-1 min-h-[300px] rounded-xl border border-slate-200 bg-slate-50/50 p-6 flex flex-col items-center justify-center text-center gap-2.5">
              <div className="w-11 h-11 rounded-xl bg-blue-50 border border-blue-200 text-[#005aab] flex items-center justify-center">
                <Globe className="w-5 h-5" />
              </div>
              <div className="text-sm font-bold text-slate-900">
                Tra cứu hồ sơ doanh nghiệp trực tuyến bằng Google Search AI
              </div>
              <p className="text-xs text-slate-500 max-w-md leading-relaxed">
                Nhập tên doanh nghiệp hoặc chọn khách hàng có sẵn bên trái. AI sẽ tìm thông tin công khai mới nhất trên Internet, đề xuất gói VNPT bán chéo phù hợp và viết sẵn kịch bản Zalo cá nhân hóa.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Company Profile Header Card */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h4 className="text-sm sm:text-base font-bold text-slate-900">
                      {result.companyName}
                    </h4>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 mt-1">
                      {result.taxIdFound && (
                        <span>
                          MST: <strong className="font-mono text-slate-900">{result.taxIdFound}</strong>
                        </span>
                      )}
                      {result.industry && (
                        <span>
                          Ngành: <strong className="text-[#005aab]">{result.industry}</strong>
                        </span>
                      )}
                      {result.location && <span>Địa bàn: {result.location}</span>}
                    </div>
                  </div>
                  {result.scaleEstimate && (
                    <span className="text-xs font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2.5 py-1 rounded-md">
                      {result.scaleEstimate}
                    </span>
                  )}
                </div>

                <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed whitespace-pre-line">
                  {result.summary}
                </p>

                {result.digitalSignals.length > 0 && (
                  <div className="pt-1 space-y-1.5">
                    <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-[#005aab]" />
                      <span>Tín hiệu &amp; Nhu cầu Chuyển đổi số phát hiện</span>
                    </div>
                    <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-700">
                      {result.digitalSignals.map((sig, idx) => (
                        <li
                          key={idx}
                          className="rounded-lg bg-slate-50 border border-slate-200/80 px-2.5 py-2 leading-relaxed"
                        >
                          {sig}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              {/* Cross-sell Recommendations */}
              {result.recommendedServices.length > 0 && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2.5">
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#005aab]" />
                    <span>Gợi ý Gói dịch vụ VNPT bán chéo ({result.recommendedServices.length})</span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {result.recommendedServices.map((rec, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#005aab]">
                            {rec.serviceName}
                          </span>
                          <span
                            className={`text-[11px] font-bold ${
                              rec.priority === 'HIGH' ? 'text-rose-700' : 'text-slate-500'
                            }`}
                          >
                            {rec.priority === 'HIGH' ? 'Ưu tiên cao' : 'Bổ sung'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-700 leading-relaxed">{rec.reason}</p>
                        {rec.suggestedPitch && (
                          <p className="text-[11px] text-slate-600 italic border-t border-slate-200 pt-1.5">
                            “{rec.suggestedPitch}”
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Outreach Scripts */}
              {(result.zaloOutreachScript || result.callOpeningScript) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {result.zaloOutreachScript && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          Tin nhắn Zalo cá nhân hóa
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText('zalo', result.zaloOutreachScript)}
                          className="h-7 px-2.5 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'zalo' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Sao chép</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 border border-slate-200/80 rounded-lg p-2.5">
                        {result.zaloOutreachScript}
                      </div>
                    </div>
                  )}

                  {result.callOpeningScript && (
                    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 inline-flex items-center gap-1.5">
                          <PhoneCall className="w-3.5 h-3.5 text-[#005aab]" />
                          <span>Kịch bản gọi điện 30 giây</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleCopyText('call', result.callOpeningScript)}
                          className="h-7 px-2.5 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedKey === 'call' ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              <span className="text-emerald-700">Đã chép</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              <span>Sao chép</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="text-xs text-slate-700 leading-relaxed whitespace-pre-line bg-slate-50 border border-slate-200/80 rounded-lg p-2.5">
                        {result.callOpeningScript}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Clickable Google Search Grounded Citations */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2">
                <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Nguồn kiểm chứng từ Google Search ({result.citations.length})</span>
                </div>
                {result.citations.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {result.citations.map((src, idx) => (
                      <a
                        key={`${src.url}_${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 hover:border-[#005aab]/50 text-xs font-medium text-[#005aab] transition max-w-xs"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{src.title}</span>
                      </a>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">
                    Không có đường dẫn trích dẫn bổ sung từ kết quả tìm kiếm cho truy vấn này.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
