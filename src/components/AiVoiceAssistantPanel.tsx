import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Download,
  FileAudio,
  Loader2,
  Mic,
  MicOff,
  Pause,
  Play,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { ContractRecord, ToastType } from '../types';
import { computeRecordMetrics, formatPeriodLabel, formatVND } from '../utils/formatters';
import { buildAiAnalyticsContext } from '../utils/aiWorkspaceTools';
import {
  requestAiTtsBriefing,
  requestAiVoiceTranscribe,
} from '../utils/aiMultimodalApi';

interface AiVoiceAssistantPanelProps {
  records: ContractRecord[];
  selectedPeriod: string;
  monthlyTarget: number;
  senderName: string;
  onSendTranscriptToZalo: (transcript: string, autoParse: boolean) => void;
  showToast: (msg: string, type?: ToastType) => void;
}

const VOICE_OPTIONS: Array<{ id: 'Kore' | 'Puck' | 'Zephyr' | 'Fenrir'; label: string }> = [
  { id: 'Kore', label: 'Giọng Nữ truyền cảm (Kore)' },
  { id: 'Puck', label: 'Giọng Nam năng động (Puck)' },
  { id: 'Zephyr', label: 'Giọng Nữ nhẹ nhàng (Zephyr)' },
  { id: 'Fenrir', label: 'Giọng Nam trầm ấm (Fenrir)' },
];

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp âm thanh.'));
    reader.readAsDataURL(blob);
  });
}

