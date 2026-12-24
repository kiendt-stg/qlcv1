import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Flashlight,
  ImageUp,
  Loader2,
  QrCode,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import {
  ParsedQrResult,
  decodeQrFromCanvas,
  decodeQrFromImageFile,
  parseVnQrPayload,
} from '../utils/qrScanner';

interface QrMultiScanModalProps {
  open: boolean;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onDecoded: (result: ParsedQrResult) => void;
}

export const QrMultiScanModal: React.FC<QrMultiScanModalProps> = ({
  open,
  title = 'Quét QR Đa Năng (Không tốn AI)',
  subtitle = 'Đưa camera vào mã QR trên CCCD gắn chip, Hóa đơn điện tử, GPKD hoặc mã vạch USB Token',
  onClose,
  onDecoded,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const scanningLockRef = useRef(false);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [decodingFile, setDecodingFile] = useState(false);
  const [detected, setDetected] = useState<ParsedQrResult | null>(null);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraReady(false);
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  const handleQrHit = useCallback(
    (raw: string, format?: string) => {
      const parsed = parseVnQrPayload(raw, format);
      setDetected(parsed);
      stopCamera();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(60);
        }
      } catch {
        // ignore
      }
    },
    [stopCamera]
  );

  const startCamera = useCallback(async () => {
    stopCamera();
    setCameraError('');
    setDetected(null);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraError(
        'Trình duyệt chưa hỗ trợ mở camera trực tiếp. Anh có thể chọn ảnh chụp chứa mã QR bên dưới.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0];
      if (track && typeof track.getCapabilities === 'function') {
        const caps = track.getCapabilities() as { torch?: boolean };
        setTorchSupported(Boolean(caps?.torch));
      }

      const video = videoRef.current;
      if (video) {
        video.srcObject = stream;
        await video.play();
        setCameraReady(true);

        // Scan at ~7 fps for fast, battery-friendly detection
        scanTimerRef.current = window.setInterval(async () => {
          if (scanningLockRef.current || !videoRef.current || !canvasRef.current) return;
          const v = videoRef.current;
          if (v.readyState < 2 || v.videoWidth <= 0 || v.videoHeight <= 0) return;

          scanningLockRef.current = true;
          try {
            const c = canvasRef.current;
            const maxW = 960;
            const ratio = Math.min(1, maxW / v.videoWidth);
            c.width = Math.round(v.videoWidth * ratio);
            c.height = Math.round(v.videoHeight * ratio);
            const ctx = c.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, c.width, c.height);
              const decoded = await decodeQrFromCanvas(c);
              if (decoded?.raw) {
                handleQrHit(decoded.raw, decoded.format);
              }
            }
          } finally {
            scanningLockRef.current = false;
          }
        }, 140);
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error && /denied|permission|NotAllowed/i.test(err.message)
          ? 'Chưa có quyền truy cập Camera. Vui lòng cấp quyền Camera hoặc bấm "Chọn ảnh QR" bên dưới.'
          : 'Không mở được camera lúc này. Anh có thể bấm "Chọn ảnh QR" để đọc ngay từ ảnh chụp.';
      setCameraError(msg);
    }
  }, [facingMode, handleQrHit, stopCamera]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setDetected(null);
      setCameraError('');
      return;
    }
    void startCamera();
    return () => {
      stopCamera();
    };
  }, [open, startCamera, stopCamera]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    const next = !torchOn;
    try {
      await track.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore if unsupported
    }
  };

  const handlePickImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setDecodingFile(true);
    setCameraError('');
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded?.raw) {
        setCameraError(
          'Không tìm thấy mã QR rõ nét trong ảnh này. Hãy chụp gần mã QR hơn hoặc đảm bảo ảnh không bị mờ.'
        );
      } else {
        handleQrHit(decoded.raw, decoded.format);
      }
    } catch {
      setCameraError('Không thể đọc ảnh này. Vui lòng thử ảnh khác.');
    } finally {
      setDecodingFile(false);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[110] bg-slate-950/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="bg-white rounded-none sm:rounded-2xl shadow-2xl w-full max-w-lg h-[100dvh] sm:h-auto sm:max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2.5 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#005aab] text-white flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold text-slate-900 truncate">{title}</h3>
              <p className="text-[11px] text-slate-500 truncate">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng máy quét QR"
            className="w-9 h-9 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Supported Types Strip */}
        <div className="shrink-0 px-4 py-2 bg-slate-50 border-b border-slate-200 flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px] font-semibold text-slate-600">
          <span className="px-2 py-0.5 rounded-md bg-blue-50 text-[#005aab] border border-blue-200 shrink-0">
            CCCD gắn chip
          </span>
          <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
            Hóa đơn điện tử
          </span>
          <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 shrink-0">
            GPKD / MST
          </span>
          <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 shrink-0">
            Serial Token
          </span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-950 sm:bg-white flex flex-col justify-center">
          {detected ? (
            <div className="bg-white rounded-2xl border-2 border-emerald-500 p-4 space-y-3 shadow-sm">
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="w-5 h-5 shrink-0" />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-600">
                    Đọc mã thành công · 0 lượt AI
                  </div>
                  <div className="text-sm font-extrabold text-slate-900">
                    {detected.kindLabel}
                  </div>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1 text-xs text-slate-800">
                {detected.summaryLines.map((line, i) => (
                  <div key={i} className="leading-snug break-words">
                    {line}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => void startCamera()}
                  className="h-10 px-3 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Quét lại</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDecoded(detected);
                    onClose();
                  }}
                  className="h-10 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Điền vào biểu mẫu</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="relative w-full aspect-[4/3] sm:aspect-[16/10] rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 flex items-center justify-center">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
                <canvas ref={canvasRef} className="hidden" />

                {/* Aiming Reticle Overlay */}
                {cameraReady && (
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="w-52 h-52 sm:w-48 sm:h-48 relative">
                      <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-emerald-400 rounded-tl-lg" />
                      <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-emerald-400 rounded-tr-lg" />
                      <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-emerald-400 rounded-bl-lg" />
                      <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-emerald-400 rounded-br-lg" />
                      <div className="absolute left-3 right-3 top-1/2 h-0.5 bg-emerald-400/80 shadow-[0_0_8px_#34d399]" />
                    </div>
                  </div>
                )}

                {!cameraReady && !cameraError && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/90 text-xs">
                    <Loader2 className="w-6 h-6 animate-spin text-emerald-400" />
                    <span>Đang khởi động camera quét QR...</span>
                  </div>
                )}

                {cameraError && (
                  <div className="absolute inset-0 p-5 flex flex-col items-center justify-center text-center gap-2 bg-slate-900/95 text-slate-200 text-xs">
                    <Camera className="w-7 h-7 text-amber-400" />
                    <p className="leading-relaxed max-w-xs">{cameraError}</p>
                  </div>
                )}

                {/* Camera Quick Controls Overlay */}
                {cameraReady && (
                  <div className="absolute bottom-2.5 right-2.5 flex items-center gap-1.5">
                    {torchSupported && (
                      <button
                        type="button"
                        onClick={() => void toggleTorch()}
                        className={`h-9 px-2.5 rounded-lg text-xs font-bold inline-flex items-center gap-1 cursor-pointer ${
                          torchOn
                            ? 'bg-amber-400 text-slate-950'
                            : 'bg-slate-900/75 text-white border border-white/20'
                        }`}
                      >
                        <Flashlight className="w-3.5 h-3.5" />
                        <span>Đèn</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))
                      }
                      title="Đổi camera trước/sau"
                      className="h-9 px-2.5 rounded-lg bg-slate-900/75 text-white border border-white/20 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <SwitchCamera className="w-3.5 h-3.5" />
                      <span>Đổi cam</span>
                    </button>
                  </div>
                )}
              </div>

              <p className="text-[11.5px] text-center text-slate-300 sm:text-slate-500 leading-relaxed">
                Giữ mã QR nằm gọn trong khung xanh, cách camera khoảng 10–15 cm. Nếu khách gửi ảnh qua Zalo, bấm <strong>Chọn ảnh QR</strong> bên dưới.
              </p>
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="shrink-0 px-4 py-3 pb-safe border-t border-slate-200 bg-white flex items-center justify-between gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handlePickImageFile(e)}
            className="hidden"
          />
          <button
            type="button"
            disabled={decodingFile}
            onClick={() => fileInputRef.current?.click()}
            className="h-10 px-3.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-[#005aab] border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {decodingFile ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ImageUp className="w-4 h-4" />
            )}
            <span>{decodingFile ? 'Đang đọc QR...' : 'Chọn ảnh QR từ máy'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="h-10 px-4 rounded-xl bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
