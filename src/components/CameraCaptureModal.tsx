import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  ImagePlus,
  Loader2,
  RefreshCw,
  SwitchCamera,
  Trash2,
  X,
} from 'lucide-react';
import type { OcrSideHint } from '../utils/ocr';

interface CapturedShot {
  id: string;
  file: File;
  url: string;
  sideHint: OcrSideHint;
  badgeLabel: string;
}

type DocPresetMode = 'cccd' | 'gpkd' | 'auto';

interface CameraCaptureModalProps {
  open: boolean;
  title?: string;
  hint?: string;
  maxShots?: number;
  initialGuide?: 'auto' | 'cccd' | 'gpkd';
  onClose: () => void;
  onCapture?: (file: File) => void;
  onCaptureMultiple?: (files: File[], sideHints?: OcrSideHint[]) => void | Promise<void>;
}

const SIDE_HINT_LABELS: Record<OcrSideHint, { short: string; filePrefix: string }> = {
  CCCD_FRONT: { short: 'M.Trước', filePrefix: 'cccd-mat-truoc' },
  CCCD_BACK: { short: 'M.Sau', filePrefix: 'cccd-mat-sau' },
  GPKD_PAGE1: { short: 'GPKD T1', filePrefix: 'gpkd-to-1' },
  GPKD_PAGE2: { short: 'GPKD T2+', filePrefix: 'gpkd-to-sau' },
  AUTO: { short: 'Ảnh', filePrefix: 'chup-anh' },
};

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  open,
  title = 'Chụp ảnh giấy tờ / chứng từ',
  hint = 'Chọn loại giấy tờ để hướng dẫn chụp từng mặt / từng tờ chuẩn xác.',
  maxShots = 10,
  initialGuide = 'cccd',
  onClose,
  onCapture,
  onCaptureMultiple,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const shotsRef = useRef<CapturedShot[]>([]);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [presetMode, setPresetMode] = useState<DocPresetMode>(initialGuide);
  const [activeSide, setActiveSide] = useState<OcrSideHint>(
    initialGuide === 'cccd'
      ? 'CCCD_FRONT'
      : initialGuide === 'gpkd'
        ? 'GPKD_PAGE1'
        : 'AUTO'
  );
  const [starting, setStarting] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [inspectingShotId, setInspectingShotId] = useState<string | null>(null);
  const [flashActive, setFlashActive] = useState(false);

  const allowMultiple = Boolean(onCaptureMultiple) && maxShots > 1;
  const effectiveMaxShots = allowMultiple ? Math.max(1, maxShots) : 1;

  useEffect(() => {
    shotsRef.current = shots;
  }, [shots]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearAllShots = useCallback(() => {
    setShots((prev) => {
      prev.forEach((s) => URL.revokeObjectURL(s.url));
      return [];
    });
    setInspectingShotId(null);
  }, []);

  const startCamera = useCallback(
    async (mode: 'environment' | 'user') => {
      stopStream();
      setCameraError('');

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia
      ) {
        setCameraError(
          'Trình duyệt không hỗ trợ mở camera trực tiếp. Bạn có thể chọn nhiều ảnh từ thư viện.'
        );
        return;
      }

      setStarting(true);
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1440 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch (err) {
        const msg =
          err instanceof DOMException && err.name === 'NotAllowedError'
            ? 'Trình duyệt chưa được cấp quyền Camera. Hãy bật quyền Camera hoặc bấm "Thư viện" để chọn ảnh.'
            : 'Không tìm thấy camera khả dụng trên thiết bị này. Hãy bấm "Thư viện" để chọn nhiều ảnh.';
        setCameraError(msg);
      } finally {
        setStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    if (!open) {
      stopStream();
      clearAllShots();
      setCameraError('');
      setFlashActive(false);
      return;
    }
    setPresetMode(initialGuide);
    setActiveSide(
      initialGuide === 'cccd'
        ? 'CCCD_FRONT'
        : initialGuide === 'gpkd'
          ? 'GPKD_PAGE1'
          : 'AUTO'
    );
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [open, facingMode, initialGuide, startCamera, stopStream, clearAllShots]);

  useEffect(() => {
    return () => {
      shotsRef.current.forEach((s) => URL.revokeObjectURL(s.url));
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (inspectingShotId) {
          setInspectingShotId(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [open, inspectingShotId, onClose]);

  if (!open) return null;

  const handleSelectPreset = (mode: DocPresetMode) => {
    setPresetMode(mode);
    setInspectingShotId(null);
    if (mode === 'cccd') {
      const hasFront = shots.some((s) => s.sideHint === 'CCCD_FRONT');
      const hasBack = shots.some((s) => s.sideHint === 'CCCD_BACK');
      setActiveSide(hasFront && !hasBack ? 'CCCD_BACK' : 'CCCD_FRONT');
    } else if (mode === 'gpkd') {
      const hasPage1 = shots.some((s) => s.sideHint === 'GPKD_PAGE1');
      setActiveSide(hasPage1 ? 'GPKD_PAGE2' : 'GPKD_PAGE1');
    } else {
      setActiveSide('AUTO');
    }
  };

  const submitFiles = (items: Array<{ file: File; sideHint: OcrSideHint }>) => {
    if (items.length === 0) return;
    const filesToSend = items.map((x) => x.file);
    const sideHints = items.map((x) => x.sideHint);
    stopStream();
    clearAllShots();
    onClose();
    if (onCaptureMultiple) {
      void onCaptureMultiple(filesToSend, sideHints);
    } else if (onCapture) {
      filesToSend.forEach((f) => onCapture(f));
    }
  };

  const handleCaptureFrame = () => {
    if (shots.length >= effectiveMaxShots) return;
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const w = Math.max(1, Math.round(video.videoWidth * scale));
    const h = Math.max(1, Math.round(video.videoHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    setFlashActive(true);
    window.setTimeout(() => setFlashActive(false), 140);

    const shotSide = activeSide;
    const sideMeta = SIDE_HINT_LABELS[shotSide];

    ctx.drawImage(video, 0, 0, w, h);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const shotIndex = shotsRef.current.length + 1;
        const file = new File([blob], `${sideMeta.filePrefix}-${Date.now()}-${shotIndex}.jpg`, {
          type: 'image/jpeg',
        });
        const url = URL.createObjectURL(blob);
        const newShot: CapturedShot = {
          id: `shot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          file,
          url,
          sideHint: shotSide,
          badgeLabel: sideMeta.short,
        };

        if (!allowMultiple) {
          setShots((prev) => {
            prev.forEach((s) => URL.revokeObjectURL(s.url));
            return [newShot];
          });
          setInspectingShotId(newShot.id);
          return;
        }

        const nextList =
          shotsRef.current.length >= effectiveMaxShots
            ? shotsRef.current
            : [...shotsRef.current, newShot];

        setShots((prev) => {
          if (prev.length >= effectiveMaxShots) {
            URL.revokeObjectURL(url);
            return prev;
          }
          return [...prev, newShot];
        });

        // Smart guided step advance:
        if (shotSide === 'CCCD_FRONT' && !nextList.some((s) => s.sideHint === 'CCCD_BACK')) {
          setActiveSide('CCCD_BACK');
        } else if (shotSide === 'GPKD_PAGE1') {
          setActiveSide('GPKD_PAGE2');
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const handleRemoveShot = (id: string) => {
    setShots((prev) => {
      const target = prev.find((s) => s.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((s) => s.id !== id);
    });
    if (inspectingShotId === id) {
      setInspectingShotId(null);
    }
  };

  const handleConfirmAll = () => {
    submitFiles(shots.map((s) => ({ file: s.file, sideHint: s.sideHint })));
  };

  const handleGalleryFilesPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (picked.length === 0) return;

    const remaining = Math.max(0, effectiveMaxShots - shots.length);
    const usable = picked.slice(0, allowMultiple ? remaining : 1);
    if (usable.length === 0) return;

    // Infer reasonable side sequence when picking multiple photos in CCCD or GPKD mode
    const inferHintForGallery = (idx: number): OcrSideHint => {
      if (presetMode === 'cccd') {
        const hasFrontAlready = shots.some((s) => s.sideHint === 'CCCD_FRONT');
        if (!hasFrontAlready && idx === 0) return 'CCCD_FRONT';
        return 'CCCD_BACK';
      }
      if (presetMode === 'gpkd') {
        const hasP1Already = shots.some((s) => s.sideHint === 'GPKD_PAGE1');
        if (!hasP1Already && idx === 0) return 'GPKD_PAGE1';
        return 'GPKD_PAGE2';
      }
      return 'AUTO';
    };

    if (cameraError || !allowMultiple) {
      submitFiles(
        usable.map((file, idx) => ({
          file,
          sideHint: inferHintForGallery(idx),
        }))
      );
      return;
    }

    const added: CapturedShot[] = usable.map((file, idx) => {
      const inferredSide = inferHintForGallery(idx);
      return {
        id: `gal_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
        file,
        url: URL.createObjectURL(file),
        sideHint: inferredSide,
        badgeLabel: SIDE_HINT_LABELS[inferredSide].short,
      };
    });
    setShots((prev) => [...prev, ...added]);
  };

  const inspectingShot = inspectingShotId
    ? shots.find((s) => s.id === inspectingShotId) || null
    : null;
  const inspectingIndex = inspectingShot
    ? shots.findIndex((s) => s.id === inspectingShot.id)
    : -1;
  const limitReached = shots.length >= effectiveMaxShots;

  const hasCccdFront = shots.some((s) => s.sideHint === 'CCCD_FRONT');
  const hasCccdBack = shots.some((s) => s.sideHint === 'CCCD_BACK');
  const hasGpkdPage1 = shots.some((s) => s.sideHint === 'GPKD_PAGE1');
  const gpkdPage2Count = shots.filter((s) => s.sideHint === 'GPKD_PAGE2').length;

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 bg-slate-950/85 backdrop-blur-xs z-[140] flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-dialog bg-slate-950 text-slate-100 w-full h-[100dvh] sm:h-[min(88dvh,760px)] sm:max-w-2xl sm:rounded-2xl sm:border sm:border-slate-800 shadow-2xl overflow-hidden flex flex-col"
      >
        {/* Top Compact Studio Header */}
        <div className="px-3.5 py-2 sm:px-4 sm:py-2.5 bg-slate-900/95 border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-400/25 flex items-center justify-center shrink-0">
              <Camera className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-bold text-white truncate">{title}</h3>
              <p className="text-[10.5px] sm:text-[11px] text-slate-400 truncate">{hint}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng khung chụp"
            className="min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] rounded-xl text-slate-300 hover:text-white hover:bg-white/10 inline-flex items-center justify-center cursor-pointer shrink-0 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Smart Document Preset & Step Guide Selector */}
        {!inspectingShot && !cameraError && (
          <div className="px-3 py-2 bg-slate-900/90 border-b border-white/10 space-y-1.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl bg-slate-800/90 border border-white/10 w-full sm:w-auto">
                {(
                  [
                    { id: 'cccd', label: 'CCCD (2 mặt)' },
                    { id: 'gpkd', label: 'GPKD / ĐKKD' },
                    { id: 'auto', label: 'Hóa đơn / Tự do' },
                  ] as const
                ).map((tab) => {
                  const active = presetMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => handleSelectPreset(tab.id)}
                      className={`min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold transition whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-emerald-500 text-slate-950 font-bold shadow-2xs'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {allowMultiple && (
                <span className="hidden sm:inline text-[11px] font-medium text-slate-400 tabular-nums shrink-0">
                  {shots.length}/{effectiveMaxShots} ảnh
                </span>
              )}
            </div>

            {presetMode === 'cccd' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSide('CCCD_FRONT')}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    activeSide === 'CCCD_FRONT'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-800/70 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {hasCccdFront && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  <span>1. Mặt trước (Số, Đ/C)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSide('CCCD_BACK')}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    activeSide === 'CCCD_BACK'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-800/70 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {hasCccdBack && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  <span>2. Mặt sau (Ngày/Nơi cấp)</span>
                </button>
              </div>
            )}

            {presetMode === 'gpkd' && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveSide('GPKD_PAGE1')}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    activeSide === 'GPKD_PAGE1'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-800/70 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {hasGpkdPage1 && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                  <span>Tờ 1 (Tên DN, MST, Đ/C)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveSide('GPKD_PAGE2')}
                  className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                    activeSide === 'GPKD_PAGE2'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                      : 'bg-slate-800/70 border-white/10 text-slate-300 hover:text-white'
                  }`}
                >
                  {gpkdPage2Count > 0 && (
                    <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span>
                    Tờ 2+ (Đại diện, CCCD){gpkdPage2Count > 0 ? ` · ${gpkdPage2Count}` : ''}
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Viewfinder / Preview Stage */}
        <div
          className="relative flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden"
          style={{ containerType: 'size' }}
        >
          {inspectingShot ? (
            <div className="relative w-full h-full flex flex-col items-center justify-center p-3 bg-black">
              <img
                src={inspectingShot.url}
                alt={`Ảnh đã chụp ${inspectingIndex + 1}`}
                className="max-w-full max-h-full object-contain rounded-lg"
              />
              <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                <span className="px-2.5 py-1 rounded-lg bg-slate-900/85 border border-white/15 text-xs font-bold text-white tabular-nums">
                  {inspectingShot.badgeLabel} · #{inspectingIndex + 1}/{shots.length}
                </span>
                <div className="flex items-center gap-1.5 pointer-events-auto">
                  <button
                    type="button"
                    onClick={() => handleRemoveShot(inspectingShot.id)}
                    className="min-h-[40px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa ảnh</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectingShotId(null)}
                    className="min-h-[40px] px-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-white border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>Chụp tiếp</span>
                  </button>
                </div>
              </div>
            </div>
          ) : cameraError ? (
            <div className="p-6 text-center space-y-3.5 max-w-sm">
              <Camera className="w-11 h-11 text-slate-400 mx-auto" />
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{cameraError}</p>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => void startCamera(facingMode)}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-white border border-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Thử mở lại</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>Chọn từ thư viện</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                className="absolute inset-0 w-full h-full object-contain"
              />

              {starting && (
                <div className="absolute inset-0 bg-slate-950/75 flex flex-col items-center justify-center gap-2.5 text-white text-xs z-10">
                  <Loader2 className="w-7 h-7 animate-spin text-emerald-400" />
                  <span>Đang khởi động Camera...</span>
                </div>
              )}

              {/* Shutter flash overlay */}
              {flashActive && (
                <div className="pointer-events-none absolute inset-0 bg-white/75 transition-opacity duration-150 z-20" />
              )}

              {/* CCCD Front Schematic Overlay */}
              {!starting && activeSide === 'CCCD_FRONT' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                  <div
                    className="relative border border-white/45 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.44)]"
                    style={{
                      width: 'min(90cqw, 128cqh, 400px)',
                      aspectRatio: '1.585 / 1',
                    }}
                  >
                    <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-emerald-400 rounded-tl-lg" />
                    <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-emerald-400 rounded-tr-lg" />
                    <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-emerald-400 rounded-bl-lg" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-emerald-400 rounded-br-lg" />

                    {/* Schematic card guide: left portrait + right ID/address zone */}
                    <div className="absolute left-[6%] top-[30%] w-[24%] h-[54%] border border-dashed border-emerald-300/45 rounded-md flex items-center justify-center">
                      <span className="text-[9px] text-emerald-200/70 font-medium">Ảnh thẻ</span>
                    </div>
                    <div className="absolute left-[34%] right-[6%] top-[24%] h-[13%] border-b border-dashed border-white/25" />
                    <div className="absolute left-[34%] right-[6%] bottom-[13%] h-[22%] border border-dashed border-white/20 rounded" />

                    <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-md bg-slate-950/85 border border-white/10 text-[10.5px] font-semibold text-emerald-300 whitespace-nowrap">
                      Mặt trước CCCD · Đọc Số CCCD, Họ tên &amp; Địa chỉ
                    </span>
                  </div>
                </div>
              )}

              {/* CCCD Back Schematic Overlay */}
              {!starting && activeSide === 'CCCD_BACK' && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                  <div
                    className="relative border border-white/45 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.44)]"
                    style={{
                      width: 'min(90cqw, 128cqh, 400px)',
                      aspectRatio: '1.585 / 1',
                    }}
                  >
                    <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-sky-400 rounded-tl-lg" />
                    <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-sky-400 rounded-tr-lg" />
                    <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-sky-400 rounded-bl-lg" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-sky-400 rounded-br-lg" />

                    {/* Schematic card guide: chip/QR + issue date/place + bottom MRZ zone */}
                    <div className="absolute left-[7%] top-[12%] w-[24%] h-[28%] border border-dashed border-sky-300/45 rounded-md flex items-center justify-center">
                      <span className="text-[9px] text-sky-200/75 font-medium">Chip / QR</span>
                    </div>
                    <div className="absolute left-[7%] right-[7%] top-[46%] h-[18%] border border-dashed border-white/25 rounded flex items-center px-2">
                      <span className="text-[9px] text-white/60">Ngày cấp · Cơ quan cấp</span>
                    </div>
                    <div className="absolute left-[7%] right-[7%] bottom-[10%] h-[20%] border-t border-dashed border-white/25" />

                    <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-md bg-slate-950/85 border border-white/10 text-[10.5px] font-semibold text-sky-300 whitespace-nowrap">
                      Mặt sau CCCD · Đọc Ngày cấp &amp; Nơi cấp
                    </span>
                  </div>
                </div>
              )}

              {/* GPKD Page 1 & Page 2+ Portrait A4 Overlay */}
              {!starting && (activeSide === 'GPKD_PAGE1' || activeSide === 'GPKD_PAGE2') && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                  <div
                    className="relative border border-white/45 rounded-xl shadow-[0_0_0_9999px_rgba(2,6,23,0.44)]"
                    style={{
                      height: 'min(82cqh, 112cqw, 450px)',
                      aspectRatio: '3 / 4',
                    }}
                  >
                    <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-[3px] border-l-[3px] border-emerald-400 rounded-tl-lg" />
                    <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-[3px] border-r-[3px] border-emerald-400 rounded-tr-lg" />
                    <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-[3px] border-l-[3px] border-emerald-400 rounded-bl-lg" />
                    <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-[3px] border-r-[3px] border-emerald-400 rounded-br-lg" />

                    {activeSide === 'GPKD_PAGE1' ? (
                      <>
                        <div className="absolute left-[8%] right-[8%] top-[18%] h-[11%] border border-dashed border-emerald-300/40 rounded flex items-center justify-center">
                          <span className="text-[9px] text-emerald-200/75">Mã số DN / MST</span>
                        </div>
                        <div className="absolute left-[8%] right-[8%] top-[33%] h-[32%] border border-dashed border-white/25 rounded flex items-center justify-center">
                          <span className="text-[9px] text-white/65">1. Tên công ty · 2. Trụ sở</span>
                        </div>
                      </>
                    ) : (
                      <div className="absolute left-[8%] right-[8%] top-[24%] h-[38%] border border-dashed border-sky-300/40 rounded flex items-center justify-center">
                        <span className="text-[9px] text-sky-200/75">
                          Người đại diện · Số &amp; Ngày cấp CCCD
                        </span>
                      </div>
                    )}

                    <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-md bg-slate-950/85 border border-white/10 text-[10.5px] font-semibold text-emerald-300 whitespace-nowrap">
                      {activeSide === 'GPKD_PAGE1'
                        ? 'GPKD Tờ 1 · Tên DN, MST & Địa chỉ'
                        : 'GPKD Tờ 2+ · Người đại diện & CCCD'}
                    </span>
                  </div>
                </div>
              )}

              {/* Free / Invoice Auto Frame */}
              {!starting && activeSide === 'AUTO' && (
                <div className="pointer-events-none absolute inset-4 sm:inset-6 border border-white/25 rounded-xl z-10">
                  <span className="absolute -top-0.5 -left-0.5 w-5 h-5 border-t-2 border-l-2 border-emerald-400 rounded-tl-md" />
                  <span className="absolute -top-0.5 -right-0.5 w-5 h-5 border-t-2 border-r-2 border-emerald-400 rounded-tr-md" />
                  <span className="absolute -bottom-0.5 -left-0.5 w-5 h-5 border-b-2 border-l-2 border-emerald-400 rounded-bl-md" />
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 border-b-2 border-r-2 border-emerald-400 rounded-br-md" />
                </div>
              )}

              {limitReached && (
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-xl bg-amber-500/95 text-slate-950 text-[11px] font-bold shadow-lg whitespace-nowrap z-20">
                  Đã đủ tối đa {effectiveMaxShots} ảnh — hãy bấm Xong
                </div>
              )}
            </>
          )}
        </div>

        {/* Captured Multi-Shot Filmstrip with Side Badges */}
        {shots.length > 0 && (
          <div className="px-3 py-2 bg-slate-900/95 border-t border-white/10 flex items-center gap-2.5 overflow-x-auto no-scrollbar shrink-0">
            {shots.map((shot, idx) => {
              const isSelected = inspectingShotId === shot.id;
              return (
                <div
                  key={shot.id}
                  className={`relative w-14 h-14 rounded-xl overflow-hidden shrink-0 border-2 transition ${
                    isSelected ? 'border-emerald-400' : 'border-white/20'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setInspectingShotId(isSelected ? null : shot.id)}
                    className="w-full h-full block cursor-pointer"
                    title={`Xem ${shot.badgeLabel} (#${idx + 1})`}
                  >
                    <img
                      src={shot.url}
                      alt={`${shot.badgeLabel} ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                  <span className="pointer-events-none absolute bottom-0 inset-x-0 px-1 py-0.5 bg-slate-950/85 text-[9px] font-bold text-white text-center truncate">
                    {shot.badgeLabel}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRemoveShot(shot.id)}
                    aria-label={`Xóa ${shot.badgeLabel} ${idx + 1}`}
                    className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-slate-950/85 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
            {allowMultiple && !limitReached && inspectingShot && (
              <button
                type="button"
                onClick={() => setInspectingShotId(null)}
                className="w-14 h-14 rounded-xl border border-dashed border-emerald-400/50 bg-emerald-500/10 text-emerald-300 flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold shrink-0 cursor-pointer hover:bg-emerald-500/20"
              >
                <Camera className="w-4 h-4" />
                <span>Chụp tiếp</span>
              </button>
            )}
          </div>
        )}

        <input
          ref={galleryInputRef}
          type="file"
          accept="image/*"
          multiple={allowMultiple}
          onChange={handleGalleryFilesPicked}
          className="hidden"
        />

        {/* Bottom Thumb-Zone Camera Control Bar */}
        <div className="px-3.5 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] bg-slate-900 border-t border-white/10 grid grid-cols-[1fr_auto_1fr] items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5 justify-start min-w-0">
            <button
              type="button"
              disabled={limitReached && !cameraError}
              onClick={() => galleryInputRef.current?.click()}
              className="min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              title="Chọn 1 hoặc nhiều ảnh từ thư viện máy"
            >
              <ImagePlus className="w-4 h-4 text-sky-400 shrink-0" />
              <span className="hidden min-[380px]:inline">Thư viện</span>
            </button>

            <button
              type="button"
              disabled={starting || Boolean(cameraError)}
              onClick={() =>
                setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
              }
              title="Đổi camera trước / sau"
              aria-label="Đổi camera trước / sau"
              className="min-h-[44px] min-w-[44px] rounded-xl bg-white/10 hover:bg-white/15 text-slate-100 border border-white/15 inline-flex items-center justify-center cursor-pointer disabled:opacity-40 shrink-0"
            >
              <SwitchCamera className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center justify-center">
            {inspectingShot ? (
              <button
                type="button"
                onClick={() => setInspectingShotId(null)}
                className="min-h-[44px] px-4 rounded-xl bg-white/15 hover:bg-white/20 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>Chụp tiếp</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={starting || Boolean(cameraError) || limitReached}
                onClick={handleCaptureFrame}
                aria-label="Chụp ảnh"
                className="w-16 h-16 rounded-full bg-white p-1 shadow-lg active:scale-95 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center"
              >
                <span className="w-full h-full rounded-full border-2 border-slate-900 bg-white flex items-center justify-center text-slate-900">
                  <Camera className="w-6 h-6" />
                </span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-end min-w-0">
            {shots.length > 0 ? (
              <button
                type="button"
                onClick={handleConfirmAll}
                className="min-h-[44px] px-3.5 sm:px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-md whitespace-nowrap"
              >
                <Check className="w-4 h-4 shrink-0" />
                <span>Xong ({shots.length})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 border border-white/10 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                Đóng
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
