import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Download,
  PlugZap,
  Puzzle,
  RefreshCw,
  Save,
  Send,
  SlidersHorizontal,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { ContractRecord, ToastType, UserProfile } from '../types';
import { safeStorage } from '../services/storage';
import { parseRecordServices } from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import { triggerBlobDownload } from '../utils/pdfTools';
import {
  buildExtensionPayloadFromRecord,
  buildOneBssExtensionZipBlob,
  DEFAULT_ONEBSS_CONFIG,
  inferCaHostUnitFromProfile,
  ONEBSS_EXTENSION_VERSION,
  OneBssCapturedCodes,
  OneBssDefaultsConfig,
  OneBssExtensionContractPayload,
  pingOneBssExtension,
  pushContractToOneBssExtension,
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

type InspectorTab = 'f2' | 'f3';

export const OneBssExtensionModal: React.FC<OneBssExtensionModalProps> = ({
  open,
  records,
  initialRecord = null,
  userProfile,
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
    if (initialRecord) {
      setSelectedRecordId(initialRecord.id);
    } else if (!selectedRecordId && recentRecords.length > 0) {
      setSelectedRecordId(recentRecords[0].id);
    }
    setPushedRecordId('');
    setOverrides({});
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
                Extension OneBSS Auto-Fill Pro v{ONEBSS_EXTENSION_VERSION} (Đủ 2 Menu F2 &amp; F3)
              </h3>
              <p className="text-[11px] text-blue-100 truncate">
                Tự điền Khách hàng/Thanh toán (F2) + Thuê bao/VNPT CA (F3), tự chọn Dropdown &amp; lấy ngược 4 mã OneBSS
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
          {/* Upgrade Notice if v1.0.0 is still installed */}
          {isOutdatedVersion && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Trình duyệt đang cài bản cũ <strong>v{extensionVersion}</strong>. Hãy tải gói{' '}
                  <strong>v{ONEBSS_EXTENSION_VERSION}</strong> mới để có đủ 2 menu F2/F3, tự chọn Dropdown và thanh nổi [1B Pro]!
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
                  Tích hợp sẵn thanh nổi <strong>[1B Pro]</strong> ngay trên OneBSS, hỗ trợ phím tắt{' '}
                  <code className="font-mono font-bold text-slate-700">Alt+Shift+1</code> (Điền F2),{' '}
                  <code className="font-mono font-bold text-slate-700">Alt+Shift+2</code> (Điền F3),{' '}
                  <code className="font-mono font-bold text-slate-700">Alt+Shift+C</code> (Lấy 4 mã về App).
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
                  Giải nén ra thư mục cố định (nếu đã cài bản v1, giải nén đè hoặc chọn thư mục mới{' '}
                  <code className="font-mono text-[10.5px]">VNPT_OneBSS_AutoFill_Pro_v2</code>).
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
