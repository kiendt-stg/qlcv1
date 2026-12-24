import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Maximize2,
  Minimize2,
  PictureInPicture2,
  Puzzle,
  RotateCcw,
  Save,
  Sparkles,
  X,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import { formatDateVN, parseRecordServices } from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';

interface DocumentPictureInPictureApi {
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
  window?: Window | null;
}

declare global {
  interface Window {
    documentPictureInPicture?: DocumentPictureInPictureApi;
  }
}

export interface OneBssRelayModalProps {
  record: ContractRecord | null;
  resolvedCustomerPhone?: string;
  resolvedOneBssCustomerCode?: string;
  readOnly?: boolean;
  onClose: () => void;
  onSaveOneBssCodes?: (
    recordId: string,
    codes: {
      onebssTransactionCode?: string;
      onebssCustomerCode?: string;
      paymentCode?: string;
      subscriberCode?: string;
    }
  ) => Promise<void> | void;
  onOpenExtensionModal?: (rec: ContractRecord) => void;
  extensionConnected?: boolean;
  showToast: (msg: string, type?: ToastType) => void;
}

interface RelayFieldItem {
  key: string;
  step: number;
  label: string;
  value: string;
  hint?: string;
  mono?: boolean;
}

const PIP_STYLES = `
  * { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  body { background: #f8fafc; color: #0f172a; font-size: 12px; line-height: 1.4; }
  .pip-shell { display: flex; flex-direction: column; height: 100vh; }
  .pip-header { background: linear-gradient(135deg, #005aab, #0369a1); color: #fff; padding: 10px 12px; }
  .pip-title { font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: space-between; gap: 6px; }
  .pip-sub { font-size: 11px; opacity: 0.9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 2px; }
  .pip-progress-bar { height: 5px; background: rgba(255,255,255,0.25); border-radius: 99px; overflow: hidden; margin-top: 7px; }
  .pip-progress-fill { height: 100%; background: #34d399; transition: width 0.2s ease; }
  .pip-actions { display: flex; gap: 6px; padding: 8px 10px; background: #fff; border-bottom: 1px solid #e2e8f0; }
  .pip-btn-next { flex: 1; background: #005aab; color: #fff; border: none; border-radius: 8px; padding: 8px 10px; font-weight: 700; font-size: 12px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; }
  .pip-btn-next:hover { background: #004687; }
  .pip-btn-reset { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 9px; font-weight: 600; font-size: 11px; cursor: pointer; }
  .pip-list { flex: 1; overflow-y: auto; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .pip-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; background: #fff; border: 1px solid #e2e8f0; border-radius: 9px; padding: 7px 9px; cursor: pointer; text-align: left; width: 100%; transition: all 0.12s; }
  .pip-row:hover { border-color: #60a5fa; background: #eff6ff; }
  .pip-row.is-next { border-color: #005aab; box-shadow: 0 0 0 2px rgba(0,90,171,0.16); background: #eff6ff; }
  .pip-row.is-copied { border-color: #86efac; background: #f0fdf4; }
  .pip-step { width: 20px; height: 20px; border-radius: 99px; background: #e2e8f0; color: #334155; font-size: 10px; font-weight: 800; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
  .pip-row.is-copied .pip-step { background: #16a34a; color: #fff; }
  .pip-row.is-next .pip-step { background: #005aab; color: #fff; }
  .pip-label { font-size: 10px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.02em; }
  .pip-val { font-size: 12px; font-weight: 700; color: #0f172a; word-break: break-word; }
  .pip-mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
  .pip-badge { font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 6px; flex-shrink: 0; }
  .pip-badge-ok { background: #dcfce7; color: #166534; }
  .pip-badge-copy { background: #e0f2fe; color: #0369a1; }
  .pip-save-box { border-top: 1px solid #cbd5e1; background: #fff; padding: 8px 10px; display: flex; flex-direction: column; gap: 6px; }
  .pip-save-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
  .pip-input { width: 100%; height: 28px; padding: 0 7px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 11px; font-family: ui-monospace, monospace; }
  .pip-btn-save { width: 100%; height: 30px; background: #059669; color: #fff; border: none; border-radius: 7px; font-weight: 700; font-size: 11.5px; cursor: pointer; }
  .pip-btn-save:hover { background: #047857; }
`;

