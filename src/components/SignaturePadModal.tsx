import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, Trash2, Upload, X } from 'lucide-react';
import { exportTrimmedSignatureCanvas, processSignatureImageFile } from '../utils/signatureImage';

interface SignaturePadModalProps {
  open: boolean;
  targetDisplayName: string;
  currentSignatureDataUrl?: string;
  isCurrentlySigned?: boolean;
  onClose: () => void;
  onSaveSignature: (dataUrl: string, signNow: boolean) => Promise<void>;
  onDeleteSignature?: () => Promise<void>;
}

export const SignaturePadModal: React.FC<SignaturePadModalProps> = ({
  open,
  targetDisplayName,
  currentSignatureDataUrl,
  isCurrentlySigned,
  onClose,
  onSaveSignature,
  onDeleteSignature,
}) => {
  const [mode, setMode] = useState<'upload' | 'draw'>('upload');
  const [removeLightBg, setRemoveLightBg] = useState(true);
  const [previewDataUrl, setPreviewDataUrl] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [inkColor, setInkColor] = useState<'#0f172a' | '#00468c'>('#00468c');
  const [hasDrawnStrokes, setHasDrawnStrokes] = useState(false);
  const [lastUploadedFile, setLastUploadedFile] = useState<File | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    setPreviewDataUrl(currentSignatureDataUrl || '');
    setErrorMsg('');
    setHasDrawnStrokes(false);
    setLastUploadedFile(null);
    setMode('upload');
  }, [open, currentSignatureDataUrl]);

  useEffect(() => {
    if (!open || mode !== 'draw') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStrokes(false);
  }, [open, mode]);

  if (!open) return null;

  const handleFileSelected = async (file: File | undefined | null, cleanBg = removeLightBg) => {
    if (!file) return;
    setErrorMsg('');
    try {
      const processed = await processSignatureImageFile(file, { removeLightBg: cleanBg });
      setLastUploadedFile(file);
      setPreviewDataUrl(processed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xử lý ảnh chữ ký.');
    }
  };

  const handleToggleRemoveLightBg = async (checked: boolean) => {
    setRemoveLightBg(checked);
    if (lastUploadedFile) {
      await handleFileSelected(lastUploadedFile, checked);
    }
  };

  const getCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const pt = getCanvasPoint(e);
    isDrawingRef.current = true;
    lastPointRef.current = pt;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = inkColor;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
      setHasDrawnStrokes(true);
      setErrorMsg('');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    const canvas = canvasRef.current;
    const prev = lastPointRef.current;
    if (!canvas || !prev) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const pt = getCanvasPoint(e);
    ctx.strokeStyle = inkColor;
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  };

  const handleClearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawnStrokes(false);
    setErrorMsg('');
  };

  const resolveActiveSignatureDataUrl = (): string => {
    if (mode === 'draw') {
      const canvas = canvasRef.current;
      if (!canvas || !hasDrawnStrokes) return '';
      return exportTrimmedSignatureCanvas(canvas);
    }
    return previewDataUrl.trim();
  };

  const handleCommit = async (signNow: boolean) => {
    const dataUrl = resolveActiveSignatureDataUrl();
    if (!dataUrl) {
      setErrorMsg(
        mode === 'draw'
          ? 'Vui lòng ký trực tiếp lên khung trước khi lưu.'
          : 'Vui lòng chọn tải ảnh chữ ký lên trước khi lưu.'
      );
      return;
    }
    setSaving(true);
    setErrorMsg('');
    try {
      await onSaveSignature(dataUrl, signNow);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể lưu chữ ký.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    if (!onDeleteSignature) return;
    setSaving(true);
    try {
      await onDeleteSignature();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[98] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full p-5 sm:p-6 border border-slate-200 my-auto">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <PenTool className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Chữ Ký Người Lập Phiếu
              </h3>
              <p className="text-xs text-slate-500">
                Người lập phiếu: <strong className="text-slate-700">{targetDisplayName}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 flex items-center gap-2 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('upload');
              setErrorMsg('');
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'upload'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Tải ảnh chữ ký lên</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('draw');
              setErrorMsg('');
            }}
            className={`flex-1 py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer ${
              mode === 'draw'
                ? 'bg-white text-blue-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Ký tay trực tiếp</span>
          </button>
        </div>

        {mode === 'upload' ? (
          <div className="mt-4 space-y-3">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/*"
              className="hidden"
              onChange={(e) => {
                void handleFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 p-4 text-center">
              {previewDataUrl ? (
                <div className="space-y-3">
                  <div
                    className="mx-auto max-w-[280px] h-24 rounded-lg border border-slate-200 bg-white flex items-center justify-center p-2 overflow-hidden"
                    style={{
                      backgroundImage:
                        'radial-gradient(#e2e8f0 1px, transparent 1px)',
                      backgroundSize: '10px 10px',
                    }}
                  >
                    <img
                      src={previewDataUrl}
                      alt="Xem trước chữ ký"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <span>Chọn ảnh khác</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-3 space-y-2">
                  <p className="text-xs text-slate-600">
                    Chọn file ảnh chữ ký (PNG nền trong suốt hoặc ảnh chụp chữ ký trên giấy trắng).
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    <span>Add chữ ký lên</span>
                  </button>
                </div>
              )}
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={removeLightBg}
                onChange={(e) => void handleToggleRemoveLightBg(e.target.checked)}
                className="rounded border-slate-300 text-blue-600"
              />
              <span>Tự động tách nền trắng giấy để chữ ký in đẹp trên phiếu lương</span>
            </label>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-600">Mực ký:</span>
                <button
                  type="button"
                  onClick={() => setInkColor('#00468c')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    inkColor === '#00468c'
                      ? 'bg-blue-50 border-blue-500 text-blue-800'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Xanh mực
                </button>
                <button
                  type="button"
                  onClick={() => setInkColor('#0f172a')}
                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer ${
                    inkColor === '#0f172a'
                      ? 'bg-slate-100 border-slate-700 text-slate-900'
                      : 'bg-white border-slate-200 text-slate-600'
                  }`}
                >
                  Đen
                </button>
              </div>
              <button
                type="button"
                onClick={handleClearCanvas}
                className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
                <span>Viết lại</span>
              </button>
            </div>

            <div className="rounded-xl border border-slate-300 bg-white overflow-hidden">
              <canvas
                ref={canvasRef}
                width={560}
                height={180}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="w-full h-40 touch-none cursor-crosshair block bg-white"
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Dùng chuột hoặc cảm ứng để ký vào khung trắng phía trên.
            </p>
          </div>
        )}

        {errorMsg && (
          <div className="mt-3 px-3 py-2 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            {errorMsg}
          </div>
        )}

        <div className="mt-5 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div>
            {currentSignatureDataUrl && onDeleteSignature && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleRemove()}
                className="px-3 py-2 rounded-xl bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa chữ ký</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCommit(Boolean(isCurrentlySigned))}
              className="px-3.5 py-2 rounded-xl bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
            >
              Lưu chữ ký
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleCommit(true)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{saving ? 'Đang lưu...' : 'Lưu & Ký vào phiếu'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
