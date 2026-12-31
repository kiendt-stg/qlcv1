import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  ExternalLink,
  Eye,
  FileSignature,
  FileText,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Stamp,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ContractRecord, ToastType, UserProfile } from '../types';
import { formatDateVN, formatVND, parseRecordServices } from '../utils/formatters';
import {
  GeneratedContractMeta,
  getGeneratedContractBinary,
} from '../utils/generatedContractStore';
import { CustomWordDocKind } from '../utils/wordTemplateStore';
import { WordExportFormValues, WordTemplateKind } from '../utils/docxExport';
import { sendDocxBlobToScanSign } from '../utils/scanSignBridge';
import {
  computeRemainingOriginalPageIndices,
  removePagesFromDocxBlob,
} from '../utils/docxPageRemover';
import {
  ContractPageActionMenu,
  ContractPageContextMenuState,
} from './ContractPageActionMenu';

export interface ContractPreviewTarget {
  title: string;
  customerName: string;
  taxId?: string;
  contractNumber?: string;
  contractDateISO?: string;
  serviceLabel?: string;
  packageName?: string;
  feeAfterTax?: number;
  record?: ContractRecord;
  savedDocs?: GeneratedContractMeta[];
  initialDocId?: string;
}

interface ContractDocPreviewModalProps {
  open: boolean;
  target: ContractPreviewTarget | null;
  profile?: UserProfile;
  username?: string;
  onClose: () => void;
  onOpenWordExportForRecord?: (rec: ContractRecord) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const DOC_KIND_LABELS: Record<CustomWordDocKind, string> = {
  CONTRACT: 'Hợp đồng dịch vụ',
  HANDOVER: 'Biên bản bàn giao',
  LIQUIDATION: 'Biên bản thanh lý',
  APPENDIX: 'Phụ lục gia hạn',
  DRAFT_INVOICE: 'Hóa đơn nháp',
};

const LIVE_KIND_OPTIONS: Array<{ id: WordTemplateKind; label: string }> = [
  { id: 'CONTRACT', label: 'Hợp đồng' },
  { id: 'HANDOVER', label: 'BB Bàn giao' },
  { id: 'APPENDIX', label: 'Phụ lục' },
  { id: 'LIQUIDATION', label: 'BB Thanh lý' },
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

function buildQuickExportFormValues(
  record: ContractRecord,
  kind: WordTemplateKind,
  contractNumberOverride?: string
): WordExportFormValues {
  const num = (contractNumberOverride || record.contractNumber || '').trim();
  return {
    templateKind: kind,
    documentNumber: num || `HĐ-${(record.contractDate || '').replace(/-/g, '') || 'VNPT'}`,
    documentDateISO: record.contractDate || new Date().toISOString().slice(0, 10),
    locationName: '',
    customerName: record.customerName || '',
    taxId: record.taxId || '',
    customerAddress: record.customerAddress || '',
    representativeName: record.representativeName || '',
    representativeTitle: record.representativeTitle || '',
    representativeIdCard: record.representativeIdCard || '',
    representativeIdDate: record.representativeIdDate || '',
    representativeIdPlace: record.representativeIdPlace || '',
    customerPhone: record.customerPhone || '',
    customerEmail: record.customerEmail || '',
    customerWebsite: record.customerWebsite || '',
    customerBankAccount: record.customerBankAccount || '',
    customerBankName: record.customerBankName || '',
    businessLicenseNo: record.businessLicenseNo || '',
    authorizationDoc: record.authorizationDoc || '',
    customerCategory: record.customerCategory,
    registrationType: record.registrationType,
    handoverContactName: record.handoverContactName || '',
    handoverContactTitle: record.handoverContactTitle || '',
    handoverContactIdCard: record.handoverContactIdCard || '',
    handoverContactIdDate: record.handoverContactIdDate || '',
    handoverContactPhone: record.handoverContactPhone || '',
    handoverContactEmail: record.handoverContactEmail || '',
    serviceQty: record.serviceQty,
    handoverNote: record.note || '',
  };
}

export const ContractDocPreviewModal: React.FC<ContractDocPreviewModalProps> = ({
  open,
  target,
  profile,
  username,
  onClose,
  onOpenWordExportForRecord,
  showToast,
}) => {
  const savedDocs = useMemo(() => target?.savedDocs || [], [target]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [liveDocKind, setLiveDocKind] = useState<WordTemplateKind>('CONTRACT');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [pageCount, setPageCount] = useState(0);
  const [originalPageCount, setOriginalPageCount] = useState(0);
  const [excludedPageIndices, setExcludedPageIndices] = useState<number[]>([]);
  const [appliedXmlPrune, setAppliedXmlPrune] = useState(true);
  const [pageContextMenu, setPageContextMenu] =
    useState<ContractPageContextMenuState | null>(null);
  const [zoom, setZoom] = useState(0.88);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [currentBlob, setCurrentBlob] = useState<Blob | null>(null);
  const [currentFileName, setCurrentFileName] = useState('');
  const [sourceBadge, setSourceBadge] = useState<'SAVED' | 'LIVE'>('SAVED');
  const [sendingScanSign, setSendingScanSign] = useState(false);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || !target) return;
    if (savedDocs.length > 0) {
      const preferred =
        (target.initialDocId && savedDocs.find((d) => d.id === target.initialDocId)) ||
        savedDocs[0];
      setActiveDocId(preferred.id);
    } else {
      setActiveDocId(null);
      setLiveDocKind('CONTRACT');
    }
    setZoom(window.innerWidth < 640 ? 0.46 : 0.85);
    setErrorMsg('');
    setExcludedPageIndices([]);
    setPageContextMenu(null);
  }, [open, target, savedDocs]);