export const AiVoiceAssistantPanel: React.FC<AiVoiceAssistantPanelProps> = ({
  records,
  selectedPeriod,
  monthlyTarget,
  senderName,
  onSendTranscriptToZalo,
  showToast,
}) => {
  const [mobileMode, setMobileMode] = useState<'dictate' | 'briefing'>('dictate');

  // Recording / STT states
  const [recording, setRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const audioFileInputRef = useRef<HTMLInputElement | null>(null);

  // Briefing / TTS states
  const [selectedVoice, setSelectedVoice] = useState<'Kore' | 'Puck' | 'Zephyr' | 'Fenrir'>('Kore');
  const [synthesizing, setSynthesizing] = useState(false);
  const [briefScript, setBriefScript] = useState('');
  const [audioDataUrl, setAudioDataUrl] = useState('');
  const [isPlaying, setIsPlaying] = useState(false);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  const liveSnapshot = useMemo(
    () => buildAiAnalyticsContext({ records, selectedPeriod, monthlyTarget }),
    [records, selectedPeriod, monthlyTarget]
  );

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const runTranscribeBlob = async (blob: Blob) => {
    setTranscribing(true);
    try {
      const dataUrl = await blobToDataUrl(blob);
      const res = await requestAiVoiceTranscribe({
        audioDataUrl: dataUrl,
        mimeType: blob.type || 'audio/webm',
      });
      setTranscript(res.transcript);
      showToast('Đã chuyển giọng nói thành văn bản tiếng Việt!', 'success');
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể nhận diện giọng nói.', 'error');
    } finally {
      setTranscribing(false);
    }
  };

  const handleToggleRecording = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      if (timerRef.current) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast(
        'Trình duyệt không hỗ trợ ghi âm trực tiếp. Bạn có thể tải tệp âm thanh (.mp3/.m4a/.wav) lên để AI đọc.',
        'warning'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      audioChunksRef.current = [];
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        if (blob.size > 0) {
          void runTranscribeBlob(blob);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecordSeconds(0);
      setRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordSeconds((s) => s + 1);
      }, 1000);
    } catch {
      showToast(
        'Chưa được cấp quyền Micro. Vui lòng cho phép truy cập Micro hoặc tải tệp ghi âm lên.',
        'warning'
      );
    }
  };

  const handleUploadAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 15 * 1024 * 1024) {
      showToast('Tệp âm thanh vượt quá giới hạn 15MB.', 'warning');
      return;
    }
    await runTranscribeBlob(file);
  };

  const handleGenerateBriefingAudio = async (useCustomScript = false) => {
    if (synthesizing) return;
    setSynthesizing(true);
    try {
      let periodBilledCount = 0;
      let periodUnbilledCount = 0;
      let allUnbilledCount = 0;
      let allUnpaidCount = 0;
      records.forEach((rec) => {
        const m = computeRecordMetrics(rec, selectedPeriod);
        if (m.hasInvoiceDate) {
          if (selectedPeriod === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT') {
            periodBilledCount += 1;
          }
          if (!m.isPaid) allUnpaidCount += 1;
        } else {
          allUnbilledCount += 1;
          if (selectedPeriod === 'ALL' || m.periodRole === 'CURRENT_MONTH_CONTRACT') {
            periodUnbilledCount += 1;
          }
        }
      });

      const urgentItems: string[] = [];
      if (allUnbilledCount > 0) {
        urgentItems.push(
          `${allUnbilledCount} hồ sơ chưa xuất hóa đơn cần theo dõi hoàn tất`
        );
      }
      if (allUnpaidCount > 0) {
        urgentItems.push(
          `${allUnpaidCount} hợp đồng đã xuất hóa đơn còn công nợ ${formatVND(
            liveSnapshot.allTimeKpi.unpaidAmount
          )}`
        );
      }
      if (liveSnapshot.expiringRenewals.length > 0) {
        urgentItems.push(`${liveSnapshot.expiringRenewals.length} hợp đồng sắp hết hạn cần tái ký`);
      }

      const res = await requestAiTtsBriefing({
        customScript: useCustomScript ? briefScript : undefined,
        voice: selectedVoice,
        senderName,
        contextSummary: {
          periodLabel: formatPeriodLabel(liveSnapshot.currentPeriod),
          billedContractCount: periodBilledCount,
          unbilledContractCount: periodUnbilledCount,
          totalRevenuePreTax: liveSnapshot.currentPeriodKpi.totalFeePreTax,
          totalRevenueAfterTax: liveSnapshot.currentPeriodKpi.totalFeeAfterTax,
          unpaidDebt: liveSnapshot.allTimeKpi.unpaidAmount,
          unpaidCount: allUnpaidCount,
          monthlyTarget,
          targetProgressPct: liveSnapshot.targetProgressPct,
          expiringCount: liveSnapshot.expiringRenewals.length,
          topUrgentItems: urgentItems,
        },
      });

      setBriefScript(res.scriptText);
      const nextUrl = `data:${res.mimeType || 'audio/wav'};base64,${res.audioBase64}`;
      setAudioDataUrl(nextUrl);
      showToast('Đã tạo xong bản tin giọng nói KPI & Công nợ!', 'success');

      window.setTimeout(() => {
        if (audioPlayerRef.current) {
          audioPlayerRef.current.currentTime = 0;
          void audioPlayerRef.current.play().catch(() => {
            // Browser autoplay policy may require click
          });
        }
      }, 80);
    } catch (err: unknown) {
      showToast(
        err instanceof Error ? err.message : 'Không thể tạo bản tin giọng nói AI.',
        'error'
      );
    } finally {
      setSynthesizing(false);
    }
  };

  const handleDownloadWav = () => {
    if (!audioDataUrl) return;
    const a = document.createElement('a');
    a.href = audioDataUrl;
    a.download = `BanTin_KPI_VNPT_${liveSnapshot.currentPeriod}.wav`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const formatTimer = (sec: number) => {
    const mm = String(Math.floor(sec / 60)).padStart(2, '0');
    const ss = String(sec % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  return (
    <div className="p-3 sm:p-5 space-y-3.5 flex-1 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-bold text-slate-900">Trợ lý Giọng nói AI</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Đọc nhanh thông tin để tạo hợp đồng hoặc nghe bản tin KPI &amp; công nợ trong ngày.
          </p>
        </div>

        {/* Clean 2-tab switcher on Mobile / Tablet */}
        <div className="grid grid-cols-2 lg:hidden p-0.5 rounded-lg bg-slate-100 border border-slate-200 w-full sm:w-auto">
          <button
            type="button"
            onClick={() => setMobileMode('dictate')}
            className={`h-9 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
              mobileMode === 'dictate'
                ? 'bg-white text-[#005aab] shadow-2xs'
                : 'text-slate-600'
            }`}
          >
            Ghi âm tạo đơn
          </button>
          <button
            type="button"
            onClick={() => setMobileMode('briefing')}
            className={`h-9 px-3 rounded-md text-xs font-semibold transition cursor-pointer ${
              mobileMode === 'briefing'
                ? 'bg-white text-[#005aab] shadow-2xs'
                : 'text-slate-600'
            }`}
          >
            Nghe bản tin KPI
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 flex-1">
        {/* Left: Voice Dictation -> Auto Fill Intake (6 cols) */}
        <div
          className={`lg:col-span-6 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 flex-col gap-3.5 ${
            mobileMode === 'dictate' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
            <div>
              <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Mic className="w-4 h-4 text-[#005aab]" />
                <span>1. Ghi âm giọng nói → Tự điền đơn hàng</span>
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Đọc tên công ty, MST, dịch vụ VNPT, phí trước thuế — AI chuyển chữ chính xác
              </p>
            </div>
            <button
              type="button"
              onClick={() => audioFileInputRef.current?.click()}
              disabled={transcribing || recording}
              className="h-8 px-2.5 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <FileAudio className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Tải file âm thanh</span>
            </button>
            <input
              ref={audioFileInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => void handleUploadAudioFile(e)}
              className="hidden"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4 flex flex-col items-center justify-center gap-3 text-center">
            <button
              type="button"
              disabled={transcribing}
              onClick={() => void handleToggleRecording()}
              className={`w-16 h-16 rounded-full flex items-center justify-center shadow-md transition cursor-pointer disabled:opacity-60 ${
                recording
                  ? 'bg-rose-600 hover:bg-rose-700 text-white ring-4 ring-rose-200'
                  : 'bg-[#005aab] hover:bg-[#00488a] text-white'
              }`}
              aria-label={recording ? 'Dừng ghi âm' : 'Bắt đầu ghi âm'}
            >
              {transcribing ? (
                <Loader2 className="w-7 h-7 animate-spin" />
              ) : recording ? (
                <MicOff className="w-7 h-7" />
              ) : (
                <Mic className="w-7 h-7" />
              )}
            </button>

            <div>
              <div className="text-xs font-bold text-slate-900">
                {transcribing
                  ? 'AI đang nhận diện giọng nói tiếng Việt...'
                  : recording
                    ? `Đang ghi âm... ${formatTimer(recordSeconds)}`
                    : 'Nhấn micro để bắt đầu nói thông tin thuê bao'}
              </div>
              <p className="text-[11px] text-slate-500 mt-1 max-w-sm">
                Ví dụ: “Làm mới chữ ký số VNPT-CA 3 năm cho Công ty Minh Phát, MST 1801234567, phí trước thuế 1 triệu 800 nghìn, đầu mối chị Lan 0912345678.”
              </p>
            </div>
          </div>

          <div className="space-y-1.5 flex-1 flex flex-col">
            <label className="text-xs font-semibold text-slate-700">
              Văn bản AI nhận diện (có thể chỉnh sửa trước khi tách đơn)
            </label>
            <textarea
              rows={5}
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              placeholder="Nội dung chuyển từ giọng nói sẽ hiển thị tại đây..."
              className="w-full flex-1 p-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 leading-relaxed focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={!transcript.trim()}
              onClick={() => onSendTranscriptToZalo(transcript.trim(), false)}
              className="h-9 px-3.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Đưa vào khung Zalo
            </button>
            <button
              type="button"
              disabled={!transcript.trim()}
              onClick={() => onSendTranscriptToZalo(transcript.trim(), true)}
              className="h-9 px-4 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Tự động bóc tách → Tạo hợp đồng</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Executive Audio KPI Briefing (6 cols) */}
        <div
          className={`lg:col-span-6 rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4 flex-col gap-3.5 ${
            mobileMode === 'briefing' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="pb-2.5 border-b border-slate-100">
            <h4 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Volume2 className="w-4 h-4 text-[#005aab]" />
              <span>2. Đọc Bản tin KPI &amp; Công nợ bằng giọng nói</span>
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Số liệu đồng bộ kỳ {formatPeriodLabel(liveSnapshot.currentPeriod)} (đã loại trừ thuê bao chưa xuất hóa đơn)
            </p>
          </div>

          {/* Live Numbers Preview */}
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="text-[11px] text-slate-500">Doanh thu trước thuế (đã xuất HĐ)</div>
              <div className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                {formatVND(liveSnapshot.currentPeriodKpi.totalFeePreTax)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="text-[11px] text-slate-500">Công nợ chưa thu (đã xuất HĐ)</div>
              <div className="text-sm font-bold text-amber-800 tabular-nums mt-0.5">
                {formatVND(liveSnapshot.allTimeKpi.unpaidAmount)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedVoice}
              onChange={(e) =>
                setSelectedVoice(e.target.value as 'Kore' | 'Puck' | 'Zephyr' | 'Fenrir')
              }
              className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 flex-1 min-w-[180px]"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={synthesizing}
              onClick={() => void handleGenerateBriefingAudio(false)}
              className="h-9 px-4 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {synthesizing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang tạo giọng đọc...</span>
                </>
              ) : (
                <>
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Nghe bản tin hôm nay</span>
                </>
              )}
            </button>
          </div>

          {/* Native WAV Audio Player */}
          {audioDataUrl && (
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const el = audioPlayerRef.current;
                      if (!el) return;
                      if (el.paused) {
                        void el.play();
                      } else {
                        el.pause();
                      }
                    }}
                    className="w-8 h-8 rounded-full bg-[#005aab] hover:bg-[#00488a] text-white flex items-center justify-center cursor-pointer shrink-0"
                    aria-label={isPlaying ? 'Tạm dừng' : 'Phát bản tin'}
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                  </button>
                  <span className="text-xs font-bold text-[#005aab]">
                    Bản tin điều hành VNPT (.WAV)
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadWav}
                  className="h-7 px-2.5 rounded-md bg-white hover:bg-slate-50 border border-blue-200 text-xs font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Download className="w-3 h-3" />
                  <span>Tải WAV</span>
                </button>
              </div>
              <audio
                ref={audioPlayerRef}
                controls
                src={audioDataUrl}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                onEnded={() => setIsPlaying(false)}
                className="w-full h-9"
              />
            </div>
          )}

          {/* Editable Script Preview */}
          <div className="space-y-1.5 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-700">
                Lời đọc bản tin (có thể chỉnh và đọc lại)
              </label>
              {briefScript.trim() && (
                <button
                  type="button"
                  disabled={synthesizing}
                  onClick={() => void handleGenerateBriefingAudio(true)}
                  className="text-[11px] font-semibold text-[#005aab] hover:underline cursor-pointer disabled:opacity-50"
                >
                  Đọc lại theo lời đã sửa
                </button>
              )}
            </div>
            <textarea
              rows={5}
              value={briefScript}
              onChange={(e) => setBriefScript(e.target.value)}
              placeholder="Bấm 'Nghe bản tin hôm nay' để AI tự tổng hợp lời đọc từ dữ liệu thực tế hoặc tự gõ đoạn văn bản cần đọc..."
              className="w-full flex-1 p-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-[#005aab]"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
