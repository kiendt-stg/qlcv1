import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Briefcase,
  Camera,
  CheckCircle2,
  ClipboardCopy,
  ClipboardPaste,
  Download,
  FileText,
  Paperclip,
  PlugZap,
  Puzzle,
  Radio,
  RefreshCw,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { ContractRecord, ToastType, UserProfile } from '../types';
import { safeStorage } from '../services/storage';
import {
  formatVND,
  getTodayISODate,
  getDefaultTaxRatePct,
  parseRecordServices,
  parseVNDateInputToISO,
} from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import { triggerBlobDownload } from '../utils/pdfTools';
import {
  buildExtensionPayloadFromRecord,
  buildOneBssExtensionZipBlob,
  DEFAULT_ONEBSS_CONFIG,
  findBestMatchingRecordForOneBss,
  inferCaHostUnitFromProfile,
  ONEBSS_EXTENSION_VERSION,
  OneBssCapturedCodes,
  OneBssCapturedProof,
  OneBssDefaultsConfig,
  OneBssExtensionContractPayload,
  OneBssPaymentSyncPayload,
  OneBssRecordedDraft,
  pingOneBssExtension,
  pushContractToOneBssExtension,
  requestCapturedProofFromOneBssExtension,
  requestPaymentSyncFromOneBssExtension,
  requestRecordedDraftFromOneBssExtension,
  serializeExtensionClipboardPacket,
} from '../utils/onebssExtensionBuilder';

const ONEBSS_DEFAULTS_STORAGE_KEY = 'vnpt_onebss_ext_defaults_v2';