  useEffect(() => {
    setExcludedPageIndices([]);
    setPageContextMenu(null);
  }, [activeDocId, liveDocKind]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const activeSavedDoc = useMemo(
    () => savedDocs.find((d) => d.id === activeDocId) || null,
    [savedDocs, activeDocId]
  );

  const recalcFitZoom = useCallback(() => {
    const scrollEl = scrollRef.current;
    if (!scrollEl) return;
    const availW = Math.max(260, scrollEl.clientWidth - 40);
    let pageW = 794;
    const firstPage = hostRef.current?.querySelector('section.docx') as HTMLElement | null;
    if (firstPage && firstPage.offsetWidth > 200) {
      pageW = firstPage.offsetWidth;
    }
    const fit = Math.min(1.1, Math.max(0.38, availW / pageW));
    setZoom(Number(fit.toFixed(2)));
  }, []);

  useEffect(() => {
    if (!open || !target) return;
    let cancelled = false;

    const renderDocument = async () => {
      setLoading(true);
      setErrorMsg('');
      setCurrentBlob(null);
      setPageCount(0);

      try {
        let buffer: ArrayBuffer | null = null;
        let resolvedBlob: Blob | null = null;
        let resolvedName = '';
        let badge: 'SAVED' | 'LIVE' = 'SAVED';

        if (activeSavedDoc) {
          const stored = await getGeneratedContractBinary(
            activeSavedDoc.id,
            activeSavedDoc.ownerUsername
          );
          if (stored?.binary) {
            buffer = stored.binary.slice(0);
            resolvedBlob = new Blob([stored.binary], {
              type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            });
            resolvedName =
              stored.meta.fileName || `${stored.meta.displayName || 'HopDong'}.docx`;
            badge = 'SAVED';
          }
        }

        // Fallback: chưa có file .docx đã lưu (hoặc dữ liệu nhị phân bị thiếu) -> dựng bản xem trước Word trực tiếp từ dữ liệu công việc
        if (!buffer && target.record) {
          const { generateVnptWordBlob } = await import('../utils/docxExport');
          const safeProfile: UserProfile = profile || {
            employeeCode: '',
            phoneNumber: '',
            jobTitle: 'Chuyên viên Kinh doanh',
            workplace: 'VNPT',
            unitHeader: 'VIỄN THÔNG CẦN THƠ - VNPT NGÃ NĂM',
            approverTitle: '',
            approverJobTitle: '',
            approverName: '',
          };
          const formValues = buildQuickExportFormValues(
            target.record,
            liveDocKind,
            target.contractNumber
          );
          const generated = await generateVnptWordBlob(
            target.record,
            safeProfile,
            username || 'vnpt',
            formValues
          );
          resolvedBlob = generated.blob;
          resolvedName = generated.fileName;
          buffer = await generated.blob.arrayBuffer();
          badge = 'LIVE';
        }

        if (cancelled) return;

        if (!buffer || !resolvedBlob) {
          setErrorMsg(
            'Không tìm thấy file Word đã lưu trên thiết bị này. Hãy bấm "Mở trình Xuất Word" để tạo bản mới.'
          );
          return;
        }

        let effectiveBlob = resolvedBlob;
        let didXmlPrune = true;
        if (excludedPageIndices.length > 0) {
          const pruned = await removePagesFromDocxBlob(resolvedBlob, excludedPageIndices);
          effectiveBlob = pruned.blob;
          didXmlPrune = pruned.appliedXmlPrune;
          buffer = await effectiveBlob.arrayBuffer();
        }
        if (cancelled) return;

        setCurrentBlob(effectiveBlob);
        setAppliedXmlPrune(didXmlPrune);
        setCurrentFileName(resolvedName);
        setSourceBadge(badge);

        const host = hostRef.current;
        if (!host) return;
        const { renderAsync } = await import('docx-preview');
        if (cancelled || !hostRef.current) return;

        hostRef.current.innerHTML = '';
        await renderAsync(buffer, hostRef.current, undefined, {
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          experimental: false,
          useBase64URL: true,
          renderHeaders: true,
          renderFooters: true,
          ignoreLastRenderedPageBreak: false,
        });

        if (!cancelled && hostRef.current) {
          const { sanitizeRenderedDocxLayout } = await import('../utils/customDocxMerge');
          if (!cancelled && hostRef.current) {
            sanitizeRenderedDocxLayout(hostRef.current);
          }
          let sections = Array.from(hostRef.current.querySelectorAll('section.docx'));
          if (excludedPageIndices.length === 0) {
            setOriginalPageCount(sections.length || 1);
          } else if (!didXmlPrune) {
            const excludedSet = new Set(excludedPageIndices);
            sections.forEach((sec, idx) => {
              if (excludedSet.has(idx)) sec.remove();
            });
            sections = Array.from(hostRef.current.querySelectorAll('section.docx'));
          }
          sections.forEach((sec, idx) => {
            (sec as HTMLElement).dataset.previewPageIndex = String(idx);
            (sec as HTMLElement).title =
              'Nhấp đúp vào trang để mở menu xóa trang dư thừa';
          });
          setPageCount(sections.length || 1);
          window.requestAnimationFrame(() => {
            if (!cancelled) recalcFitZoom();
          });
        }
      } catch (err: unknown) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error ? err.message : 'Không thể dựng bản xem trước tài liệu Word.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void renderDocument();
    return () => {
      cancelled = true;
    };
  }, [
    open,
    target,
    activeSavedDoc,
    liveDocKind,
    profile,
    username,
    recalcFitZoom,
    excludedPageIndices,
  ]);

  if (!open || !target) return null;

  const handleDownload = () => {
    if (!currentBlob) {
      showToast('Tài liệu đang tải, vui lòng chờ trong giây lát.', 'info');
      return;
    }
    const name = currentFileName || `${target.title || 'HopDong_VNPT'}.docx`;
    triggerBlobDownload(currentBlob, name);
    showToast(`Đã tải xuống: ${name}`, 'success');
  };

  const handlePageDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const hostEl = hostRef.current;
    if (!hostEl) return;
    const targetSection = (e.target as HTMLElement | null)?.closest('section.docx') as HTMLElement | null;
    if (!targetSection) return;
    const sections = Array.from(hostEl.querySelectorAll('section.docx'));
    const displayIndex = sections.indexOf(targetSection);
    if (displayIndex < 0) return;

    e.preventDefault();
    e.stopPropagation();
    window.getSelection()?.removeAllRanges();

    const totalOriginal = Math.max(
      originalPageCount,
      sections.length + excludedPageIndices.length
    );
    const keptOriginals = computeRemainingOriginalPageIndices(totalOriginal, excludedPageIndices);
    const originalPageIndex = keptOriginals[displayIndex] ?? displayIndex;

    setPageContextMenu({
      displayIndex,
      originalPageIndex,
      totalVisiblePages: sections.length,
      x: e.clientX,
      y: e.clientY,
    });
  };

  const handleDeletePage = (originalPageIndex: number, displayIndex: number) => {
    if (pageCount <= 1) {
      showToast('Hợp đồng phải còn tối thiểu 1 trang.', 'warning');
      return;
    }
    setExcludedPageIndices((prev) =>
      prev.includes(originalPageIndex)
        ? prev
        : [...prev, originalPageIndex].sort((a, b) => a - b)
    );
    showToast(`Đã xóa trang ${displayIndex + 1} khỏi hợp đồng.`, 'info');
  };

  const handleRestoreAllPages = () => {
    setExcludedPageIndices([]);
    setPageContextMenu(null);
    showToast('Đã khôi phục toàn bộ các trang gốc của hợp đồng.', 'success');
  };

  const handleSendToScanSign = async () => {
    if (!currentBlob) {
      showToast('Tài liệu đang tải, vui lòng chờ trong giây lát.', 'info');
      return;
    }
    if (sendingScanSign) return;
    setSendingScanSign(true);
    try {
      const result = await sendDocxBlobToScanSign({
        blob: currentBlob,
        sourceFileName: currentFileName || `${target.title || 'HopDong'}.pdf`,
        autoPreset: 'color-ink-bw-doc',
        excludedVisualPageIndices:
          excludedPageIndices.length > 0 && !appliedXmlPrune ? excludedPageIndices : [],
      });
      if (result.ok) {
        showToast(result.message, 'success');
      } else {
        showToast(result.message, 'error');
      }
    } catch (err: unknown) {
      showToast(
        err instanceof Error
          ? err.message
          : 'Không thể chuyển hợp đồng sang ScanSign PDF Studio. Vui lòng mở app ScanSign PDF Studio (start-app.bat).',
        'error'
      );
    } finally {
      setSendingScanSign(false);
    }
  };

  const displayService =
    target.serviceLabel ||
    (target.record ? parseRecordServices(target.record).join(', ') : '') ||
    activeSavedDoc?.serviceName ||
    '';

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-[70] flex items-center justify-center p-2 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`animate-modal-dialog bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden transition-all ${
          isFullscreen ? 'w-full h-full max-w-none max-h-none rounded-none' : 'w-full max-w-5xl h-[92vh]'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="px-4 sm:px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-[#005aab] flex items-center justify-center shrink-0">
              <Eye className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate max-w-[360px] sm:max-w-[460px]">
                  {target.customerName || target.title || 'Xem trước hợp đồng'}
                </h3>
                {target.contractNumber && (
                  <span className="px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[#005aab] font-mono text-[11px] font-bold">
                    {target.contractNumber}
                  </span>
                )}
                <span
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                    sourceBadge === 'SAVED'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  }`}
                >
                  {sourceBadge === 'SAVED' ? 'Bản Word đã lưu' : 'Xem trước mẫu chuẩn VNPT'}
                </span>
              </div>
              <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5">
                {displayService && (
                  <span className="font-semibold text-[#005aab]">{displayService}</span>
                )}
                {target.taxId && <span className="font-mono">· MST: {target.taxId}</span>}
                {target.contractDateISO && (
                  <span>· Ngày: {formatDateVN(target.contractDateISO)}</span>
                )}
                {typeof target.feeAfterTax === 'number' && target.feeAfterTax > 0 && (
                  <span className="font-semibold text-slate-700">
                    · {formatVND(target.feeAfterTax)}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
            {activeSavedDoc?.driveWebViewLink && (
              <a
                href={activeSavedDoc.driveWebViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 px-2.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-semibold inline-flex items-center gap-1"
                title={
                  activeSavedDoc.driveFolderPath
                    ? `Mở trên Drive (${activeSavedDoc.driveFolderPath})`
                    : 'Mở trên Google Drive'
                }
              >
                <Cloud className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Drive</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            )}

            {target.record && onOpenWordExportForRecord && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenWordExportForRecord(target.record!);
                }}
                className="h-8 px-2.5 rounded-lg bg-white hover:bg-blue-50 border border-slate-300 text-[#005aab] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                title="Mở trình Xuất Word để chọn mẫu tùy chỉnh hoặc chỉnh sửa chi tiết"
              >
                <FileSignature className="w-3.5 h-3.5" />
                <span className="hidden md:inline">Chỉnh sửa / Đổi mẫu</span>
              </button>
            )}

