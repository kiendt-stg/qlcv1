import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardCopy,
  Download,
  PlugZap,
  Puzzle,
  RefreshCw,
  Save,
  Send,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import { parseRecordServices } from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import { triggerBlobDownload } from '../utils/pdfTools';
import {
  buildExtensionPayloadFromRecord,
  buildOneBssExtensionZipBlob,
  ONEBSS_EXTENSION_VERSION,
  OneBssCapturedCodes,
  pingOneBssExtension,
  pushContractToOneBssExtension,
  serializeExtensionClipboardPacket,
} from '../utils/onebssExtensionBuilder';

interface OneBssExtensionModalProps {
  open: boolean;
  records: ContractRecord[];
  initialRecord?: ContractRecord | null;
  extensionConnected: boolean;
  extensionVersion: string;
  capturedCodes: OneBssCapturedCodes | null;
  resolveCustomerPhone?: (rec: ContractRecord) => string;
  resolveOneBssCustomerCode?: (rec: ContractRecord) => string;
  onSaveOneBssCodes?: (
    recordId: string,
    codes: {
      onebssTransactionCode?: string;
      onebssCustomerCode?: string;
      paymentCode?: string;
      subscriberCode?: string;
    }
  ) => Promise<void> | void;
  onClearCapturedCodes?: () => void;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

export const OneBssExtensionModal: React.FC<OneBssExtensionModalProps> = ({
  open,
  records,
  initialRecord = null,
  extensionConnected,
  extensionVersion,
  capturedCodes,
  resolveCustomerPhone,
  resolveOneBssCustomerCode,
  onSaveOneBssCodes,
  onClearCapturedCodes,
  onClose,
  showToast,
}) => {
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');
  const [customOneBssUrl, setCustomOneBssUrl] = useState('https://onebss.vnpt.vn');
  const [downloading, setDownloading] = useState(false);
  const [pushedRecordId, setPushedRecordId] = useState<string>('');
  const [savingCaptured, setSavingCaptured] = useState(false);

  const recentRecords = useMemo(() => {
    return [...records]
      .sort((a, b) => (b.contractDate || '').localeCompare(a.contractDate || ''))
      .slice(0, 60);
  }, [records]);

  useEffect(() => {
    if (!open) return;
    pingOneBssExtension();
    if (initialRecord) {
      setSelectedRecordId(initialRecord.id);
    } else if (!selectedRecordId && recentRecords.length > 0) {
      setSelectedRecordId(recentRecords[0].id);
    }
    setPushedRecordId('');
  }, [open, initialRecord, recentRecords]);

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedRecordId) || initialRecord || null,
    [records, selectedRecordId, initialRecord]
  );

  const activePayload = useMemo(() => {
    if (!selectedRecord) return null;
    return buildExtensionPayloadFromRecord(selectedRecord, {
      resolvedPhone: resolveCustomerPhone?.(selectedRecord) || '',
      resolvedOneBssCustomerCode: resolveOneBssCustomerCode?.(selectedRecord) || '',
    });
  }, [selectedRecord, resolveCustomerPhone, resolveOneBssCustomerCode]);

  if (!open) return null;

  const handleDownloadExtensionZip = () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { blob, fileName } = buildOneBssExtensionZipBlob({
        extraOneBssOrigin: customOneBssUrl,
      });
      triggerBlobDownload(blob, fileName);
      showToast(
        `Đã tải gói Extension Chrome/Edge: ${fileName}. Giải nén và nạp vào chrome://extensions!`,
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'Không thể tạo gói Extension.',
        'error'
      );
    } finally {
      setDownloading(false);
    }
  };

  const handlePushToExtension = async () => {
    if (!activePayload) {
      showToast('Vui lòng chọn 1 hợp đồng để đẩy sang Extension OneBSS.', 'warning');
      return;
    }
    // 1. Live bridge push (instant if Extension is installed)
    pushContractToOneBssExtension(activePayload);

    // 2. Also copy clipboard packet as zero-friction fallback
    const packet = serializeExtensionClipboardPacket(activePayload);
    await copyTextValue(packet);

    setPushedRecordId(activePayload.recordId);
    showToast(
      extensionConnected
        ? `Đã đẩy thẳng HĐ "${activePayload.customerName}" sang Extension! Chuyển sang tab OneBSS và bấm biểu tượng [1B] → Tự điền.`
        : `Đã đẩy & copy gói dữ liệu HĐ "${activePayload.customerName}"! Cài Extension xong chỉ cần mở tab OneBSS và bấm Tự điền.`,
      'success'
    );
  };

  const handleApplyCapturedCodes = async () => {
    if (!selectedRecord || !capturedCodes || !onSaveOneBssCodes || savingCaptured) return;
    setSavingCaptured(true);
    try {
      await onSaveOneBssCodes(selectedRecord.id, {
        onebssTransactionCode: capturedCodes.onebssTransactionCode || undefined,
        onebssCustomerCode: capturedCodes.onebssCustomerCode || undefined,
        paymentCode: capturedCodes.paymentCode || undefined,
        subscriberCode: capturedCodes.subscriberCode || undefined,
      });
      onClearCapturedCodes?.();
      showToast(
        `Đã lưu bộ mã OneBSS nhận từ trình duyệt vào HĐ "${selectedRecord.customerName}".`,
        'success'
      );
    } finally {
      setSavingCaptured(false);
    }
  };

  const hasCapturedAny = Boolean(
    capturedCodes &&
      (capturedCodes.onebssTransactionCode ||
        capturedCodes.onebssCustomerCode ||
        capturedCodes.paymentCode ||
        capturedCodes.subscriberCode)
  );

  return (
    <div
      className="fixed inset-0 z-[122] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-[#005aab] via-[#0369a1] to-sky-700 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <Puzzle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold truncate">
                Extension Chrome / Edge Tự Điền Form OneBSS (1 Chạm)
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                Đẩy thẳng thông tin KH từ App sang form OneBSS &amp; lấy ngược MA_GD / MA_KH / MA_TT / MA_TB về App
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                pingOneBssExtension();
                showToast('Đang kiểm tra kết nối Extension trên trình duyệt...', 'info');
              }}
              className={`h-7 px-2.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer border ${
                extensionConnected
                  ? 'bg-emerald-500/25 border-emerald-300 text-emerald-50'
                  : 'bg-white/15 border-white/30 text-blue-50 hover:bg-white/25'
              }`}
              title="Bấm để kiểm tra lại kết nối Extension"
            >
              <PlugZap className="w-3.5 h-3.5" />
              <span>
                {extensionConnected
                  ? `Đã kết nối v${extensionVersion || ONEBSS_EXTENSION_VERSION}`
                  : 'Chưa phát hiện Extension'}
              </span>
              <RefreshCw className="w-3 h-3 opacity-80" />
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="w-8 h-8 rounded-lg hover:bg-white/15 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
          {/* Live 2-way Captured Codes Banner */}
          {hasCapturedAny && capturedCodes && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                  <Sparkles className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Vừa nhận bộ mã trực tiếp từ tab OneBSS!</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {selectedRecord && onSaveOneBssCodes && (
                    <button
                      type="button"
                      disabled={savingCaptured}
                      onClick={() => void handleApplyCapturedCodes()}
                      className="h-7 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-3 h-3" />
                      <span>
                        {savingCaptured
                          ? 'Đang lưu...'
                          : `Lưu vào HĐ "${selectedRecord.customerName.slice(0, 24)}"`}
                      </span>
                    </button>
                  )}
                  {onClearCapturedCodes && (
                    <button
                      type="button"
                      onClick={onClearCapturedCodes}
                      className="h-7 px-2 rounded-lg bg-white border border-emerald-300 text-emerald-800 text-[11px] font-semibold cursor-pointer"
                    >
                      Ẩn
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap gap-2 text-xs font-mono">
                {capturedCodes.onebssTransactionCode && (
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-900">
                    MA_GD: <strong>{capturedCodes.onebssTransactionCode}</strong>
                  </span>
                )}
                {capturedCodes.onebssCustomerCode && (
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-900">
                    MA_KH: <strong>{capturedCodes.onebssCustomerCode}</strong>
                  </span>
                )}
                {capturedCodes.paymentCode && (
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-900">
                    MA_TT: <strong>{capturedCodes.paymentCode}</strong>
                  </span>
                )}
                {capturedCodes.subscriberCode && (
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-900">
                    MA_TB: <strong>{capturedCodes.subscriberCode}</strong>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Section 1: Push Contract to Extension */}
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#005aab]">
                <Zap className="w-4 h-4 shrink-0" />
                <span>Bước 1 · Chọn hợp đồng &amp; Đẩy sang Extension OneBSS</span>
              </div>
              {pushedRecordId && pushedRecordId === selectedRecord?.id && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  Đã nạp sẵn vào Extension
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <select
                value={selectedRecordId}
                onChange={(e) => {
                  setSelectedRecordId(e.target.value);
                  setPushedRecordId('');
                }}
                className="sm:col-span-8 h-9 px-2.5 rounded-lg border border-blue-200 bg-white text-xs font-semibold text-slate-800"
              >
                <option value="">-- Chọn hợp đồng cần đẩy sang OneBSS --</option>
                {recentRecords.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.customerName} {r.taxId ? `(${r.taxId})` : ''} · {parseRecordServices(r).join(', ')}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={!activePayload}
                onClick={() => void handlePushToExtension()}
                className="sm:col-span-4 h-9 px-3 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 transition"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Đẩy sang Extension</span>
              </button>
            </div>

            {activePayload && (
              <div className="p-2.5 rounded-lg bg-white border border-blue-100 grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 text-[11px]">
                <div className="truncate">
                  <span className="text-slate-400">MST:</span>{' '}
                  <strong className="font-mono text-slate-800">{activePayload.taxId || '—'}</strong>
                </div>
                <div className="truncate col-span-2">
                  <span className="text-slate-400">Tên KH:</span>{' '}
                  <strong className="text-slate-900">{activePayload.customerName || '—'}</strong>
                </div>
                <div className="truncate col-span-2 sm:col-span-3">
                  <span className="text-slate-400">Địa chỉ:</span>{' '}
                  <span className="text-slate-700">{activePayload.customerAddress || '—'}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-400">ĐDPL:</span>{' '}
                  <span className="text-slate-800">{activePayload.representativeName || '—'}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-400">CCCD:</span>{' '}
                  <span className="font-mono text-slate-800">{activePayload.representativeIdCard || '—'}</span>
                </div>
                <div className="truncate">
                  <span className="text-slate-400">SĐT:</span>{' '}
                  <span className="font-mono text-slate-800">{activePayload.customerPhone || '—'}</span>
                </div>
              </div>
            )}
          </div>

          {/* Section 2: Download & Install Chrome/Edge Extension */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Cài đặt Extension trên Chrome / Microsoft Edge (chỉ cần làm 1 lần duy nhất)
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tiện ích chạy hoàn toàn cục bộ trên máy bạn, tương thích chuẩn Manifest V3, hỗ trợ tự điền &amp; chế độ &quot;Học vị trí ô&quot; theo form OneBSS từng tỉnh.
                </p>
              </div>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadExtensionZip}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60 transition shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Tải gói Extension (.ZIP)</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px]">
              <label className="font-semibold text-slate-600 shrink-0">
                Tên miền OneBSS đơn vị bạn (tùy chọn):
              </label>
              <input
                type="url"
                value={customOneBssUrl}
                onChange={(e) => setCustomOneBssUrl(e.target.value)}
                placeholder="https://onebss.vnpt.vn"
                className="flex-1 min-w-[200px] h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="font-extrabold text-[#005aab]">1. Giải nén file .ZIP</div>
                <p className="text-slate-600 mt-0.5">
                  Chuột phải vào file vừa tải → <strong>Extract All</strong> ra 1 thư mục cố định (VD: <code className="font-mono text-[10.5px]">D:\VNPT_OneBSS_Ext</code>).
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="font-extrabold text-[#005aab] flex items-center justify-between gap-1">
                  <span>2. Mở trang quản lý Extension</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (await copyTextValue('chrome://extensions')) {
                        showToast('Đã copy "chrome://extensions" — dán lên thanh địa chỉ trình duyệt!', 'success');
                      }
                    }}
                    className="text-[10px] font-bold text-[#005aab] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                  >
                    <ClipboardCopy className="w-3 h-3" />
                    <span>Copy link</span>
                  </button>
                </div>
                <p className="text-slate-600 mt-0.5">
                  Gõ <code className="font-mono font-bold">chrome://extensions</code> (Chrome) hoặc{' '}
                  <code className="font-mono font-bold">edge://extensions</code> (Edge).
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="font-extrabold text-[#005aab]">3. Bật chế độ nhà phát triển</div>
                <p className="text-slate-600 mt-0.5">
                  Gạt công tắc <strong>Chế độ dành cho nhà phát triển</strong> (Developer mode) ở góc phải trên → bấm <strong>Tải tiện ích đã giải nén</strong> (Load unpacked).
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-white border border-slate-200">
                <div className="font-extrabold text-[#005aab]">4. Ghim [1B] &amp; Bấm Tự Điền</div>
                <p className="text-slate-600 mt-0.5">
                  Chọn thư mục chứa <code className="font-mono">manifest.json</code> → ghim biểu tượng <strong>[1B]</strong> → sang tab OneBSS bấm <strong>Tự điền Form ngay</strong>!
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