interface OneBssExtensionModalProps {
  open: boolean;
  records: ContractRecord[];
  initialRecord?: ContractRecord | null;
  userProfile?: Partial<UserProfile>;
  extensionConnected: boolean;
  extensionVersion: string;
  capturedCodes: OneBssCapturedCodes | null;
  recordedDraft?: OneBssRecordedDraft | null;
  paymentSync?: OneBssPaymentSyncPayload | null;
  capturedProof?: OneBssCapturedProof | null;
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
  onPullRecordedDraft?: () => void;
  onImportDraftFromClipboard?: () => Promise<void> | void;
  onCreateJobFromRecordedDraft?: (draft: OneBssRecordedDraft) => void;
  onCreateAndExportWordFromRecordedDraft?: (draft: OneBssRecordedDraft) => Promise<void> | void;
  onClearRecordedDraft?: () => void;
  onApplyPaymentSync?: (params: {
    recordId: string;
    paymentDate: string;
    invoiceNo?: string;
    feePreTax?: number;
    taxRatePct?: number;
    markDocComplete?: boolean;
    proof?: OneBssCapturedProof | null;
  }) => Promise<void> | void;
  onClearPaymentSync?: () => void;
  onAttachCapturedProof?: (recordId: string, proof: OneBssCapturedProof) => Promise<void> | void;
  onClearCapturedProof?: () => void;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

type InspectorTab = 'f2' | 'f3';

export const OneBssExtensionModal: React.FC<OneBssExtensionModalProps> = ({
  open,
  records,
  initialRecord = null,
  userProfile,
  extensionConnected,
  extensionVersion,
  capturedCodes,
  recordedDraft = null,
  paymentSync = null,
  capturedProof = null,
  resolveCustomerPhone,
  resolveOneBssCustomerCode,
  onSaveOneBssCodes,
  onClearCapturedCodes,
  onPullRecordedDraft,
  onImportDraftFromClipboard,
  onCreateJobFromRecordedDraft,
  onCreateAndExportWordFromRecordedDraft,
  onClearRecordedDraft,
  onApplyPaymentSync,
  onClearPaymentSync,
  onAttachCapturedProof,
  onClearCapturedProof,
  onClose,
  showToast,
}) => {
  const [selectedRecordId, setSelectedRecordId] = useState<string>('');
  const [customOneBssUrl, setCustomOneBssUrl] = useState('https://onebss.vnpt.vn');
  const [downloading, setDownloading] = useState(false);
  const [pushedRecordId, setPushedRecordId] = useState<string>('');
  const [savingCaptured, setSavingCaptured] = useState(false);
  const [creatingWordFromDraft, setCreatingWordFromDraft] = useState(false);
  const [applyingPayment, setApplyingPayment] = useState(false);
  const [attachingProof, setAttachingProof] = useState(false);
  const [paymentTargetId, setPaymentTargetId] = useState('');
  const [paymentDateInput, setPaymentDateInput] = useState(getTodayISODate());
  const [paymentInvoiceInput, setPaymentInvoiceInput] = useState('');
  const [paymentVatRate, setPaymentVatRate] = useState<number>(() => getDefaultTaxRatePct());
  const [paymentUpdateFee, setPaymentUpdateFee] = useState(true);
  const [paymentMarkDocOk, setPaymentMarkDocOk] = useState(true);
  const [paymentAttachProof, setPaymentAttachProof] = useState(true);
  const [proofTargetId, setProofTargetId] = useState('');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('f2');
  const [overrides, setOverrides] = useState<Partial<OneBssExtensionContractPayload>>({});

  const [savedDefaults, setSavedDefaults] = useState<OneBssDefaultsConfig>(() => {
    const inferredHost = inferCaHostUnitFromProfile(userProfile);
    try {
      const raw = safeStorage.getItem(ONEBSS_DEFAULTS_STORAGE_KEY);
      if (raw) {
        return {
          ...DEFAULT_ONEBSS_CONFIG,
          caHostUnit: inferredHost,
          ...(JSON.parse(raw) as Partial<OneBssDefaultsConfig>),
        };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_ONEBSS_CONFIG, caHostUnit: inferredHost };
  });

  const recentRecords = useMemo(() => {
    return [...records]
      .sort((a, b) => (b.contractDate || '').localeCompare(a.contractDate || ''))
      .slice(0, 60);
  }, [records]);

  useEffect(() => {
    if (!open) return;
    pingOneBssExtension();
    requestRecordedDraftFromOneBssExtension();
    requestPaymentSyncFromOneBssExtension();
    requestCapturedProofFromOneBssExtension();
    if (initialRecord) {
      setSelectedRecordId(initialRecord.id);
    } else if (!selectedRecordId && recentRecords.length > 0) {
      setSelectedRecordId(recentRecords[0].id);
    }
    setPushedRecordId('');
    setOverrides({});
  }, [open, initialRecord, recentRecords]);

  useEffect(() => {
    if (!paymentSync) return;
    const matched = findBestMatchingRecordForOneBss(records, paymentSync);
    setPaymentTargetId(matched?.id || selectedRecordId || recentRecords[0]?.id || '');
    const parsedDate =
      (paymentSync.paymentDate &&
        (/^\d{4}-\d{2}-\d{2}$/.test(paymentSync.paymentDate)
          ? paymentSync.paymentDate
          : parseVNDateInputToISO(paymentSync.paymentDate))) ||
      getTodayISODate();
    setPaymentDateInput(parsedDate);
    setPaymentInvoiceInput(paymentSync.invoiceNo || '');
    setPaymentUpdateFee(Boolean(paymentSync.totalAmountNum && paymentSync.totalAmountNum > 0));
    setPaymentAttachProof(Boolean(paymentSync.proof?.dataUrl));
  }, [paymentSync, records, selectedRecordId, recentRecords]);

  useEffect(() => {
    if (!capturedProof) return;
    const matched = findBestMatchingRecordForOneBss(records, capturedProof);
    setProofTargetId(matched?.id || selectedRecordId || recentRecords[0]?.id || '');
  }, [capturedProof, records, selectedRecordId, recentRecords]);

  const selectedRecord = useMemo(
    () => records.find((r) => r.id === selectedRecordId) || initialRecord || null,
    [records, selectedRecordId, initialRecord]
  );

  const activePayload = useMemo(() => {
    if (!selectedRecord) return null;
    return buildExtensionPayloadFromRecord(selectedRecord, {
      resolvedPhone: resolveCustomerPhone?.(selectedRecord) || '',
      resolvedOneBssCustomerCode: resolveOneBssCustomerCode?.(selectedRecord) || '',
      userProfile,
      defaults: savedDefaults,
      overrides,
    });
  }, [
    selectedRecord,
    resolveCustomerPhone,
    resolveOneBssCustomerCode,
    userProfile,
    savedDefaults,
    overrides,
  ]);

  if (!open) return null;

  const isOutdatedVersion =
    extensionConnected &&
    Boolean(extensionVersion) &&
    extensionVersion !== ONEBSS_EXTENSION_VERSION;

  const updateOverride = <K extends keyof OneBssExtensionContractPayload>(
    key: K,
    value: OneBssExtensionContractPayload[K]
  ) => {
    setOverrides((prev) => ({ ...prev, [key]: value }));
    setPushedRecordId('');
  };

  const handleSaveUnitDefaults = () => {
    if (!activePayload) return;
    const nextDefaults: OneBssDefaultsConfig = {
      caHostUnit: activePayload.caHostUnit || DEFAULT_ONEBSS_CONFIG.caHostUnit,
      requestType: activePayload.requestType || DEFAULT_ONEBSS_CONFIG.requestType,
      marketingChannel: activePayload.marketingChannel || DEFAULT_ONEBSS_CONFIG.marketingChannel,
      caKeyGenMode: activePayload.caKeyGenMode || DEFAULT_ONEBSS_CONFIG.caKeyGenMode,
      paymentMethod: activePayload.paymentMethod || DEFAULT_ONEBSS_CONFIG.paymentMethod,
      paymentCollectionType:
        activePayload.paymentCollectionType || DEFAULT_ONEBSS_CONFIG.paymentCollectionType,
      nationality: activePayload.nationality || DEFAULT_ONEBSS_CONFIG.nationality,
      ethnicity: activePayload.ethnicity || DEFAULT_ONEBSS_CONFIG.ethnicity,
    };
    setSavedDefaults(nextDefaults);
    safeStorage.setItem(ONEBSS_DEFAULTS_STORAGE_KEY, JSON.stringify(nextDefaults));
    showToast('Đã lưu bộ giá trị mặc định OneBSS cho đơn vị của bạn.', 'success');
  };

  const handleDownloadExtensionZip = () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const { blob, fileName } = buildOneBssExtensionZipBlob({
        extraOneBssOrigin: customOneBssUrl,
      });
      triggerBlobDownload(blob, fileName);
      showToast(
        `Đã tải gói Extension Pro v${ONEBSS_EXTENSION_VERSION}: ${fileName}. Giải nén và nạp/Reload trong chrome://extensions!`,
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
    pushContractToOneBssExtension(activePayload);

    const packet = serializeExtensionClipboardPacket(activePayload);
    await copyTextValue(packet);

    setPushedRecordId(activePayload.recordId);
    showToast(
      extensionConnected
        ? `Đã đẩy đủ biến F2 & F3 cho "${activePayload.customerName}"! Sang OneBSS bấm Điền F2 / F3 (hoặc Alt+Shift+1 / Alt+Shift+2).`
        : `Đã đẩy & copy gói F2/F3 cho "${activePayload.customerName}"! Cài Extension Pro v${ONEBSS_EXTENSION_VERSION} xong bấm Điền ngay.`,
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
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[94vh] flex flex-col overflow-hidden"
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
                Extension OneBSS Pro v{ONEBSS_EXTENSION_VERSION} (F2+F3 · Thanh toán · Bằng chứng nén nhẹ · Tra MST)
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                Tự ghi nhớ F2/F3 → Tạo việc &amp; Xuất Word · Đồng bộ Thanh toán (E4) · Ảnh nén &le;56KB (E12) · Tra MST (E19)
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
                  ? isOutdatedVersion
                    ? 'bg-amber-500/30 border-amber-300 text-amber-50'
                    : 'bg-emerald-500/25 border-emerald-300 text-emerald-50'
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
          {/* Upgrade Notice if older version is still installed */}
          {isOutdatedVersion && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Trình duyệt đang cài bản cũ <strong>v{extensionVersion}</strong>. Hãy tải gói{' '}
                  <strong>v{ONEBSS_EXTENSION_VERSION}</strong> mới để bật thêm <strong>Đồng bộ Thanh toán (E4)</strong>,{' '}
                  <strong>Chụp bằng chứng nén siêu nhẹ &le;56KB (E12)</strong> và <strong>Tra nhanh MST trên OneBSS (E19)</strong>!
                </span>
              </div>
              <button
                type="button"
                onClick={handleDownloadExtensionZip}
                className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
              >
                Tải bản v{ONEBSS_EXTENSION_VERSION}
              </button>
            </div>
          )}

          {/* NEW v4.0.0 [E4]: Live Payment & Total Money Sync Card */}
          {paymentSync && (
            <div className="p-4 rounded-xl bg-gradient-to-br from-amber-50 via-orange-50/50 to-white border-2 border-amber-300 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-amber-600 text-white inline-flex items-center justify-center shrink-0">
                    <Banknote className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-extrabold text-amber-950">
                        Đồng bộ Thanh toán từ OneBSS (E4)
                      </span>
                      {paymentSync.totalAmountNum ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10.5px] font-extrabold font-mono">
                          Tổng tiền: {formatVND(paymentSync.totalAmountNum)}
                        </span>
                      ) : null}
                      {paymentSync.proof && (
                        <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-bold">
                          Ảnh nén {Math.max(1, Math.round((paymentSync.proof.sizeBytes || 0) / 1024))} KB
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-amber-900/80 truncate">
                      {paymentSync.customerName || paymentSync.taxId || paymentSync.onebssTransactionCode || 'Giao dịch OneBSS'}
                      {paymentSync.onebssTransactionCode ? ` · MA_GD: ${paymentSync.onebssTransactionCode}` : ''}
                    </p>
                  </div>
                </div>
                {onClearPaymentSync && (
                  <button
                    type="button"
                    onClick={onClearPaymentSync}
                    className="h-7 px-2 rounded-lg bg-white hover:bg-rose-50 border border-amber-200 text-slate-600 hover:text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Ẩn</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end bg-white/90 rounded-lg p-3 border border-amber-200/80 text-[11px]">
                <label className="sm:col-span-6 space-y-0.5">
                  <span className="font-bold text-slate-600">Hợp đồng cần cập nhật thanh toán</span>
                  <select
                    value={paymentTargetId}
                    onChange={(e) => setPaymentTargetId(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                  >
                    <option value="">-- Chọn hợp đồng trong App --</option>
                    {recentRecords.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.customerName} {r.taxId ? `(${r.taxId})` : ''} · {r.contractDate}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="sm:col-span-3 space-y-0.5">
                  <span className="font-bold text-slate-600">Ngày thanh toán</span>
                  <input
                    type="date"
                    value={paymentDateInput}
                    onChange={(e) => setPaymentDateInput(e.target.value)}
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </label>

                <label className="sm:col-span-3 space-y-0.5">
                  <span className="font-bold text-slate-600">Số hóa đơn / Biên lai</span>
                  <input
                    type="text"
                    value={paymentInvoiceInput}
                    onChange={(e) => setPaymentInvoiceInput(e.target.value)}
                    placeholder="VD: 0012345"
                    className="w-full h-8 px-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                </label>

                {paymentSync.totalAmountNum ? (
                  <div className="sm:col-span-12 flex flex-wrap items-center gap-3 pt-1 border-t border-slate-100">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={paymentUpdateFee}
                        onChange={(e) => setPaymentUpdateFee(e.target.checked)}
                        className="rounded border-slate-300 text-[#005aab]"
                      />
                      <span>Cập nhật Phí trước thuế từ Tổng tiền</span>
                    </label>
                    {paymentUpdateFee && (
                      <div className="inline-flex items-center gap-1.5">
                        <span className="text-slate-500">VAT:</span>
                        <select
                          value={paymentVatRate}
                          onChange={(e) => setPaymentVatRate(Number(e.target.value))}
                          className="h-7 px-2 rounded border border-slate-300 bg-white text-xs font-bold"
                        >
                          <option value={8}>8%</option>
                          <option value={10}>10%</option>
                          <option value={0}>0% (KCT)</option>
                        </select>
                        <span className="font-mono font-extrabold text-emerald-700">
                          → {formatVND(Math.round(paymentSync.totalAmountNum / (1 + paymentVatRate / 100)))}
                        </span>
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="sm:col-span-12 flex flex-wrap items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={paymentMarkDocOk}
                      onChange={(e) => setPaymentMarkDocOk(e.target.checked)}
                      className="rounded border-slate-300 text-emerald-600"
                    />
                    <span>Chuyển trạng thái sang Đủ hồ sơ</span>
                  </label>
                  {paymentSync.proof?.dataUrl && (
                    <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-violet-800">
                      <input
                        type="checkbox"
                        checked={paymentAttachProof}
                        onChange={(e) => setPaymentAttachProof(e.target.checked)}
                        className="rounded border-slate-300 text-violet-600"
                      />
                      <span>
                        Đính kèm ảnh bằng chứng ({Math.max(1, Math.round(paymentSync.proof.sizeBytes / 1024))} KB)
                      </span>
                    </label>
                  )}
                </div>

                {paymentSync.proof?.dataUrl && (
                  <div className="sm:col-span-12 flex items-center gap-3 p-2 rounded-lg bg-violet-50/70 border border-violet-200">
                    <img
                      src={paymentSync.proof.dataUrl}
                      alt="Ảnh bằng chứng thanh toán OneBSS"
                      className="w-24 h-14 object-cover rounded-md border border-violet-300 shrink-0"
                    />
                    <div className="text-[11px] text-violet-950 min-w-0">
                      <div className="font-bold truncate">{paymentSync.proof.fileName}</div>
                      <div className="text-violet-700">
                        Đã tự nén siêu nhẹ còn <strong>{Math.max(1, Math.round(paymentSync.proof.sizeBytes / 1024))} KB</strong>{' '}
                        ({paymentSync.proof.width}×{paymentSync.proof.height}px) — tiết kiệm bộ nhớ Cloud.
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {onApplyPaymentSync && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!paymentTargetId || applyingPayment}
                    onClick={async () => {
                      if (!paymentTargetId || applyingPayment) return;
                      setApplyingPayment(true);
                      try {
                        const computedFeePreTax =
                          paymentUpdateFee && paymentSync.totalAmountNum
                            ? Math.round(paymentSync.totalAmountNum / (1 + paymentVatRate / 100))
                            : undefined;
                        await onApplyPaymentSync({
                          recordId: paymentTargetId,
                          paymentDate: paymentDateInput || getTodayISODate(),
                          invoiceNo: paymentInvoiceInput.trim() || undefined,
                          feePreTax: computedFeePreTax,
                          taxRatePct: paymentUpdateFee ? paymentVatRate : undefined,
                          markDocComplete: paymentMarkDocOk,
                          proof: paymentAttachProof ? paymentSync.proof || null : null,
                        });
                      } finally {
                        setApplyingPayment(false);
                      }
                    }}
                    className="h-9 px-4 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-50 transition"
                  >
                    <Banknote className="w-3.5 h-3.5" />
                    <span>
                      {applyingPayment
                        ? 'Đang cập nhật...'
                        : 'Cập nhật Thanh toán & Chứng từ vào HĐ ngay'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* NEW v4.0.0 [E12]: Standalone Ultra-Light Compressed Proof Screenshot Card */}
          {capturedProof &&
            capturedProof.dataUrl &&
            capturedProof.capturedAt !== paymentSync?.proof?.capturedAt && (
              <div className="p-3.5 rounded-xl bg-violet-50/80 border border-violet-300 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-violet-600 text-white inline-flex items-center justify-center shrink-0">
                      <Camera className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-extrabold text-violet-950">
                          Ảnh bằng chứng OneBSS đã tự nén siêu nhẹ (E12)
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-violet-200/80 text-violet-900 text-[10px] font-extrabold font-mono">
                          {Math.max(1, Math.round((capturedProof.sizeBytes || 0) / 1024))} KB · {capturedProof.width}×{capturedProof.height}
                        </span>
                      </div>
                    </div>
                  </div>
                  {onClearCapturedProof && (
                    <button
                      type="button"
                      onClick={onClearCapturedProof}
                      className="h-6 px-2 rounded-md bg-white border border-violet-200 text-violet-800 text-[10.5px] font-semibold cursor-pointer"
                    >
                      Ẩn
                    </button>
                  )}
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 bg-white rounded-lg p-2.5 border border-violet-200">
                  <img
                    src={capturedProof.dataUrl}
                    alt="Bằng chứng OneBSS"
                    className="w-full sm:w-28 h-16 object-cover rounded-md border border-violet-200 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-700 truncate">
                      {capturedProof.fileName}
                      {capturedProof.customerName ? ` · ${capturedProof.customerName}` : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <select
                        value={proofTargetId}
                        onChange={(e) => setProofTargetId(e.target.value)}
                        className="flex-1 min-w-[180px] h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800"
                      >
                        <option value="">-- Chọn hợp đồng để đính kèm --</option>
                        {recentRecords.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.customerName} {r.taxId ? `(${r.taxId})` : ''}
                          </option>
                        ))}
                      </select>
                      {onAttachCapturedProof && (
                        <button
                          type="button"
                          disabled={!proofTargetId || attachingProof}
                          onClick={async () => {
                            if (!proofTargetId || attachingProof) return;
                            setAttachingProof(true);
                            try {
                              await onAttachCapturedProof(proofTargetId, capturedProof);
                            } finally {
                              setAttachingProof(false);
                            }
                          }}
                          className="h-8 px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>{attachingProof ? 'Đang lưu...' : 'Đính kèm vào HĐ'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

          {/* NEW v3.0.0: Auto-Recorded Draft from OneBSS (F2 + F3) -> Create Job & Export Word */}
          {recordedDraft &&
          (recordedDraft.customerName ||
            recordedDraft.subscriberName ||
            recordedDraft.taxId ||
            recordedDraft.docNumber ||
            recordedDraft.subscriberCode ||
            recordedDraft.onebssTransactionCode ||
            recordedDraft.packageName) ? (
            <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-50 via-teal-50/70 to-white border-2 border-emerald-300 shadow-xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white inline-flex items-center justify-center shrink-0">
                    <Radio className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs sm:text-sm font-extrabold text-emerald-950">
                        Hồ sơ tự ghi nhớ từ OneBSS (F2 + F3)
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                        F2: {recordedDraft.f2CapturedKeys?.length || 0} ô
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 text-[10px] font-bold">
                        F3: {recordedDraft.f3CapturedKeys?.length || 0} ô
                      </span>
                      {recordedDraft.autoTriggeredBySave && (
                        <span className="px-2 py-0.5 rounded-full bg-blue-100 text-[#005aab] text-[10px] font-bold">
                          Tự bắt khi bấm Ghi lại
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-emerald-800/80">
                      Sẵn sàng tạo công việc mới hoặc xuất ngay Hợp đồng Word (.docx) từ dữ liệu bạn vừa nhập.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onPullRecordedDraft && (
                    <button
                      type="button"
                      onClick={onPullRecordedDraft}
                      className="h-7 px-2.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Cập nhật lại dữ liệu mới nhất đang nhập trên OneBSS"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Cập nhật</span>
                    </button>
                  )}
                  {onClearRecordedDraft && (
                    <button
                      type="button"
                      onClick={onClearRecordedDraft}
                      className="h-7 px-2 rounded-lg bg-white hover:bg-rose-50 border border-emerald-200 text-slate-600 hover:text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      title="Xóa bản ghi nhớ này"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Xóa</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-[11.5px] bg-white/90 rounded-lg p-3 border border-emerald-200/80">
                <div className="sm:col-span-2">
                  <span className="text-slate-500">Khách hàng: </span>
                  <strong className="text-slate-900">
                    {recordedDraft.customerName || recordedDraft.subscriberName || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">MST: </span>
                  <strong className="font-mono text-slate-900">{recordedDraft.taxId || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">
                    {recordedDraft.docTypeLabel || 'CCCD / GPKD'}:{' '}
                  </span>
                  <strong className="font-mono text-slate-900">{recordedDraft.docNumber || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">SĐT: </span>
                  <strong className="font-mono text-slate-900">
                    {recordedDraft.customerPhone || recordedDraft.contactPhone || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Email: </span>
                  <strong className="text-slate-800 break-all">
                    {recordedDraft.customerEmail || recordedDraft.contactEmail || '—'}
                  </strong>
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <span className="text-slate-500">Địa chỉ: </span>
                  <span className="font-medium text-slate-800">
                    {recordedDraft.customerAddress ||
                      recordedDraft.subscriberAddress ||
                      recordedDraft.paymentAddress ||
                      '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Dịch vụ / Loại hình: </span>
                  <strong className="text-[#005aab]">
                    {recordedDraft.onebssServiceType || recordedDraft.onebssServiceGroup || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500">Gói cước: </span>
                  <strong className="text-slate-900">{recordedDraft.packageName || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Chu kỳ / Đại diện: </span>
                  <strong className="text-slate-900">
                    {recordedDraft.cycleMonths ? `${recordedDraft.cycleMonths} tháng` : '—'}
                    {recordedDraft.representativeName ? ` · ${recordedDraft.representativeName}` : ''}
                  </strong>
                </div>
              </div>

              {(recordedDraft.onebssTransactionCode ||
                recordedDraft.onebssCustomerCode ||
                recordedDraft.paymentCode ||
                recordedDraft.subscriberCode ||
                recordedDraft.contractNumber) && (
                <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                  {recordedDraft.onebssTransactionCode && (
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-800">
                      MA_GD: <strong>{recordedDraft.onebssTransactionCode}</strong>
                    </span>
                  )}
                  {recordedDraft.onebssCustomerCode && (
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-800">
                      MA_KH: <strong>{recordedDraft.onebssCustomerCode}</strong>
                    </span>
                  )}
                  {recordedDraft.paymentCode && (
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-800">
                      MA_TT: <strong>{recordedDraft.paymentCode}</strong>
                    </span>
                  )}
                  {recordedDraft.subscriberCode && (
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-800">
                      MA_TB: <strong>{recordedDraft.subscriberCode}</strong>
                    </span>
                  )}
                  {recordedDraft.contractNumber && (
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-slate-800">
                      Số HĐ: <strong>{recordedDraft.contractNumber}</strong>
                    </span>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {onCreateJobFromRecordedDraft && (
                  <button
                    type="button"
                    onClick={() => onCreateJobFromRecordedDraft(recordedDraft)}
                    className="h-9 px-3.5 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition"
                  >
                    <Briefcase className="w-3.5 h-3.5" />
                    <span>Tạo công việc (Mở form kiểm tra)</span>
                  </button>
                )}
                {onCreateAndExportWordFromRecordedDraft && (
                  <button
                    type="button"
                    disabled={creatingWordFromDraft}
                    onClick={async () => {
                      if (creatingWordFromDraft) return;
                      setCreatingWordFromDraft(true);
                      try {
                        await onCreateAndExportWordFromRecordedDraft(recordedDraft);
                      } finally {
                        setCreatingWordFromDraft(false);
                      }
                    }}
                    className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60 transition"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>
                      {creatingWordFromDraft
                        ? 'Đang tạo & mở xuất Word...'
                        : 'Tạo việc & Xuất HĐ Word (.docx) ngay'}
                    </span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Radio className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-[11.5px] text-emerald-950 min-w-0">
                  <div className="font-extrabold">
                    Tự ghi nhớ khi nhập OneBSS (Mục F2 &amp; F3) → Tạo việc &amp; Xuất Hợp đồng
                  </div>
                  <p className="text-emerald-800/85 mt-0.5">
                    Cứ nhập bình thường ở tab <strong>Khách hàng (F2)</strong> và <strong>Thuê bao (F3)</strong> trên OneBSS, Extension sẽ tự gộp &amp; nhớ. Bấm <strong>Ghi lại</strong> hoặc{' '}
                    <code className="font-mono font-bold">Alt+Shift+S</code> để gửi thẳng về đây.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {onPullRecordedDraft && (
                  <button
                    type="button"
                    onClick={onPullRecordedDraft}
                    className="h-8 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Lấy dữ liệu đang nhớ</span>
                  </button>
                )}
                {onImportDraftFromClipboard && (
                  <button
                    type="button"
                    onClick={() => void onImportDraftFromClipboard()}
                    className="h-8 px-2.5 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ClipboardPaste className="w-3 h-3" />
                    <span>Dán từ Clipboard</span>
                  </button>
                )}
              </div>
            </div>
          )}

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

          {/* Section 1: Select Contract + Review/Edit F2 & F3 Variables + Push */}
          <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#005aab]">
                <Zap className="w-4 h-4 shrink-0" />
                <span>Bước 1 · Chọn hợp đồng, kiểm tra biến F2 &amp; F3 rồi Đẩy sang Extension</span>
              </div>
              {pushedRecordId && pushedRecordId === selectedRecord?.id && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10.5px] font-bold">
                  <CheckCircle2 className="w-3 h-3" />
                  Đã nạp sẵn F2 &amp; F3 vào Extension
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
              <select
                value={selectedRecordId}
                onChange={(e) => {
                  setSelectedRecordId(e.target.value);
                  setOverrides({});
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
                <span>Đẩy F2 &amp; F3 sang Extension</span>
              </button>
            </div>

            {/* 2-Tab Variable Inspector & Quick Editor matching OneBSS F2 & F3 */}
            {activePayload && (
              <div className="rounded-xl bg-white border border-blue-100 overflow-hidden">
                <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex rounded-lg bg-slate-200/70 p-0.5 gap-0.5">
                    <button
                      type="button"
                      onClick={() => setInspectorTab('f2')}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer transition ${
                        inspectorTab === 'f2'
                          ? 'bg-[#005aab] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Menu 1: Khách hàng &amp; Thanh toán (F2)
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectorTab('f3')}
                      className={`px-3 py-1 rounded-md text-[11px] font-bold cursor-pointer transition ${
                        inspectorTab === 'f3'
                          ? 'bg-[#005aab] text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Menu 2: Thuê bao &amp; VNPT CA (F3)
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveUnitDefaults}
                    className="h-7 px-2.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-200 text-[11px] font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer"
                    title="Lưu Chủ quản, Kiểu yêu cầu, HT tiếp thị, Sinh cặp khóa làm mặc định cho các lần sau"
                  >
                    <SlidersHorizontal className="w-3 h-3" />
                    <span>Lưu mặc định đơn vị</span>
                  </button>
                </div>

                {inspectorTab === 'f2' ? (
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Loại khách hàng *</span>
                      <input
                        type="text"
                        value={activePayload.customerCategoryLabel}
                        onChange={(e) => updateOverride('customerCategoryLabel', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-semibold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Loại giấy tờ *</span>
                      <input
                        type="text"
                        value={activePayload.docTypeLabel}
                        onChange={(e) => updateOverride('docTypeLabel', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-semibold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Số giấy tờ * (CCCD / GPKD)</span>
                      <input
                        type="text"
                        value={activePayload.docNumber}
                        onChange={(e) => updateOverride('docNumber', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono font-bold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Ngày cấp * (dd/mm/yyyy)</span>
                      <input
                        type="text"
                        value={activePayload.representativeIdDate}
                        onChange={(e) => updateOverride('representativeIdDate', e.target.value)}
                        placeholder="dd/mm/yyyy"
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Nơi cấp</span>
                      <input
                        type="text"
                        value={activePayload.representativeIdPlace}
                        onChange={(e) => updateOverride('representativeIdPlace', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Ngày sinh / Thành lập *</span>
                      <input
                        type="text"
                        value={activePayload.birthOrFoundDate}
                        onChange={(e) => updateOverride('birthOrFoundDate', e.target.value)}
                        placeholder="dd/mm/yyyy"
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Người đại diện</span>
                      <input
                        type="text"
                        value={activePayload.representativeName}
                        onChange={(e) => updateOverride('representativeName', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Chức vụ</span>
                      <input
                        type="text"
                        value={activePayload.representativeTitle}
                        onChange={(e) => updateOverride('representativeTitle', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">HT tiếp thị *</span>
                      <input
                        type="text"
                        value={activePayload.marketingChannel}
                        onChange={(e) => updateOverride('marketingChannel', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5 sm:col-span-2">
                      <span className="font-semibold text-slate-500">
                        Địa chỉ KH / NĐD / TT / CT / BC (tự điền cả 2 mục)
                      </span>
                      <input
                        type="text"
                        value={activePayload.customerAddress}
                        onChange={(e) => {
                          updateOverride('customerAddress', e.target.value);
                          updateOverride('paymentAddress', e.target.value);
                          updateOverride('representativeAddress', e.target.value);
                          updateOverride('subscriberAddress', e.target.value);
                        }}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Mã số thuế / SĐT / Email</span>
                      <div className="h-7 px-2 rounded bg-slate-50 border border-slate-200 flex items-center gap-1.5 text-[11px] font-mono truncate">
                        <span>{activePayload.taxId || '—'}</span>
                        <span className="text-slate-300">·</span>
                        <span>{activePayload.customerPhone || '—'}</span>
                      </div>
                    </label>
                  </div>
                ) : (
                  <div className="p-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Dịch vụ (Dropdown)</span>
                      <input
                        type="text"
                        value={activePayload.onebssServiceGroup}
                        onChange={(e) => updateOverride('onebssServiceGroup', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-semibold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Loại hình (Dropdown)</span>
                      <input
                        type="text"
                        value={activePayload.onebssServiceType}
                        onChange={(e) => updateOverride('onebssServiceType', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-bold text-[#005aab]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Kiểu yêu cầu *</span>
                      <input
                        type="text"
                        value={activePayload.requestType}
                        onChange={(e) => updateOverride('requestType', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Chủ quản * (VD: VNPT-STG)</span>
                      <input
                        type="text"
                        value={activePayload.caHostUnit}
                        onChange={(e) => updateOverride('caHostUnit', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono font-bold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Loại chứng thư số *</span>
                      <input
                        type="text"
                        value={activePayload.caCertType}
                        onChange={(e) => updateOverride('caCertType', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-semibold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Gói cước *</span>
                      <input
                        type="text"
                        value={activePayload.packageName}
                        onChange={(e) => updateOverride('packageName', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-semibold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Mã thuê bao *</span>
                      <input
                        type="text"
                        value={activePayload.subscriberCode}
                        onChange={(e) => updateOverride('subscriberCode', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Mã phụ lục *</span>
                      <input
                        type="text"
                        value={activePayload.appendixCode}
                        onChange={(e) => updateOverride('appendixCode', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Tháng CK / Số tháng *</span>
                      <input
                        type="text"
                        value={activePayload.cycleMonths}
                        onChange={(e) => updateOverride('cycleMonths', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono font-bold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">L (Phường/Xã) * (tự tách)</span>
                      <input
                        type="text"
                        value={activePayload.caWard}
                        onChange={(e) => updateOverride('caWard', e.target.value)}
                        placeholder="VD: Phường 1 / Xã Tân Long"
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">ST (Tỉnh/Thành phố) (tự tách)</span>
                      <input
                        type="text"
                        value={activePayload.caProvince}
                        onChange={(e) => updateOverride('caProvince', e.target.value)}
                        placeholder="VD: CẦN THƠ / SÓC TRĂNG"
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-bold"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">Hình thức sinh cặp khóa *</span>
                      <input
                        type="text"
                        value={activePayload.caKeyGenMode}
                        onChange={(e) => updateOverride('caKeyGenMode', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">OU (Đơn vị trực thuộc)</span>
                      <input
                        type="text"
                        value={activePayload.caOrgUnit}
                        onChange={(e) => updateOverride('caOrgUnit', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">O (Tên tổ chức)</span>
                      <input
                        type="text"
                        value={activePayload.caOrgName}
                        onChange={(e) => updateOverride('caOrgName', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="font-semibold text-slate-500">User name / Mã ngân sách</span>
                      <input
                        type="text"
                        value={activePayload.serviceAccount}
                        onChange={(e) => updateOverride('serviceAccount', e.target.value)}
                        className="w-full h-7 px-2 rounded border border-slate-200 text-xs font-mono"
                      />
                    </label>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Section 2: Download & Install Chrome/Edge Extension Pro v2 */}
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-xs sm:text-sm font-extrabold text-slate-900">
                  Cài đặt / Cập nhật Extension Pro v{ONEBSS_EXTENSION_VERSION} trên Chrome / Edge
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Phím tắt ngay trên OneBSS:{' '}
                  <code className="font-mono font-bold text-emerald-700">Alt+Shift+S</code> (Gửi F2+F3 tạo việc),{' '}
                  <code className="font-mono font-bold text-amber-700">Alt+Shift+P</code> (Đồng bộ Thanh toán E4),{' '}
                  <code className="font-mono font-bold text-violet-700">Alt+Shift+E</code> (Chụp bằng chứng &le;56KB E12),{' '}
                  <code className="font-mono font-bold text-cyan-700">Alt+Shift+T</code> (Tra nhanh MST E19),{' '}
                  <code className="font-mono font-bold text-slate-700">Alt+Shift+1/2</code> (Điền F2/F3).
                </p>
              </div>
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadExtensionZip}
                className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60 transition shrink-0"
              >
                <Download className="w-4 h-4" />
                <span>Tải gói Pro v{ONEBSS_EXTENSION_VERSION} (.ZIP)</span>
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
                <div className="font-extrabold text-[#005aab]">1. Giải nén file .ZIP mới</div>
                <p className="text-slate-600 mt-0.5">
                  Giải nén ra thư mục cố định (nếu đã cài bản cũ, giải nén đè rồi bấm Reload ↻ hoặc chọn thư mục mới{' '}
                  <code className="font-mono text-[10.5px]">VNPT_OneBSS_Pro_v4</code>).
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
                  <code className="font-mono font-bold">edge://extensions</code> (Edge), bật <strong>Developer mode</strong> → <strong>Load unpacked</strong>.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
