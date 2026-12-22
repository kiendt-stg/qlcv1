import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Globe,
  IdCard,
  Image as ImageIcon,
  Loader2,
  Mail,
  MapPin,
  MessageSquareShare,
  Phone,
  Share2,
  UserPlus,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { safeStorage } from '../services/storage';
import { ToastType, UserProfile } from '../types';
import { normalizeUnitHeader } from '../utils/formatters';
import { copyTextValue } from '../utils/ocr';
import { VnptLogo } from './VnptLogo';

interface DigitalCardModalProps {
  open: boolean;
  username: string;
  userEmail?: string;
  profile: UserProfile;
  onClose: () => void;
  showToast: (msg: string, type?: ToastType) => void;
}

interface StoredCardExtras {
  email: string;
  zaloPhone: string;
  website: string;
  tagline: string;
}

const DEFAULT_TAGLINE = 'VNPT CA · SmartCA · Hóa đơn điện tử · BHXH · Viễn thông CNTT';

function escapeVcardField(v: string): string {
  return (v || '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .trim();
}

function buildVcardString(opts: {
  fullName: string;
  org: string;
  title: string;
  phone: string;
  email: string;
  website: string;
  address: string;
  note: string;
}): string {
  const cleanPhone = opts.phone.replace(/[^\d+]/g, '');
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN;CHARSET=UTF-8:${escapeVcardField(opts.fullName)}`,
    `N;CHARSET=UTF-8:;${escapeVcardField(opts.fullName)};;;`,
    opts.org ? `ORG;CHARSET=UTF-8:${escapeVcardField(opts.org)}` : '',
    opts.title ? `TITLE;CHARSET=UTF-8:${escapeVcardField(opts.title)}` : '',
    cleanPhone ? `TEL;TYPE=CELL,VOICE:${cleanPhone}` : '',
    opts.email ? `EMAIL;TYPE=WORK,INTERNET:${escapeVcardField(opts.email)}` : '',
    opts.website ? `URL:${opts.website.trim()}` : '',
    opts.address ? `ADR;TYPE=WORK;CHARSET=UTF-8:;;${escapeVcardField(opts.address)};;;;` : '',
    opts.note ? `NOTE;CHARSET=UTF-8:${escapeVcardField(opts.note)}` : '',
    'END:VCARD',
  ].filter(Boolean);
  return lines.join('\r\n');
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png', 1);
    } catch {
      resolve(null);
    }
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const DigitalCardModal: React.FC<DigitalCardModalProps> = ({
  open,
  username,
  userEmail,
  profile,
  onClose,
  showToast,
}) => {
  const storageKey = `vnpt_digital_card_v1_${(username || 'default').toLowerCase()}`;

  const [fullName, setFullName] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [workplace, setWorkplace] = useState('');
  const [website, setWebsite] = useState('https://vnpt.com.vn');
  const [tagline, setTagline] = useState(DEFAULT_TAGLINE);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [previewPngUrl, setPreviewPngUrl] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [copiedState, setCopiedState] = useState<'image' | 'text' | null>(null);

  const unitHeader = useMemo(() => normalizeUnitHeader(profile.unitHeader), [profile.unitHeader]);

  useEffect(() => {
    if (!open) return;
    let extras: Partial<StoredCardExtras> = {};
    try {
      const raw = safeStorage.getItem(storageKey);
      if (raw) extras = JSON.parse(raw) as Partial<StoredCardExtras>;
    } catch {
      // ignore
    }
    setFullName(profile.displayName || username || 'Chuyên viên VNPT');
    setJobTitle(profile.jobTitle || 'Chuyên viên Kinh doanh VNPT');
    setPhone(extras.zaloPhone || profile.phoneNumber || '');
    setEmail(extras.email || userEmail || '');
    setWorkplace(profile.workplace || unitHeader);
    setWebsite(extras.website || 'https://vnpt.com.vn');
    setTagline(extras.tagline || DEFAULT_TAGLINE);
    setPreviewPngUrl('');
    setCopiedState(null);

    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, profile, username, userEmail, unitHeader, storageKey, onClose]);

  // Persist user's optional card fields quietly
  useEffect(() => {
    if (!open) return;
    const payload: StoredCardExtras = {
      email,
      zaloPhone: phone,
      website,
      tagline,
    };
    safeStorage.setItem(storageKey, JSON.stringify(payload));
  }, [open, email, phone, website, tagline, storageKey]);

  const vcardText = useMemo(
    () =>
      buildVcardString({
        fullName: fullName || 'Chuyên viên VNPT',
        org: unitHeader || 'VNPT',
        title: jobTitle || 'Chuyên viên Kinh doanh VNPT',
        phone,
        email,
        website,
        address: workplace,
        note: [
          tagline,
          profile.employeeCode ? `Mã NV: ${profile.employeeCode}` : '',
        ]
          .filter(Boolean)
          .join(' | '),
      }),
    [fullName, unitHeader, jobTitle, phone, email, website, workplace, tagline, profile.employeeCode]
  );

  useEffect(() => {
    if (!open || !vcardText) return;
    let active = true;
    QRCode.toDataURL(vcardText, {
      width: 420,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, vcardText]);

  if (!open) return null;

  const renderCardCanvas = async (): Promise<HTMLCanvasElement | null> => {
    if (!qrDataUrl) return null;
    const qrImg = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = qrDataUrl;
    });
    if (!qrImg) return null;

    const canvas = document.createElement('canvas');
    const w = 1120;
    const h = 640;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // Outer white frame with subtle border
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, w, h);

    // Card surface (VNPT deep blue gradient)
    const pad = 28;
    const cw = w - pad * 2;
    const ch = h - pad * 2;
    drawRoundedRect(ctx, pad, pad, cw, ch, 28);
    const bgGrad = ctx.createLinearGradient(pad, pad, pad + cw, pad + ch);
    bgGrad.addColorStop(0, '#003b7a');
    bgGrad.addColorStop(0.58, '#005aab');
    bgGrad.addColorStop(1, '#0b74d1');
    ctx.fillStyle = bgGrad;
    ctx.fill();

    // Subtle geometric accent arc on right
    ctx.save();
    drawRoundedRect(ctx, pad, pad, cw, ch, 28);
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.beginPath();
    ctx.arc(w - 140, 110, 290, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    ctx.beginPath();
    ctx.arc(160, h + 40, 260, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Left content column
    const leftX = pad + 54;
    ctx.textAlign = 'left';

    // Top VNPT unit header
    ctx.fillStyle = 'rgba(219, 234, 254, 0.92)';
    ctx.font = '700 18px sans-serif';
    ctx.fillText((unitHeader || 'VNPT').toUpperCase().slice(0, 48), leftX, pad + 68);

    // Subtle divider bar
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(leftX, pad + 84, 72, 3);

    // Full name
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 42px sans-serif';
    ctx.fillText((fullName || 'Chuyên viên VNPT').slice(0, 30), leftX, pad + 150);

    // Job title & employee code
    ctx.fillStyle = '#dbeafe';
    ctx.font = '600 22px sans-serif';
    const roleLine = [
      jobTitle || 'Chuyên viên Kinh doanh VNPT',
      profile.employeeCode ? `Mã NV: ${profile.employeeCode}` : '',
    ]
      .filter(Boolean)
      .join('  •  ');
    ctx.fillText(roleLine.slice(0, 46), leftX, pad + 190);

    // Services tagline
    if (tagline.trim()) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.font = '500 17px sans-serif';
      ctx.fillText(tagline.trim().slice(0, 58), leftX, pad + 232);
    }

    // Contact detail lines
    let curY = pad + 314;
    const rowGap = 44;
    ctx.font = '700 23px sans-serif';

    if (phone.trim()) {
      ctx.fillStyle = '#fde68a';
      ctx.fillText('Hotline / Zalo:', leftX, curY);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(phone.trim(), leftX + 178, curY);
      curY += rowGap;
    }

    if (email.trim()) {
      ctx.fillStyle = 'rgba(219, 234, 254, 0.88)';
      ctx.font = '600 20px sans-serif';
      ctx.fillText('Email:', leftX, curY);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(email.trim().slice(0, 36), leftX + 82, curY);
      curY += rowGap;
    }

    if (workplace.trim()) {
      ctx.fillStyle = 'rgba(219, 234, 254, 0.88)';
      ctx.font = '600 19px sans-serif';
      ctx.fillText('Đơn vị:', leftX, curY);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(workplace.trim().slice(0, 42), leftX + 82, curY);
      curY += rowGap;
    }

    if (website.trim()) {
      ctx.fillStyle = 'rgba(219, 234, 254, 0.88)';
      ctx.font = '600 18px sans-serif';
      ctx.fillText(website.trim().replace(/^https?:\/\//i, ''), leftX, curY);
    }

    // Bottom quiet strip
    ctx.fillStyle = 'rgba(219, 234, 254, 0.72)';
    ctx.font = '500 15px sans-serif';
    ctx.fillText('Quét mã QR bên phải bằng Camera điện thoại để lưu danh bạ nhanh', leftX, pad + ch - 34);

    // Right white QR panel
    const qrPanelW = 310;
    const qrPanelH = 382;
    const qrPanelX = pad + cw - qrPanelW - 48;
    const qrPanelY = pad + Math.round((ch - qrPanelH) / 2);

    drawRoundedRect(ctx, qrPanelX, qrPanelY, qrPanelW, qrPanelH, 22);
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    const qrDrawSize = 258;
    const qrX = qrPanelX + Math.round((qrPanelW - qrDrawSize) / 2);
    const qrY = qrPanelY + 24;
    ctx.drawImage(qrImg, qrX, qrY, qrDrawSize, qrDrawSize);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#005aab';
    ctx.font = '800 19px sans-serif';
    ctx.fillText('QUÉT LƯU DANH BẠ', qrPanelX + qrPanelW / 2, qrPanelY + qrDrawSize + 56);
    ctx.fillStyle = '#64748b';
    ctx.font = '600 14px sans-serif';
    ctx.fillText('Chuẩn vCard · iOS & Android', qrPanelX + qrPanelW / 2, qrPanelY + qrDrawSize + 82);

    return canvas;
  };

  const safeSlug = (fullName || username || 'VNPT')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_');

  const triggerDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 15000);
  };

  const handleExportPng = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const canvas = await renderCardCanvas();
      if (!canvas) {
        showToast('Đang tạo mã QR danh thiếp, vui lòng thử lại sau 1 giây.', 'info');
        return;
      }
      const dataUrl = canvas.toDataURL('image/png', 1);
      const blob = await canvasToPngBlob(canvas);
      const fileName = `DanhThiep_VNPT_${safeSlug}.png`;

      const isMobile =
        /iPhone|iPad|iPod|Android|Mobile/i.test(navigator.userAgent) ||
        window.matchMedia?.('(pointer: coarse)').matches;

      if (blob && isMobile && typeof navigator.share === 'function') {
        try {
          const file = new File([blob], fileName, { type: 'image/png' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `Danh thiếp VNPT - ${fullName}`,
              text: `${fullName} · ${jobTitle}${phone ? ` · SĐT/Zalo: ${phone}` : ''}`,
            });
            showToast('Đã mở hộp chia sẻ gửi Danh thiếp qua Zalo!', 'success');
            return;
          }
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AbortError') return;
        }
      }

      if (blob) {
        triggerDownload(blob, fileName);
      }
      setPreviewPngUrl(dataUrl);
      showToast(`Đã tải ảnh Danh thiếp VNPT (${fileName})!`, 'success');
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyPng = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const canvas = await renderCardCanvas();
      if (!canvas) return;
      const dataUrl = canvas.toDataURL('image/png', 1);
      const blob = await canvasToPngBlob(canvas);
      const fileName = `DanhThiep_VNPT_${safeSlug}.png`;

      if (
        blob &&
        navigator.clipboard &&
        typeof navigator.clipboard.write === 'function' &&
        typeof ClipboardItem !== 'undefined'
      ) {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          setCopiedState('image');
          window.setTimeout(() => setCopiedState(null), 2200);
          showToast('Đã copy ảnh Danh thiếp! Nhấn Ctrl+V để dán thẳng vào Zalo.', 'success');
          return;
        } catch {
          // fallback below
        }
      }

      if (blob) triggerDownload(blob, fileName);
      setPreviewPngUrl(dataUrl);
      showToast('Đã tải ảnh Danh thiếp để bạn gửi qua Zalo.', 'info');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadVcf = () => {
    const blob = new Blob([vcardText], { type: 'text/vcard;charset=utf-8' });
    triggerDownload(blob, `DanhBa_VNPT_${safeSlug}.vcf`);
    showToast('Đã tải file danh bạ .vcf — gửi Zalo khách chạm là lưu ngay!', 'success');
  };

  const handleCopySignatureText = async () => {
    const lines = [
      `${fullName} — ${jobTitle}`,
      unitHeader,
      phone ? `Hotline / Zalo: ${phone}` : '',
      email ? `Email: ${email}` : '',
      workplace ? `Đơn vị: ${workplace}` : '',
      tagline ? `Dịch vụ hỗ trợ: ${tagline}` : '',
    ].filter(Boolean);
    const ok = await copyTextValue(lines.join('\n'));
    if (ok) {
      setCopiedState('text');
      window.setTimeout(() => setCopiedState(null), 2000);
      showToast('Đã sao chép chữ ký liên hệ gửi Zalo!', 'success');
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-900/65 backdrop-blur-xs z-[92] flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full max-h-[92vh] flex flex-col border border-slate-200 overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-[#005aab] border border-blue-200 flex items-center justify-center shrink-0">
              <IdCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                Danh thiếp Điện tử VNPT · QR Lưu Danh bạ (vCard)
              </h3>
              <p className="text-[11px] text-slate-500">
                Đưa khách quét trực tiếp bằng camera hoặc xuất ảnh PNG gửi Zalo
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-5">
          {/* Executive VNPT Card Preview */}
          <div className="rounded-2xl p-5 sm:p-6 bg-gradient-to-br from-[#003b7a] via-[#005aab] to-[#0b74d1] text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-5">
            <div className="flex-1 min-w-0 w-full space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-8 rounded-md bg-white p-1 flex items-center justify-center shrink-0">
                  <VnptLogo />
                </div>
                <div className="text-[11px] font-bold uppercase tracking-wide text-blue-100 leading-snug">
                  {unitHeader}
                </div>
              </div>

              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-tight">
                  {fullName || 'Chuyên viên VNPT'}
                </h2>
                <div className="text-xs sm:text-sm font-medium text-blue-100 mt-0.5">
                  {jobTitle || 'Chuyên viên Kinh doanh VNPT'}
                  {profile.employeeCode ? ` · Mã NV: ${profile.employeeCode}` : ''}
                </div>
                {tagline && (
                  <p className="text-[11.5px] text-blue-100/85 mt-1.5 leading-snug">{tagline}</p>
                )}
              </div>

              <div className="space-y-1.5 text-xs pt-2 border-t border-white/15 tabular-nums">
                {phone && (
                  <div className="flex items-center gap-2 font-semibold">
                    <Phone className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span className="font-mono text-sm">{phone}</span>
                  </div>
                )}
                {email && (
                  <div className="flex items-center gap-2 text-blue-50">
                    <Mail className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                    <span className="truncate">{email}</span>
                  </div>
                )}
                {workplace && (
                  <div className="flex items-start gap-2 text-blue-50">
                    <MapPin className="w-3.5 h-3.5 text-blue-200 shrink-0 mt-0.5" />
                    <span className="leading-snug">{workplace}</span>
                  </div>
                )}
                {website && (
                  <div className="flex items-center gap-2 text-blue-100">
                    <Globe className="w-3.5 h-3.5 text-blue-200 shrink-0" />
                    <span>{website.replace(/^https?:\/\//i, '')}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Scannable vCard QR Box */}
            <div className="shrink-0 bg-white text-slate-900 rounded-xl p-3 text-center shadow-sm w-[184px]">
              <div className="w-[160px] h-[160px] mx-auto flex items-center justify-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt={`Mã QR vCard ${fullName}`}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-slate-400">Đang tạo QR...</span>
                )}
              </div>
              <div className="text-[11px] font-extrabold text-[#005aab] mt-1.5 uppercase tracking-tight">
                Quét lưu danh bạ
              </div>
              <div className="text-[10px] text-slate-500">Camera iPhone &amp; Android</div>
            </div>
          </div>

          {/* Action Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <button
              type="button"
              disabled={isExporting || !qrDataUrl}
              onClick={() => void handleCopyPng()}
              className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isExporting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : copiedState === 'image' ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedState === 'image' ? 'Đã copy ảnh!' : 'Copy ảnh Zalo'}</span>
            </button>

            <button
              type="button"
              disabled={isExporting || !qrDataUrl}
              onClick={() => void handleExportPng()}
              className="h-9 px-3 rounded-lg btn-primary-vnpt text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>Xuất ảnh PNG</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadVcf}
              className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5 text-[#005aab]" />
              <span>Tải file .vcf</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopySignatureText()}
              className="h-9 px-3 rounded-lg bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              {copiedState === 'text' ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <MessageSquareShare className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>{copiedState === 'text' ? 'Đã chép!' : 'Chép chữ ký'}</span>
            </button>
          </div>

          {previewPngUrl && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={previewPngUrl}
                  alt="Ảnh danh thiếp VNPT"
                  style={{ WebkitTouchCallout: 'default', userSelect: 'auto' }}
                  className="w-24 h-14 object-cover rounded-md border border-slate-300 bg-white shrink-0"
                />
                <div className="text-xs text-emerald-900">
                  <div className="font-bold">Ảnh danh thiếp đã sẵn sàng</div>
                  <div className="text-[11px] text-emerald-800">
                    Trên điện thoại, chạm giữ vào ảnh để lưu hoặc gửi thẳng Zalo.
                  </div>
                </div>
              </div>
              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  onClick={() => void handleExportPng()}
                  className="h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>Chia sẻ</span>
                </button>
              )}
            </div>
          )}

          {/* Quick Customization Fields */}
          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-slate-800">
                Tùy chỉnh thông tin trên danh thiếp (tự cập nhật mã QR ngay lập tức)
              </h4>
              <span className="text-[11px] text-slate-400 inline-flex items-center gap-1">
                <Download className="w-3 h-3" />
                Tự lưu trên máy
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Họ và tên
                </label>
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Chức danh / Vị trí
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Số điện thoại / Zalo
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="091x xxx xxx"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Email công việc
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ten@vnpt.vn"
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Đơn vị / Địa chỉ công tác
                </label>
                <input
                  type="text"
                  value={workplace}
                  onChange={(e) => setWorkplace(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Website
                </label>
                <input
                  type="text"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Dòng giới thiệu dịch vụ phụ trách
                </label>
                <input
                  type="text"
                  value={tagline}
                  onChange={(e) => setTagline(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