            <button
              type="button"
              disabled={loading || !currentBlob}
              onClick={handleDownload}
              className="h-8 px-3 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải về .DOCX</span>
            </button>

            <button
              type="button"
              disabled={loading || !currentBlob || sendingScanSign}
              onClick={() => void handleSendToScanSign()}
              title="Chuyển hợp đồng trực tiếp sang ứng dụng ScanSign PDF Studio (start-app.bat) để scan & đóng dấu"
              className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs transition"
            >
              {sendingScanSign ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Stamp className="w-3.5 h-3.5" />
              )}
              <span>{sendingScanSign ? 'Đang chuyển...' : 'Chuyển sang Scan & Đóng dấu'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsFullscreen((v) => !v)}
              className="h-8 w-8 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-600 inline-flex items-center justify-center cursor-pointer"
              title={isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
              aria-label={isFullscreen ? 'Thu nhỏ' : 'Toàn màn hình'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng xem trước"
              className="h-8 w-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sub-Toolbar: Document Switcher + Zoom Controls */}
        <div className="px-4 sm:px-5 py-2 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
            {savedDocs.length > 0 ? (
              savedDocs.map((doc) => {
                const isSelected = doc.id === activeDocId;
                return (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setActiveDocId(doc.id)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                      isSelected
                        ? 'bg-[#005aab] text-white shadow-2xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    <span>{DOC_KIND_LABELS[doc.docKind] || doc.displayName}</span>
                  </button>
                );
              })
            ) : target.record ? (
              <div className="flex items-center gap-1 flex-wrap">
                <span className="text-[11px] text-slate-500 mr-1">Xem trước mẫu:</span>
                {LIVE_KIND_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLiveDocKind(opt.id)}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                      liveDocKind === opt.id
                        ? 'bg-[#005aab] text-white shadow-2xs'
                        : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}

            {currentFileName && (
              <span className="text-[11px] text-slate-500 font-mono truncate max-w-[260px] hidden lg:inline ml-1">
                {currentFileName}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {excludedPageIndices.length > 0 ? (
              <button
                type="button"
                onClick={handleRestoreAllPages}
                className="h-7 px-2 rounded-md bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
                title="Khôi phục lại tất cả các trang đã xóa"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Đã xóa {excludedPageIndices.length} trang · Khôi phục</span>
              </button>
            ) : (
              <span className="hidden md:inline text-[11px] text-slate-400">
                Nhấp đúp vào trang để xóa trang thừa
              </span>
            )}
            {pageCount > 0 && (
              <span className="text-[11px] font-semibold text-slate-600 bg-slate-100 px-2 py-1 rounded-md tabular-nums">
                {pageCount} trang
              </span>
            )}
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
                className="h-7 w-7 inline-flex items-center justify-center text-slate-600 hover:bg-slate-200 cursor-pointer"
                title="Thu nhỏ"
                aria-label="Thu nhỏ"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={recalcFitZoom}
                className="h-7 px-2 text-[11px] font-bold text-slate-700 hover:bg-slate-200 tabular-nums cursor-pointer"
                title="Vừa chiều ngang khung xem"
              >
                {Math.round(zoom * 100)}%
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
                className="h-7 w-7 inline-flex items-center justify-center text-slate-600 hover:bg-slate-200 cursor-pointer"
                title="Phóng to"
                aria-label="Phóng to"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        {/* Document Viewport */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-auto bg-slate-200/80 p-3 sm:p-5 relative"
        >
          <style>{`
            .vnpt-registry-preview-host .docx-wrapper {
              background: transparent !important;
              padding: 0 !important;
              display: flex;
              flex-direction: column;
              align-items: center;
              gap: 16px;
            }
            .vnpt-registry-preview-host section.docx {
              background: #ffffff !important;
              color: #111827 !important;
              box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16) !important;
              border: 1px solid #cbd5e1 !important;
              margin: 0 !important;
              cursor: pointer !important;
              transition: outline-color 0.15s ease;
            }
            .vnpt-registry-preview-host section.docx:hover {
              outline: 2px solid rgba(0, 90, 171, 0.35);
            }
            .vnpt-registry-preview-host section.docx * {
              color: inherit;
            }
          `}</style>

          {loading && (
            <div className="absolute inset-0 bg-slate-200/75 backdrop-blur-[1px] z-10 flex flex-col items-center justify-center gap-2.5">
              <Loader2 className="w-7 h-7 animate-spin text-[#005aab]" />
              <span className="text-xs font-semibold text-slate-700">
                Đang dựng bản xem trước tài liệu Word...
              </span>
            </div>
          )}

          {errorMsg ? (
            <div className="max-w-md mx-auto my-12 p-5 rounded-xl bg-white border border-rose-200 text-center space-y-3 shadow-sm">
              <div className="text-sm font-bold text-rose-700">
                Chưa thể hiển thị bản xem trước
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{errorMsg}</p>
              {target.record && onOpenWordExportForRecord && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenWordExportForRecord(target.record!);
                  }}
                  className="h-8 px-3.5 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSignature className="w-3.5 h-3.5" />
                  <span>Mở trình Xuất Word</span>
                </button>
              )}
            </div>
          ) : (
            <div
              className="mx-auto flex justify-center origin-top transition-transform duration-150"
              style={{
                transform: `scale(${zoom})`,
                transformOrigin: 'top center',
              }}
            >
              <div
                ref={hostRef}
                onDoubleClick={handlePageDoubleClick}
                className="vnpt-registry-preview-host qr-light-frame"
              />
            </div>
          )}
        </div>
      </div>

      <ContractPageActionMenu
        menu={pageContextMenu}
        deletedCount={excludedPageIndices.length}
        onDeletePage={handleDeletePage}
        onRestoreAllPages={handleRestoreAllPages}
        onClose={() => setPageContextMenu(null)}
      />
    </div>
  );
};