export const OneBssRelayModal: React.FC<OneBssRelayModalProps> = ({
  record,
  resolvedCustomerPhone = '',
  resolvedOneBssCustomerCode = '',
  readOnly = false,
  onClose,
  onSaveOneBssCodes,
  onOpenExtensionModal,
  extensionConnected = false,
  showToast,
}) => {
  const [copiedKeys, setCopiedKeys] = useState<string[]>([]);
  const [lastCopiedKey, setLastCopiedKey] = useState<string | null>(null);
  const [dockedMini, setDockedMini] = useState(false);
  const [dockedCollapsed, setDockedCollapsed] = useState(false);

  // Document Picture-in-Picture state (#129)
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
  const pipWindowRef = useRef<Window | null>(null);

  // Quick OneBSS save-back inputs (#126)
  const [maGd, setMaGd] = useState('');
  const [maKh, setMaKh] = useState('');
  const [maTt, setMaTt] = useState('');
  const [maTb, setMaTb] = useState('');
  const [savingCodes, setSavingCodes] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);

  const supportsDocumentPip =
    typeof window !== 'undefined' &&
    Boolean(window.documentPictureInPicture?.requestWindow);

  useEffect(() => {
    if (!record) return;
    setCopiedKeys([]);
    setLastCopiedKey(null);
    setMaGd(record.onebssTransactionCode || '');
    setMaKh(record.onebssCustomerCode || resolvedOneBssCustomerCode || '');
    setMaTt(record.paymentCode || '');
    setMaTb(record.subscriberCode || '');
    setSavedFlag(false);
  }, [record?.id, record?.onebssTransactionCode, record?.onebssCustomerCode, record?.paymentCode, record?.subscriberCode, resolvedOneBssCustomerCode]);

  const closePipWindow = useCallback(() => {
    const win = pipWindowRef.current;
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // ignore
      }
    }
    pipWindowRef.current = null;
    setPipWindow(null);
    setPipContainer(null);
  }, []);

  useEffect(() => {
    return () => {
      closePipWindow();
    };
  }, [closePipWindow]);

  // Close PiP automatically if record becomes null
  useEffect(() => {
    if (!record && pipWindowRef.current) {
      closePipWindow();
    }
  }, [record, closePipWindow]);

  const fields = useMemo<RelayFieldItem[]>(() => {
    if (!record) return [];
    const servicesText = parseRecordServices(record).join(', ');
    const phone = (record.customerPhone || resolvedCustomerPhone || '').trim();
    const rawList: Array<Omit<RelayFieldItem, 'step'>> = [
      { key: 'taxId', label: 'MST / CCCD', value: (record.taxId || '').trim(), mono: true },
      { key: 'customerName', label: 'Tên khách hàng', value: (record.customerName || '').trim() },
      { key: 'customerAddress', label: 'Địa chỉ', value: (record.customerAddress || '').trim() },
      { key: 'representativeName', label: 'Người đại diện PL', value: (record.representativeName || '').trim() },
      { key: 'representativeTitle', label: 'Chức vụ', value: (record.representativeTitle || '').trim() },
      { key: 'representativeIdCard', label: 'Số CCCD ĐDPL', value: (record.representativeIdCard || '').trim(), mono: true },
      {
        key: 'representativeIdDate',
        label: 'Ngày cấp CCCD',
        value: record.representativeIdDate ? formatDateVN(record.representativeIdDate) : '',
      },
      { key: 'representativeIdPlace', label: 'Nơi cấp CCCD', value: (record.representativeIdPlace || '').trim() },
      { key: 'customerPhone', label: 'SĐT liên hệ', value: phone, mono: true },
      { key: 'customerEmail', label: 'Email nhận HĐ / TB', value: (record.customerEmail || '').trim() },
      { key: 'contractNumber', label: 'Số hợp đồng', value: (record.contractNumber || '').trim(), mono: true },
      { key: 'service', label: 'Dịch vụ', value: servicesText },
      { key: 'packageName', label: 'Gói cước', value: (record.packageName || '').trim() },
      {
        key: 'cycleMonths',
        label: 'Chu kỳ (tháng)',
        value: record.cycleMonths ? `${record.cycleMonths}` : '',
        hint: record.cycleMonths ? `${record.cycleMonths} tháng` : undefined,
        mono: true,
      },
      {
        key: 'feePreTax',
        label: 'Cước trước thuế (số thuần)',
        value: record.feePreTax ? String(Math.round(record.feePreTax)) : '',
        hint: record.feePreTax
          ? `${new Intl.NumberFormat('vi-VN').format(Math.round(record.feePreTax))}đ`
          : undefined,
        mono: true,
      },
      ...(Number(record.equipmentFee) > 0
        ? [
            {
              key: 'equipmentFee',
              label: 'Phí thiết bị trước thuế',
              value: String(Math.round(Number(record.equipmentFee) || 0)),
              hint: `${new Intl.NumberFormat('vi-VN').format(Math.round(Number(record.equipmentFee) || 0))}đ`,
              mono: true,
            },
          ]
        : []),
      {
        key: 'onebssCustomerCode',
        label: 'Mã KH OneBSS (MA_KH)',
        value: (maKh || record.onebssCustomerCode || '').trim(),
        mono: true,
      },
      {
        key: 'onebssTransactionCode',
        label: 'Mã giao dịch (MA_GD)',
        value: (maGd || record.onebssTransactionCode || '').trim(),
        mono: true,
      },
      {
        key: 'paymentCode',
        label: 'Mã thanh toán (MA_TT)',
        value: (maTt || record.paymentCode || '').trim(),
        mono: true,
      },
      {
        key: 'subscriberCode',
        label: 'Mã thuê bao (MA_TB)',
        value: (maTb || record.subscriberCode || '').trim(),
        mono: true,
      },
      {
        key: 'serviceSerial',
        label: 'Serial USB Token / TB',
        value: (record.serviceSerial || '').trim(),
        mono: true,
      },
    ];

    return rawList
      .filter((item) => Boolean(item.value))
      .map((item, idx) => ({ ...item, step: idx + 1 }));
  }, [record, resolvedCustomerPhone, maKh, maGd, maTt, maTb]);

  const copiedSet = useMemo(() => new Set(copiedKeys), [copiedKeys]);
  const nextUncopiedField = useMemo(
    () => fields.find((f) => !copiedSet.has(f.key)) || null,
    [fields, copiedSet]
  );

  const progressPct =
    fields.length > 0 ? Math.round((copiedKeys.filter((k) => fields.some((f) => f.key === k)).length / fields.length) * 100) : 0;

  const handleCopyField = useCallback(
    async (field: RelayFieldItem) => {
      let ok = false;
      try {
        // When running inside Document PiP window, prefer the PiP window's focused clipboard first
        if (pipWindowRef.current && !pipWindowRef.current.closed && pipWindowRef.current.navigator?.clipboard) {
          await pipWindowRef.current.navigator.clipboard.writeText(field.value);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) {
        ok = await copyTextValue(field.value);
      }
      if (ok) {
        setCopiedKeys((prev) => (prev.includes(field.key) ? prev : [...prev, field.key]));
        setLastCopiedKey(field.key);
        showToast(`Đã copy [${field.step}] ${field.label}: ${field.value}`, 'success');
      } else {
        showToast('Không thể copy tự động. Hãy chạm lại vào ô cần copy.', 'warning');
      }
    },
    [showToast]
  );

  const handleCopyNext = useCallback(async () => {
    if (!nextUncopiedField) {
      showToast('Bạn đã copy xong toàn bộ các ô OneBSS cho hợp đồng này!', 'success');
      return;
    }
    await handleCopyField(nextUncopiedField);
  }, [nextUncopiedField, handleCopyField, showToast]);

  const handleSaveCodes = async () => {
    if (!record || !onSaveOneBssCodes || readOnly || savingCodes) return;
    setSavingCodes(true);
    try {
      await onSaveOneBssCodes(record.id, {
        onebssTransactionCode: maGd.trim(),
        onebssCustomerCode: maKh.trim(),
        paymentCode: maTt.trim(),
        subscriberCode: maTb.trim(),
      });
      setSavedFlag(true);
      showToast('Đã lưu bộ mã OneBSS (MA_GD / MA_KH / MA_TT / MA_TB) vào hợp đồng.', 'success');
    } finally {
      setSavingCodes(false);
    }
  };

  // #129 — Detach into native always-on-top Document Picture-in-Picture window (or fallback dockable mini panel)
  const handleOpenFloatingWindow = async () => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return;
    }
    if (supportsDocumentPip && window.documentPictureInPicture) {
      try {
        const win = await window.documentPictureInPicture.requestWindow({
          width: 360,
          height: 600,
        });
        win.document.title = `OneBSS Copy · ${record?.customerName || 'VNPT'}`;
        const styleEl = win.document.createElement('style');
        styleEl.textContent = PIP_STYLES;
        win.document.head.appendChild(styleEl);

        const mount = win.document.createElement('div');
        mount.id = 'onebss-pip-root';
        win.document.body.appendChild(mount);

        win.addEventListener('pagehide', () => {
          pipWindowRef.current = null;
          setPipWindow(null);
          setPipContainer(null);
        });

        pipWindowRef.current = win;
        setPipWindow(win);
        setPipContainer(mount);
        setDockedMini(true);
        setDockedCollapsed(true);
        showToast(
          'Đã tách Cửa sổ nổi OneBSS! Bạn chuyển sang tab OneBSS — cửa sổ sẽ luôn nổi trên cùng.',
          'success'
        );
        return;
      } catch {
        // Fallback smoothly to dockable in-app mini panel if PiP is blocked by iframe policy
      }
    }

    setDockedMini(true);
    setDockedCollapsed(false);
    showToast(
      'Đã thu gọn thành thanh nổi góc phải màn hình (Chrome/Edge mở trực tiếp hỗ trợ nổi trên mọi tab).',
      'info'
    );
  };

  if (!record) return null;

  // Render PiP Portal content (#129)
  const pipPortal =
    pipWindow && pipContainer
      ? createPortal(
          <div className="pip-shell">
            <div className="pip-header">
              <div className="pip-title">
                <span>OneBSS Copy Nổi</span>
                <span style={{ fontSize: 11, opacity: 0.95 }}>
                  {copiedKeys.filter((k) => fields.some((f) => f.key === k)).length}/{fields.length} ô
                </span>
              </div>
              <div className="pip-sub">
                {record.customerName} {record.taxId ? `· ${record.taxId}` : ''}
              </div>
              <div className="pip-progress-bar">
                <div className="pip-progress-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>

            <div className="pip-actions">
              <button
                type="button"
                className="pip-btn-next"
                onClick={() => void handleCopyNext()}
              >
                {nextUncopiedField
                  ? `Copy tiếp [${nextUncopiedField.step}]: ${nextUncopiedField.label}`
                  : '✓ Đã copy đủ tất cả ô!'}
              </button>
              <button
                type="button"
                className="pip-btn-reset"
                onClick={() => {
                  setCopiedKeys([]);
                  setLastCopiedKey(null);
                }}
              >
                Lại
              </button>
            </div>

            <div className="pip-list">
              {fields.map((field) => {
                const isCopied = copiedSet.has(field.key);
                const isNext = nextUncopiedField?.key === field.key;
                return (
                  <button
                    key={field.key}
                    type="button"
                    onClick={() => void handleCopyField(field)}
                    className={`pip-row ${isCopied ? 'is-copied' : ''} ${isNext ? 'is-next' : ''}`}
                  >
                    <span className="pip-step">{isCopied ? '✓' : field.step}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="pip-label">{field.label}</div>
                      <div className={`pip-val ${field.mono ? 'pip-mono' : ''}`}>
                        {field.value}
                      </div>
                    </div>
                    <span className={`pip-badge ${isCopied ? 'pip-badge-ok' : 'pip-badge-copy'}`}>
                      {isCopied ? 'Đã copy' : 'Copy'}
                    </span>
                  </button>
                );
              })}
            </div>

            {!readOnly && onSaveOneBssCodes && (
              <div className="pip-save-box">
                <div style={{ fontSize: 10.5, fontWeight: 700, color: '#334155' }}>
                  Dán nhanh mã OneBSS vừa lập để lưu về app:
                </div>
                <div className="pip-save-grid">
                  <input
                    className="pip-input"
                    value={maGd}
                    onChange={(e) => {
                      setMaGd(e.target.value);
                      setSavedFlag(false);
                    }}
                    placeholder="MA_GD..."
                  />
                  <input
                    className="pip-input"
                    value={maKh}
                    onChange={(e) => {
                      setMaKh(e.target.value);
                      setSavedFlag(false);
                    }}
                    placeholder="MA_KH..."
                  />
                  <input
                    className="pip-input"
                    value={maTt}
                    onChange={(e) => {
                      setMaTt(e.target.value);
                      setSavedFlag(false);
                    }}
                    placeholder="MA_TT..."
                  />
                  <input
                    className="pip-input"
                    value={maTb}
                    onChange={(e) => {
                      setMaTb(e.target.value);
                      setSavedFlag(false);
                    }}
                    placeholder="MA_TB..."
                  />
                </div>
                <button
                  type="button"
                  className="pip-btn-save"
                  disabled={savingCodes}
                  onClick={() => void handleSaveCodes()}
                >
                  {savingCodes
                    ? 'Đang lưu...'
                    : savedFlag
                    ? '✓ Đã lưu mã OneBSS vào HĐ'
                    : 'Lưu mã OneBSS về hợp đồng'}
                </button>
              </div>
            )}
          </div>,
          pipContainer
        )
      : null;

  // Docked floating mini panel (fallback or while PiP is active)
  if (dockedMini) {
    return (
      <>
        {pipPortal}
        <div className="fixed bottom-4 right-4 z-[125] w-[340px] max-w-[calc(100vw-1.5rem)] rounded-2xl bg-white shadow-2xl border border-blue-200 overflow-hidden">
          <div className="px-3 py-2.5 bg-gradient-to-r from-[#005aab] to-sky-700 text-white flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-extrabold flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {pipWindow ? 'Đang chạy Cửa sổ nổi OneBSS' : 'OneBSS Copy Nổi'}
                </span>
              </div>
              <div className="text-[10.5px] text-blue-100 truncate">
                {record.customerName} · {copiedKeys.filter((k) => fields.some((f) => f.key === k)).length}/{fields.length} ô
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setDockedCollapsed((v) => !v)}
                className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
                title={dockedCollapsed ? 'Mở rộng' : 'Thu nhỏ'}
              >
                {dockedCollapsed ? (
                  <Maximize2 className="w-3.5 h-3.5" />
                ) : (
                  <Minimize2 className="w-3.5 h-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDockedMini(false);
                  setDockedCollapsed(false);
                }}
                className="px-1.5 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-[10px] font-bold cursor-pointer"
              >
                Mở lớn
              </button>
              <button
                type="button"
                onClick={() => {
                  closePipWindow();
                  onClose();
                }}
                className="p-1 rounded-md hover:bg-white/15 cursor-pointer"
                title="Đóng"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!dockedCollapsed && (
            <div className="p-2.5 space-y-2 max-h-[62vh] flex flex-col">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleCopyNext()}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#004687] text-white text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer truncate"
                >
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {nextUncopiedField
                      ? `Copy [${nextUncopiedField.step}]: ${nextUncopiedField.label}`
                      : '✓ Đã copy đủ tất cả ô'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setCopiedKeys([])}
                  className="h-8 px-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-[11px] font-semibold cursor-pointer"
                  title="Đặt lại dấu tick"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="overflow-y-auto space-y-1.5 pr-0.5 flex-1">
                {fields.map((field) => {
                  const isCopied = copiedSet.has(field.key);
                  const isNext = nextUncopiedField?.key === field.key;
                  return (
                    <button
                      key={field.key}
                      type="button"
                      onClick={() => void handleCopyField(field)}
                      className={`w-full p-2 rounded-lg border text-left flex items-center gap-2 transition cursor-pointer ${
                        isCopied
                          ? 'bg-emerald-50 border-emerald-300'
                          : isNext
                          ? 'bg-blue-50 border-[#005aab] ring-1 ring-blue-200'
                          : 'bg-slate-50/70 hover:bg-blue-50/60 border-slate-200'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : isNext
                            ? 'bg-[#005aab] text-white'
                            : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {isCopied ? <Check className="w-3 h-3" /> : field.step}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold text-slate-500 uppercase">
                          {field.label}
                        </div>
                        <div
                          className={`text-xs font-bold text-slate-900 truncate ${
                            field.mono ? 'font-mono' : ''
                          }`}
                        >
                          {field.value}
                        </div>
                      </div>
                      <Copy className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </>
    );
  }

  // Full Modal View
  return (
    <>
      {pipPortal}
      <div
        className="fixed inset-0 z-[120] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-[#005aab] via-[#0369a1] to-sky-700 text-white space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 shrink-0" />
                  <h3 className="text-sm sm:text-base font-extrabold truncate">
                    Trợ Lý Nhập Liệu OneBSS (Copy Tuần Tự)
                  </h3>
                </div>
                <p className="text-[11px] text-blue-100 truncate mt-0.5">
                  {record.customerName}
                  {record.taxId ? ` · MST ${record.taxId}` : ''} · {parseRecordServices(record).join(', ')}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenExtensionModal && (
                  <button
                    type="button"
                    onClick={() => onOpenExtensionModal(record)}
                    className={`h-8 px-2.5 rounded-lg text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition ${
                      extensionConnected
                        ? 'bg-emerald-400 text-slate-950 hover:bg-emerald-300'
                        : 'bg-white/15 text-white hover:bg-white/25 border border-white/25'
                    }`}
                    title="Đẩy dữ liệu hợp đồng sang Chrome/Edge Extension để tự điền 1 chạm trên OneBSS"
                  >
                    <Puzzle className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">
                      {extensionConnected ? 'Auto-Fill ✓' : 'Extension'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleOpenFloatingWindow()}
                  className="h-8 px-2.5 rounded-lg bg-white text-[#005aab] hover:bg-blue-50 text-xs font-extrabold inline-flex items-center gap-1.5 shadow-xs cursor-pointer transition"
                  title="Tách thành cửa sổ nổi mini luôn nằm trên tab OneBSS để dán không cần Alt+Tab"
                >
                  <PictureInPicture2 className="w-3.5 h-3.5" />
                  <span>Tách cửa sổ nổi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    closePipWindow();
                    onClose();
                  }}
                  aria-label="Đóng"
                  className="w-8 h-8 rounded-lg hover:bg-white/15 inline-flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Progress bar */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] text-blue-100 font-semibold">
                <span>
                  Tiến độ nhập OneBSS:{' '}
                  <strong className="text-white">
                    {copiedKeys.filter((k) => fields.some((f) => f.key === k)).length}/{fields.length} ô
                  </strong>
                </span>
                <span>{progressPct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full rounded-full bg-emerald-300 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="px-4 sm:px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleCopyNext()}
              className="flex-1 min-w-[200px] h-9 px-3.5 rounded-xl bg-[#005aab] hover:bg-[#004687] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-xs cursor-pointer transition"
            >
              {nextUncopiedField ? (
                <>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Copy ô tiếp theo [{nextUncopiedField.step}]: {nextUncopiedField.label}
                  </span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
                  <span>Đã copy xong tất cả {fields.length} ô!</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setCopiedKeys([]);
                setLastCopiedKey(null);
              }}
              className="h-9 px-3 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại</span>
            </button>
          </div>

          {/* Ordered Field List */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-2 flex-1">
            {fields.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500">
                Hợp đồng này chưa có thông tin để copy sang OneBSS.
              </div>
            ) : (
              fields.map((field) => {
                const isCopied = copiedSet.has(field.key);
                const isNext = nextUncopiedField?.key === field.key;
                const isJustCopied = lastCopiedKey === field.key;
                return (
                  <button
                    key={field.key}
                    type="button"
                    onClick={() => void handleCopyField(field)}
                    className={`w-full p-2.5 sm:p-3 rounded-xl border text-left flex items-center justify-between gap-3 transition cursor-pointer ${
                      isCopied
                        ? 'bg-emerald-50/80 border-emerald-300'
                        : isNext
                        ? 'bg-blue-50/90 border-[#005aab] ring-2 ring-blue-200/80'
                        : 'bg-white hover:bg-blue-50/50 border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <span
                        className={`w-6 h-6 rounded-full text-[11px] font-extrabold inline-flex items-center justify-center shrink-0 ${
                          isCopied
                            ? 'bg-emerald-600 text-white'
                            : isNext
                            ? 'bg-[#005aab] text-white'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {isCopied ? <Check className="w-3.5 h-3.5" /> : field.step}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10.5px] font-bold uppercase tracking-wide text-slate-500">
                            {field.label}
                          </span>
                          {field.hint && (
                            <span className="text-[10px] text-slate-400">({field.hint})</span>
                          )}
                        </div>
                        <div
                          className={`text-xs sm:text-sm font-bold text-slate-900 break-words mt-0.5 ${
                            field.mono ? 'font-mono' : ''
                          }`}
                        >
                          {field.value}
                        </div>
                      </div>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                        isCopied
                          ? 'bg-emerald-100 text-emerald-800'
                          : isNext
                          ? 'bg-[#005aab] text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {isCopied ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>{isJustCopied ? 'Vừa copy' : 'Đã copy'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Save-Back Bar for OneBSS Codes (#126) */}
          {!readOnly && onSaveOneBssCodes && (
            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-800">
                  <Sparkles className="w-3.5 h-3.5 text-[#005aab]" />
                  <span>Lưu ngược mã vừa lập từ OneBSS về Hợp đồng</span>
                </div>
                {savedFlag && (
                  <span className="text-[11px] font-bold text-emerald-700 inline-flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Đã lưu
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <input
                  type="text"
                  value={maGd}
                  onChange={(e) => {
                    setMaGd(e.target.value);
                    setSavedFlag(false);
                  }}
                  placeholder="MA_GD (Giao dịch)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
                <input
                  type="text"
                  value={maKh}
                  onChange={(e) => {
                    setMaKh(e.target.value);
                    setSavedFlag(false);
                  }}
                  placeholder="MA_KH (OneBSS)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
                <input
                  type="text"
                  value={maTt}
                  onChange={(e) => {
                    setMaTt(e.target.value);
                    setSavedFlag(false);
                  }}
                  placeholder="MA_TT (Thanh toán)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
                <input
                  type="text"
                  value={maTb}
                  onChange={(e) => {
                    setMaTb(e.target.value);
                    setSavedFlag(false);
                  }}
                  placeholder="MA_TB (Thuê bao)"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
                <button
                  type="button"
                  disabled={savingCodes}
                  onClick={() => void handleSaveCodes()}
                  className="col-span-2 sm:col-span-1 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{savingCodes ? 'Lưu...' : 'Lưu mã'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
