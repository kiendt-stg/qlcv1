import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  CheckSquare,
  ClipboardList,
  Copy,
  Download,
  FilePlus2,
  FileUp,
  Loader2,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { ToastType } from '../types';
import { formatVND } from '../utils/formatters';
import {
  AiQuotePlanOption,
  AiRfqChecklistResult,
  RfqChecklistCategory,
  requestAiRfqChecklist,
} from '../utils/aiWorkspaceTools';
import { generateRfqChecklistDocx } from '../utils/customDocxMerge';

interface AiRfqChecklistPanelProps {
  services: string[];
  onCreateProjectWork: (params: {
    plan: AiQuotePlanOption;
    customerNameInput: string;
    taxIdInput: string;
    openWordExportAfterSave: boolean;
  }) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const ACCEPTED_RFQ_FILES =
  '.pdf,.docx,.doc,.txt,.md,.html,.htm,.rtf,.xlsx,.xls,.csv,image/*,.jpg,.jpeg,.png,.webp,.heic,.heif';

const SAMPLE_RFQ_TEXT =
  'TRƯỜNG THPT LÊ LỢI - CÔNG VĂN SỐ 118/TM-THPT ngày 10/12/2026 V/v Mời chào giá cung cấp dịch vụ Chữ ký số VNPT SmartCA cho 45 giáo viên và Biên lai điện tử thu học phí cho 1.200 học sinh năm học 2026-2027.\n' +
  '1. Yêu cầu hồ sơ gồm: Bảng báo giá đã bao gồm VAT có ký đóng dấu và hiệu lực tối thiểu 30 ngày; Bản sao Giấy ĐKKD/Quyết định thành lập và giấy ủy quyền người ký; Mô tả phương án kỹ thuật & cam kết hỗ trợ tập huấn trong vòng 48 giờ; Dự thảo hợp đồng mẫu và biên bản nghiệm thu.\n' +
  '2. Dự toán kinh phí dự kiến: 28.000.000 đồng.\n' +
  '3. Thời hạn nộp hồ sơ chào giá: Trước 16h00 ngày 18/12/2026 tại Văn phòng Trường THPT Lê Lợi (hoặc gửi bản scan PDF qua email trước khi nộp bản giấy niêm phong).';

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

export const AiRfqChecklistPanel: React.FC<AiRfqChecklistPanelProps> = ({
  services,
  onCreateProjectWork,
  showToast,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [pastedText, setPastedText] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [exportingDocx, setExportingDocx] = useState(false);
  const [result, setResult] = useState<AiRfqChecklistResult | null>(null);
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({});
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | RfqChecklistCategory>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'CRITICAL'>('ALL');
  const [copiedConfirm, setCopiedConfirm] = useState(false);
  const [copiedChecklist, setCopiedChecklist] = useState(false);

  const handleAnalyze = async () => {
    if (selectedFiles.length === 0 && !pastedText.trim()) {
      showToast(
        'Vui lòng tải file công văn/thư mời chào giá hoặc dán nội dung yêu cầu.',
        'warning'
      );
      return;
    }
    setLoading(true);
    try {
      const res = await requestAiRfqChecklist({
        files: selectedFiles,
        pastedText,
        extraNote,
        availableServices: services,
      });
      setResult(res);
      setDoneMap({});
      setCategoryFilter('ALL');
      setStatusFilter('ALL');
      showToast(
        `Đã tách xong ${res.checklistItems.length} đầu việc cần chuẩn bị từ công văn.`,
        'success'
      );
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Không thể đọc công văn / tách checklist hồ sơ.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  };

  const completedCount = useMemo(() => {
    if (!result) return 0;
    return result.checklistItems.filter((item) => doneMap[item.id]).length;
  }, [result, doneMap]);

  const visibleItems = useMemo(() => {
    if (!result) return [];
    return result.checklistItems.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (statusFilter === 'PENDING' && doneMap[item.id]) return false;
      if (statusFilter === 'CRITICAL' && item.priority !== 'CRITICAL') return false;
      return true;
    });
  }, [result, categoryFilter, statusFilter, doneMap]);

  const toggleDone = (id: string) => {
    setDoneMap((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyChecklistText = async () => {
    if (!result) return;
    const lines = [
      `CHECKLIST: ${result.documentTitle}`,
      result.issuingOrganization ? `Đơn vị mời: ${result.issuingOrganization}` : '',
      result.submissionDeadline ? `Hạn nộp: ${result.submissionDeadline}` : '',
      '',
      ...result.checklistItems.map(
        (it, i) =>
          `${doneMap[it.id] ? '[x]' : '[ ]'} ${i + 1}. [${it.category}] ${it.title}${
            it.dueHint ? ` (${it.dueHint})` : ''
          }\n    - ${it.detail}`
      ),
    ]
      .filter((x) => x !== undefined)
      .join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      setCopiedChecklist(true);
      window.setTimeout(() => setCopiedChecklist(false), 1800);
      showToast('Đã sao chép toàn bộ Checklist chuẩn bị hồ sơ.', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  const handleCopyConfirm = async () => {
    if (!result?.draftConfirmMessage) return;
    try {
      await navigator.clipboard.writeText(result.draftConfirmMessage);
      setCopiedConfirm(true);
      window.setTimeout(() => setCopiedConfirm(false), 1800);
      showToast('Đã sao chép tin nhắn xác nhận tiếp nhận công văn.', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  const handleDownloadDocx = async () => {
    if (!result || exportingDocx) return;
    setExportingDocx(true);
    try {
      const { blob, fileName } = await generateRfqChecklistDocx({
        result: {
          ...result,
          checklistItems: result.checklistItems.map((it) => ({
            ...it,
            done: Boolean(doneMap[it.id]),
          })),
        },
      });
      triggerBlobDownload(blob, fileName);
      showToast(`Đã tải Checklist Word: ${fileName}`, 'success');
    } catch {
      showToast('Không thể xuất file Word Checklist.', 'error');
    } finally {
      setExportingDocx(false);
    }
  };

  const handleCreateProjectWork = () => {
    if (!result) return;
    const svcs =
      result.matchedServices.length > 0
        ? result.matchedServices
        : [services[0] || 'VNPT-CA'];
    onCreateProjectWork({
      plan: {
        planName: result.documentTitle,
        badge: result.documentNumber || 'Chào giá / Công văn',
        summary: result.executiveSummary,
        services: svcs,
        packageName: `${result.documentNumber ? `${result.documentNumber} - ` : ''}${result.documentTitle}`.slice(
          0,
          120
        ),
        cycleMonths: 12,
        serviceQty: 1,
        feePreTax: Math.max(0, Number(result.estimatedFeePreTax) || 0),
        equipmentFee: 0,
        equipmentQty: 0,
        priceSourceNote: 'Từ Công văn / Thư mời chào giá AI',
      },
      customerNameInput: result.issuingOrganization || result.documentTitle,
      taxIdInput: '',
      openWordExportAfterSave: false,
    });
  };

  return (
    <div className="p-4 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 flex-1">
      {/* LEFT: File & Text Upload */}
      <div className="lg:col-span-5 flex flex-col gap-3">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_RFQ_FILES}
          onChange={(e) => {
            const picked = Array.from(e.target.files || []);
            e.target.value = '';
            if (picked.length > 0) setSelectedFiles(picked);
          }}
          className="hidden"
        />

        <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <ClipboardList className="w-4 h-4 text-[#005aab]" />
              <span>Công văn / Thư mời chào giá</span>
            </span>
            <button
              type="button"
              onClick={() => setPastedText(SAMPLE_RFQ_TEXT)}
              className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer"
            >
              Dùng mẫu thử
            </button>
          </div>

          <div
            onClick={() => fileInputRef.current?.click()}
            className="border-2 border-dashed border-blue-300 hover:border-[#005aab] bg-white hover:bg-blue-50/40 rounded-lg p-4 text-center cursor-pointer transition space-y-1.5"
          >
            <FileUp className="w-6 h-6 text-[#005aab] mx-auto" />
            <div className="text-xs font-bold text-slate-800">
              Chọn file Công văn / Hồ sơ yêu cầu
            </div>
            <p className="text-[11px] text-slate-500">
              Nhận PDF, Ảnh chụp (nhiều trang), Word (.docx, .doc), TXT, HTML, RTF, Excel
            </p>
          </div>

          {selectedFiles.length > 0 && (
            <div className="rounded-md bg-white border border-blue-200 px-3 py-2 flex items-center justify-between gap-2 text-xs">
              <span className="truncate font-medium text-slate-800">
                {selectedFiles.length === 1
                  ? selectedFiles[0].name
                  : `${selectedFiles[0].name} (+${selectedFiles.length - 1} tệp)`}
              </span>
              <button
                type="button"
                onClick={() => setSelectedFiles([])}
                className="text-rose-600 hover:text-rose-700 inline-flex items-center gap-1 text-[11px] font-semibold shrink-0 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Gỡ</span>
              </button>
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Hoặc dán nội dung Công văn / Email mời chào giá
            </label>
            <textarea
              rows={6}
              value={pastedText}
              onChange={(e) => setPastedText(e.target.value)}
              placeholder="Dán nội dung công văn, danh mục kỹ thuật, điều kiện nộp hồ sơ..."
              className="w-full p-2.5 rounded-md border border-slate-300 bg-white text-xs leading-relaxed focus:outline-none focus:border-[#005aab]"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Ghi chú ưu tiên kiểm tra (tùy chọn)
            </label>
            <input
              type="text"
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="VD: Kiểm tra kỹ yêu cầu chứng chỉ, niêm phong hay bảo lãnh..."
              className="w-full h-9 px-2.5 rounded-md border border-slate-300 bg-white text-xs"
            />
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void handleAnalyze()}
            className="w-full h-10 rounded-lg btn-primary-vnpt text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI đang đọc công văn &amp; tách Checklist...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>AI Tách Checklist Hồ sơ cần nộp</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* RIGHT: Extracted Checklist Workspace */}
      <div className="lg:col-span-7 flex flex-col gap-3">
        {!result ? (
          <div className="flex-1 rounded-lg border border-dashed border-slate-300 bg-slate-50/60 p-8 flex flex-col items-center justify-center text-center space-y-2.5">
            <div className="w-11 h-11 rounded-lg bg-white border border-slate-200 text-[#005aab] flex items-center justify-center">
              <ClipboardList className="w-5 h-5" />
            </div>
            <div className="text-sm font-bold text-slate-800">
              Chưa có công văn / hồ sơ mời chào giá nào được phân tích
            </div>
            <p className="text-xs text-slate-500 max-w-md leading-relaxed">
              Tải lên công văn hoặc bấm &ldquo;Dùng mẫu thử&rdquo; ở cột bên trái. AI sẽ trích xuất hạn nộp, đơn vị mời, danh sách giấy tờ pháp lý/kỹ thuật/báo giá cần chuẩn bị và cảnh báo lỗi dễ bị loại hồ sơ.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Metadata & Progress Banner */}
            <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {result.documentTitle}
                  </h3>
                  <div className="text-xs text-slate-600 mt-0.5 flex flex-wrap gap-x-3 gap-y-1">
                    {result.issuingOrganization && (
                      <span>
                        Đơn vị mời: <strong className="text-slate-800">{result.issuingOrganization}</strong>
                      </span>
                    )}
                    {result.documentNumber && (
                      <span>
                        Số CV: <strong className="text-slate-800">{result.documentNumber}</strong>
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-xs font-bold text-[#005aab] tabular-nums">
                  Hoàn thành: {completedCount}/{result.checklistItems.length} mục
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                <div className="px-2.5 py-1.5 rounded bg-white border border-slate-200 flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span className="text-slate-600">Hạn nộp:</span>
                  <strong className="text-slate-900 truncate">
                    {result.submissionDeadline || 'Chưa ghi rõ'}
                  </strong>
                </div>
                <div className="px-2.5 py-1.5 rounded bg-white border border-slate-200 flex items-center justify-between gap-2 tabular-nums">
                  <span className="text-slate-600">Dự toán / Giá gói:</span>
                  <strong className="text-[#005aab] truncate">
                    {result.estimatedBudgetText ||
                      (result.estimatedFeePreTax > 0
                        ? formatVND(result.estimatedFeePreTax)
                        : 'Chưa nêu')}
                  </strong>
                </div>
              </div>

              {result.matchedServices.length > 0 && (
                <div className="text-xs text-slate-700">
                  <strong>Dịch vụ VNPT liên quan:</strong> {result.matchedServices.join(', ')}
                </div>
              )}
              {result.executiveSummary && (
                <p className="text-xs text-slate-700 leading-relaxed">
                  {result.executiveSummary}
                </p>
              )}
            </div>

            {/* Risk Warnings */}
            {result.riskWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-1 text-xs">
                <div className="font-bold text-amber-900 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Lưu ý đặc biệt tránh thiếu sót hồ sơ</span>
                </div>
                <ul className="space-y-0.5 text-amber-900 pl-5 list-disc">
                  {result.riskWarnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    'ALL',
                    'Hồ sơ pháp lý',
                    'Kỹ thuật & Dịch vụ',
                    'Tài chính & Báo giá',
                    'Nghiệm thu & Bàn giao',
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`h-7 px-2.5 rounded-md border font-medium cursor-pointer ${
                      categoryFilter === cat
                        ? 'bg-blue-50 border-[#005aab] text-[#005aab] font-semibold'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {cat === 'ALL' ? 'Tất cả nhóm' : cat}
                  </button>
                ))}
              </div>

              <select
                value={statusFilter}
                onChange={(e) =>
                  setStatusFilter(e.target.value as 'ALL' | 'PENDING' | 'CRITICAL')
                }
                className="h-7 px-2 rounded-md border border-slate-300 bg-white text-xs"
              >
                <option value="ALL">Hiện tất cả</option>
                <option value="PENDING">Chưa hoàn thành</option>
                <option value="CRITICAL">Chỉ mục Bắt buộc</option>
              </select>
            </div>

            {/* Checklist Items */}
            <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
              {visibleItems.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500">
                  Không có hạng mục nào khớp bộ lọc hiện tại.
                </div>
              ) : (
                visibleItems.map((item) => {
                  const checked = Boolean(doneMap[item.id]);
                  return (
                    <div
                      key={item.id}
                      onClick={() => toggleDone(item.id)}
                      className={`p-3 flex items-start gap-2.5 cursor-pointer transition ${
                        checked ? 'bg-emerald-50/35 opacity-75' : 'hover:bg-slate-50'
                      }`}
                    >
                      <button
                        type="button"
                        aria-label="Đánh dấu hoàn thành"
                        className="mt-0.5 text-[#005aab] shrink-0 cursor-pointer"
                      >
                        {checked ? (
                          <CheckSquare className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>

                      <div className="flex-1 min-w-0 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span
                            className={`font-bold ${
                              checked
                                ? 'line-through text-slate-500'
                                : 'text-slate-900'
                            }`}
                          >
                            {item.title}
                          </span>
                          <span
                            className={`text-[10.5px] font-bold px-1.5 py-0.5 rounded border ${
                              item.priority === 'CRITICAL'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : item.priority === 'HIGH'
                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200'
                            }`}
                          >
                            {item.priority === 'CRITICAL'
                              ? 'Bắt buộc'
                              : item.priority === 'HIGH'
                              ? 'Quan trọng'
                              : 'Bổ sung'}
                          </span>
                        </div>

                        {item.detail && (
                          <p className="text-slate-600 leading-relaxed">{item.detail}</p>
                        )}

                        <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>Nhóm: {item.category}</span>
                          {item.dueHint && <span>Mốc: {item.dueHint}</span>}
                          {item.preparationTip && (
                            <span className="text-[#005aab]">
                              Gợi ý: {item.preparationTip}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Draft Response Message */}
            {result.draftConfirmMessage && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    Tin nhắn / Email xác nhận tiếp nhận gửi đơn vị mời
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyConfirm()}
                    className="h-7 px-2.5 rounded-md bg-white hover:bg-blue-50 border border-slate-300 text-[#005aab] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedConfirm ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Đã chép</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Sao chép</span>
                      </>
                    )}
                  </button>
                </div>
                <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded p-2.5 whitespace-pre-line">
                  {result.draftConfirmMessage}
                </p>
              </div>
            )}

            {/* Footer Actions */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyChecklistText()}
                  className="h-9 px-3 rounded-md bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedChecklist ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#005aab]" />
                  )}
                  <span>{copiedChecklist ? 'Đã chép' : 'Chép Checklist'}</span>
                </button>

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
                  <span>Tải Checklist (.docx)</span>
                </button>
              </div>

              <button
                type="button"
                onClick={handleCreateProjectWork}
                className="h-9 px-3.5 rounded-md btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Tạo Công việc theo dõi</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
