import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  History,
  Image as ImageIcon,
  Loader2,
  Palette,
  RefreshCw,
  Sparkles,
  Wand2,
} from 'lucide-react';
import { ToastType } from '../types';
import { AiPosterCopyResult, requestAiPosterCopy } from '../utils/aiMultimodalApi';
import {
  VNPT_AI_BANNER_IMAGE,
  VNPT_CONTRACTS_BANNER_IMAGE,
  VNPT_LOGIN_BANNER_IMAGE,
  VNPT_SVC_CA_IMAGE,
  VNPT_SVC_CLOUD_IMAGE,
  VNPT_SVC_INVOICE_IMAGE,
} from './VisualBannerAssets';

interface AiPosterStudioPanelProps {
  senderName: string;
  senderPhone?: string;
  unitName?: string;
  showToast: (msg: string, type?: ToastType) => void;
}

type PosterAspect = '1:1' | '16:9' | '9:16';
type PosterTheme = 'royal-blue' | 'cyber-cyan' | 'executive-light';

interface PosterPreset {
  key: string;
  label: string;
  defaultBgId: string;
  defaultPromo: string;
  defaultAudience: string;
}

interface BgOption {
  id: string;
  label: string;
  src: string;
}

interface SavedPosterDraft {
  id: string;
  serviceLabel: string;
  aspect: PosterAspect;
  theme: PosterTheme;
  bgId: string;
  copy: AiPosterCopyResult;
  createdAt: string;
}

const POSTER_PRESETS: PosterPreset[] = [
  {
    key: 'vnpt-ca',
    label: 'Chữ ký số VNPT-CA',
    defaultBgId: 'svc-ca',
    defaultPromo: 'Tặng thêm đến 6 tháng sử dụng & miễn phí USB Token khi đăng ký gói 3 năm',
    defaultAudience: 'Doanh nghiệp, kế toán trưởng, hộ kinh doanh',
  },
  {
    key: 'vnpt-smartca',
    label: 'Chữ ký số từ xa SmartCA',
    defaultBgId: 'svc-ca',
    defaultPromo: 'Ký số mọi lúc mọi nơi trên điện thoại, không cần USB Token, kích hoạt trong 5 phút',
    defaultAudience: 'Giám đốc doanh nghiệp, cá nhân, cơ quan hành chính',
  },
  {
    key: 'vnpt-invoice',
    label: 'Hóa đơn điện tử VNPT-Invoice',
    defaultBgId: 'svc-invoice',
    defaultPromo: 'Miễn phí thiết kế mẫu hóa đơn, tích hợp phần mềm kế toán & hỗ trợ khởi tạo trong ngày',
    defaultAudience: 'Doanh nghiệp mới thành lập, cửa hàng, nhà hàng, đơn vị sự nghiệp',
  },
  {
    key: 'vnpt-bhxh',
    label: 'Kê khai BHXH điện tử VNPT',
    defaultBgId: 'svc-invoice',
    defaultPromo: 'Kê khai trực tuyến nhanh gọn, chuẩn quy định BHXH Việt Nam, chiết khấu gói nhiều năm',
    defaultAudience: 'Phòng nhân sự, kế toán doanh nghiệp & trường học',
  },
  {
    key: 'vnpt-fiber',
    label: 'Cáp quang doanh nghiệp FiberVNN',
    defaultBgId: 'svc-cloud',
    defaultPromo: 'Băng thông quốc tế cam kết, tặng IP tĩnh & trang bị Modem Wi-Fi 6 chuyên dụng',
    defaultAudience: 'Văn phòng công ty, khách sạn, quán café, cơ sở giáo dục',
  },
  {
    key: 'vnpt-cloud',
    label: 'Hạ tầng VNPT Cloud & eContract',
    defaultBgId: 'contracts',
    defaultPromo: 'Lưu trữ bảo mật chuẩn Tier 3 Việt Nam, ký hợp đồng điện tử tiết kiệm 80% chi phí in ấn',
    defaultAudience: 'Doanh nghiệp chuyển đổi số, tập đoàn, đơn vị đa chi nhánh',
  },
];

const BG_OPTIONS: BgOption[] = [
  { id: 'svc-ca', label: 'Token VNPT-CA', src: VNPT_SVC_CA_IMAGE },
  { id: 'svc-invoice', label: 'Hồ sơ & Hóa đơn', src: VNPT_SVC_INVOICE_IMAGE },
  { id: 'svc-cloud', label: 'Thiết bị mạng', src: VNPT_SVC_CLOUD_IMAGE },
  { id: 'hq-blue', label: 'Trụ sở VNPT', src: VNPT_LOGIN_BANNER_IMAGE },
  { id: 'ai-hub', label: 'Bàn làm việc', src: VNPT_AI_BANNER_IMAGE },
  { id: 'contracts', label: 'Ký kết hợp đồng', src: VNPT_CONTRACTS_BANNER_IMAGE },
];

const ASPECT_DIMENSIONS: Record<PosterAspect, { width: number; height: number; label: string }> = {
  '1:1': { width: 1080, height: 1080, label: 'Zalo vuông (1:1)' },
  '16:9': { width: 1600, height: 900, label: 'Banner ngang (16:9)' },
  '9:16': { width: 1080, height: 1920, label: 'Story dọc (9:16)' },
};

const HISTORY_STORAGE_KEY = 'vnpt_ai_poster_studio_history_v1';

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length >= maxLines - 1) {
        const remaining = [current, ...words.slice(i + 1)].join(' ');
        let clipped = remaining;
        while (clipped.length > 4 && ctx.measureText(`${clipped}...`).width > maxWidth) {
          clipped = clipped.slice(0, -1);
        }
        lines.push(clipped !== remaining ? `${clipped.trim()}...` : clipped);
        return lines;
      }
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export const AiPosterStudioPanel: React.FC<AiPosterStudioPanelProps> = ({
  senderName,
  senderPhone = '',
  unitName = 'VNPT — Tập đoàn Bưu chính Viễn thông Việt Nam',
  showToast,
}) => {
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>(POSTER_PRESETS[0].key);
  const [aspect, setAspect] = useState<PosterAspect>('1:1');
  const [theme, setTheme] = useState<PosterTheme>('executive-light');
  const [bgId, setBgId] = useState<string>(POSTER_PRESETS[0].defaultBgId);
  const [promoMessage, setPromoMessage] = useState<string>(POSTER_PRESETS[0].defaultPromo);
  const [targetAudience, setTargetAudience] = useState<string>(POSTER_PRESETS[0].defaultAudience);
  const [editInstruction, setEditInstruction] = useState<string>('');

  const [showContactBar, setShowContactBar] = useState<boolean>(true);
  const [contactName, setContactName] = useState<string>(senderName || 'Chuyên viên kinh doanh VNPT');
  const [contactPhone, setContactPhone] = useState<string>(senderPhone || '0886 307 040');
  const [contactUnit, setContactUnit] = useState<string>(unitName || 'Viễn Thông Cần Thơ · VNPT');

  const [copy, setCopy] = useState<AiPosterCopyResult>({
    badgeText: 'GIẢI PHÁP SỐ VNPT',
    headline: 'Chữ ký số VNPT-CA — Ký nhanh, An toàn tuyệt đối',
    subheadline: 'Hỗ trợ kê khai thuế, hóa đơn điện tử và ký hợp đồng số chỉ trong một chạm.',
    priceHighlight: 'Tặng đến 6 tháng & USB Token',
    benefits: [
      'Khởi tạo & bàn giao tận nơi ngay trong ngày',
      'Bảo mật chuẩn quốc gia, đầy đủ giá trị pháp lý',
      'Đội ngũ kỹ thuật VNPT hỗ trợ 24/7 suốt chu kỳ',
    ],
    ctaText: 'Đăng ký nhận ưu đãi ngay',
    zaloCaption:
      'CHỮ KÝ SỐ VNPT-CA — GIẢI PHÁP KÝ SỐ AN TOÀN CHO DOANH NGHIỆP\n\nƯu đãi đặc biệt tháng này: Tặng thêm đến 6 tháng sử dụng & miễn phí USB Token khi đăng ký gói 3 năm.\n- Khởi tạo nhanh trong ngày, thủ tục gọn nhẹ\n- Kê khai Thuế, Hải quan, BHXH & Hóa đơn điện tử mượt mà\n- Hỗ trợ kỹ thuật 24/7 từ đội ngũ VNPT\n\nInbox hoặc gọi ngay để được tư vấn và báo giá chi tiết!\n#VNPT #VNPTCA #ChuKySo #ChuyenDoiSo',
  });

  const [generating, setGenerating] = useState(false);
  const [copiedCaption, setCopiedCaption] = useState(false);
  const [history, setHistory] = useState<SavedPosterDraft[]>(() => {
    try {
      const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as SavedPosterDraft[]).slice(0, 6) : [];
    } catch {
      return [];
    }
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedBgImgRef = useRef<Record<string, HTMLImageElement>>({});

  const activePreset =
    POSTER_PRESETS.find((p) => p.key === selectedPresetKey) || POSTER_PRESETS[0];
  const activeBg = BG_OPTIONS.find((b) => b.id === bgId) || BG_OPTIONS[0];

  const renderCanvas = useCallback(
    (bgImg?: HTMLImageElement | null) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dim = ASPECT_DIMENSIONS[aspect];
      if (canvas.width !== dim.width || canvas.height !== dim.height) {
        canvas.width = dim.width;
        canvas.height = dim.height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const W = dim.width;
      const H = dim.height;
      const isLight = theme === 'executive-light';
      const isCyan = theme === 'cyber-cyan';

      // Base background fill
      const baseGrad = ctx.createLinearGradient(0, 0, W, H);
      if (isLight) {
        baseGrad.addColorStop(0, '#f8fbff');
        baseGrad.addColorStop(0.55, '#eaf3fc');
        baseGrad.addColorStop(1, '#dbeafe');
      } else if (isCyan) {
        baseGrad.addColorStop(0, '#021b38');
        baseGrad.addColorStop(0.5, '#004280');
        baseGrad.addColorStop(1, '#0284c7');
      } else {
        baseGrad.addColorStop(0, '#00244a');
        baseGrad.addColorStop(0.55, '#004586');
        baseGrad.addColorStop(1, '#0066be');
      }
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, W, H);

      // Draw VNPT brand background photography (cover fit)
      if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
        const canvasRatio = W / H;
        let drawW = W;
        let drawH = H;
        let offsetX = 0;
        let offsetY = 0;
        if (imgRatio > canvasRatio) {
          drawW = H * imgRatio;
          offsetX = (W - drawW) / 2;
        } else {
          drawH = W / imgRatio;
          offsetY = (H - drawH) / 2;
        }
        ctx.save();
        ctx.globalAlpha = isLight ? 0.34 : 0.62;
        ctx.drawImage(bgImg, offsetX, offsetY, drawW, drawH);
        ctx.restore();
      }

      // Contrast scrim overlay so typography is razor-sharp
      const overlay =
        aspect === '16:9'
          ? ctx.createLinearGradient(0, 0, W * 0.85, 0)
          : ctx.createLinearGradient(0, 0, 0, H);
      if (isLight) {
        overlay.addColorStop(0, 'rgba(248, 251, 255, 0.94)');
        overlay.addColorStop(0.58, 'rgba(241, 247, 255, 0.82)');
        overlay.addColorStop(1, 'rgba(219, 234, 254, 0.45)');
      } else if (isCyan) {
        overlay.addColorStop(0, 'rgba(2, 23, 48, 0.92)');
        overlay.addColorStop(0.6, 'rgba(0, 56, 112, 0.72)');
        overlay.addColorStop(1, 'rgba(2, 132, 199, 0.35)');
      } else {
        overlay.addColorStop(0, 'rgba(0, 32, 68, 0.93)');
        overlay.addColorStop(0.62, 'rgba(0, 58, 117, 0.76)');
        overlay.addColorStop(1, 'rgba(0, 90, 171, 0.42)');
      }
      ctx.fillStyle = overlay;
      ctx.fillRect(0, 0, W, H);

      // Subtle architectural geometric accent ring
      ctx.save();
      ctx.strokeStyle = isLight ? 'rgba(0, 90, 171, 0.14)' : 'rgba(125, 211, 252, 0.18)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W * 0.88, H * 0.18, Math.min(W, H) * 0.24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(W * 0.88, H * 0.18, Math.min(W, H) * 0.16, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      const padX = Math.round(W * 0.065);
      const padTop = Math.round(H * 0.065);
      const contentMaxW = aspect === '16:9' ? Math.round(W * 0.62) : W - padX * 2;
      const scale = aspect === '9:16' ? 1.06 : aspect === '16:9' ? 0.96 : 1;

      // Top VNPT Brand Wordmark + Eyebrow Badge
      ctx.save();
      const brandBoxH = Math.round(52 * scale);
      drawRoundedRect(ctx, padX, padTop, Math.round(142 * scale), brandBoxH, 12);
      ctx.fillStyle = isLight ? '#005aab' : '#ffffff';
      ctx.fill();
      ctx.font = `800 ${Math.round(28 * scale)}px "Inter", "Segoe UI", sans-serif`;
      ctx.fillStyle = isLight ? '#ffffff' : '#005aab';
      ctx.textBaseline = 'middle';
      ctx.fillText('VNPT', padX + Math.round(26 * scale), padTop + brandBoxH / 2 + 1);

      // Service badge text beside VNPT mark
      const badgeLabel = (copy.badgeText || 'GIẢI PHÁP SỐ VNPT').toUpperCase();
      ctx.font = `700 ${Math.round(18 * scale)}px "Inter", "Segoe UI", sans-serif`;
      ctx.fillStyle = isLight ? '#005aab' : '#7dd3fc';
      ctx.fillText(badgeLabel, padX + Math.round(162 * scale), padTop + brandBoxH / 2 + 1);
      ctx.restore();

      // Main Headline
      let curY = padTop + Math.round((aspect === '9:16' ? 135 : 96) * scale);
      const headSize = Math.round((aspect === '16:9' ? 54 : aspect === '9:16' ? 66 : 58) * scale);
      ctx.font = `800 ${headSize}px "Inter", "Segoe UI", sans-serif`;
      ctx.fillStyle = isLight ? '#0f172a' : '#ffffff';
      ctx.textBaseline = 'top';
      const headLines = wrapCanvasText(ctx, copy.headline, contentMaxW, 3);
      for (const line of headLines) {
        ctx.fillText(line, padX, curY);
        curY += Math.round(headSize * 1.18);
      }

      // Subheadline
      curY += Math.round(14 * scale);
      const subSize = Math.round((aspect === '9:16' ? 30 : 25) * scale);
      ctx.font = `500 ${subSize}px "Inter", "Segoe UI", sans-serif`;
      ctx.fillStyle = isLight ? '#334155' : 'rgba(224, 242, 254, 0.94)';
      const subLines = wrapCanvasText(ctx, copy.subheadline, contentMaxW, 3);
      for (const line of subLines) {
        ctx.fillText(line, padX, curY);
        curY += Math.round(subSize * 1.38);
      }

      // Highlight Promo Banner Strip
      if (copy.priceHighlight.trim()) {
        curY += Math.round(20 * scale);
        const hiFont = Math.round((aspect === '9:16' ? 30 : 25) * scale);
        ctx.font = `700 ${hiFont}px "Inter", "Segoe UI", sans-serif`;
        const hiLines = wrapCanvasText(ctx, copy.priceHighlight, contentMaxW - 56, 2);
        const boxH = Math.round(hiLines.length * hiFont * 1.3 + 30);
        const boxW = Math.min(
          contentMaxW,
          Math.max(...hiLines.map((l) => ctx.measureText(l).width)) + 56
        );
        drawRoundedRect(ctx, padX, curY, boxW, boxH, 14);
        const hiGrad = ctx.createLinearGradient(padX, curY, padX + boxW, curY);
        hiGrad.addColorStop(0, '#0ea5e9');
        hiGrad.addColorStop(1, '#005aab');
        ctx.fillStyle = hiGrad;
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        hiLines.forEach((l, idx) => {
          ctx.fillText(l, padX + 26, curY + 15 + idx * hiFont * 1.3);
        });
        curY += boxH + Math.round(24 * scale);
      } else {
        curY += Math.round(20 * scale);
      }

      // Benefits list (3 crisp rows)
      const benefitFont = Math.round((aspect === '9:16' ? 28 : 23) * scale);
      ctx.font = `600 ${benefitFont}px "Inter", "Segoe UI", sans-serif`;
      const benefits = (copy.benefits || []).filter(Boolean).slice(0, 3);
      for (const item of benefits) {
        const dotR = Math.round(11 * scale);
        ctx.beginPath();
        ctx.arc(padX + dotR, curY + benefitFont * 0.56, dotR, 0, Math.PI * 2);
        ctx.fillStyle = isLight ? '#005aab' : '#38bdf8';
        ctx.fill();

        // Crisp checkmark inside dot
        ctx.strokeStyle = isLight ? '#ffffff' : '#00244a';
        ctx.lineWidth = Math.max(2.5, 3 * scale);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(padX + dotR - 4.5 * scale, curY + benefitFont * 0.56);
        ctx.lineTo(padX + dotR - 1 * scale, curY + benefitFont * 0.56 + 3.5 * scale);
        ctx.lineTo(padX + dotR + 5 * scale, curY + benefitFont * 0.56 - 4 * scale);
        ctx.stroke();

        ctx.fillStyle = isLight ? '#1e293b' : '#f8fafc';
        const bLines = wrapCanvasText(ctx, item, contentMaxW - Math.round(44 * scale), 2);
        bLines.forEach((bl, bIdx) => {
          ctx.fillText(bl, padX + Math.round(36 * scale), curY + bIdx * benefitFont * 1.32);
        });
        curY += Math.round(bLines.length * benefitFont * 1.32 + 14 * scale);
      }

      // Right-side visual showcase inset card for 16:9 widescreen Banner
      if (aspect === '16:9' && bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
        const cardW = Math.round(W * 0.28);
        const cardH = Math.round(H * 0.58);
        const cardX = W - padX - cardW;
        const cardY = Math.round((H - (showContactBar ? 118 : 0) - cardH) / 2);
        ctx.save();
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 22);
        ctx.clip();
        const ir = bgImg.naturalWidth / bgImg.naturalHeight;
        const cr = cardW / cardH;
        let dw = cardW;
        let dh = cardH;
        let ox = cardX;
        let oy = cardY;
        if (ir > cr) {
          dw = cardH * ir;
          ox = cardX + (cardW - dw) / 2;
        } else {
          dh = cardW / ir;
          oy = cardY + (cardH - dh) / 2;
        }
        ctx.drawImage(bgImg, ox, oy, dw, dh);
        ctx.restore();

        ctx.save();
        drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 22);
        ctx.strokeStyle = isLight ? 'rgba(0, 90, 171, 0.28)' : 'rgba(255, 255, 255, 0.35)';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.restore();
      }

      // Contact Footer Bar
      const footerH = showContactBar ? Math.round((aspect === '9:16' ? 210 : 128) * scale) : 0;
      if (showContactBar) {
        const fy = H - footerH;
        ctx.fillStyle = isLight ? '#004280' : 'rgba(2, 20, 44, 0.88)';
        ctx.fillRect(0, fy, W, footerH);

        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(0, fy, W, 4);

        const textTop = fy + Math.round(footerH * 0.22);
        ctx.font = `700 ${Math.round((aspect === '9:16' ? 30 : 23) * scale)}px "Inter", "Segoe UI", sans-serif`;
        ctx.fillStyle = '#ffffff';
        ctx.fillText(
          `${contactName.trim() || 'Chuyên viên VNPT'}  ·  ${contactPhone.trim() || 'Liên hệ Zalo'}`,
          padX,
          textTop
        );

        ctx.font = `500 ${Math.round((aspect === '9:16' ? 24 : 18) * scale)}px "Inter", "Segoe UI", sans-serif`;
        ctx.fillStyle = '#bae6fd';
        ctx.fillText(
          contactUnit.trim() || 'VNPT — Tập đoàn Bưu chính Viễn thông Việt Nam',
          padX,
          textTop + Math.round((aspect === '9:16' ? 46 : 36) * scale)
        );

        // CTA button badge in footer
        if (copy.ctaText.trim()) {
          const ctaFont = Math.round((aspect === '9:16' ? 24 : 19) * scale);
          ctx.font = `700 ${ctaFont}px "Inter", "Segoe UI", sans-serif`;
          const ctaW = Math.min(W - padX * 2, ctx.measureText(copy.ctaText).width + 44);
          const ctaH = Math.round(48 * scale);
          const ctaX = aspect === '9:16' ? padX : W - padX - ctaW;
          const ctaY =
            aspect === '9:16' ? fy + footerH - ctaH - 28 : fy + Math.round((footerH - ctaH) / 2);

          drawRoundedRect(ctx, ctaX, ctaY, ctaW, ctaH, 10);
          ctx.fillStyle = '#ffffff';
          ctx.fill();
          ctx.fillStyle = '#005aab';
          ctx.textBaseline = 'middle';
          ctx.fillText(copy.ctaText, ctaX + 22, ctaY + ctaH / 2 + 1);
          ctx.textBaseline = 'top';
        }
      }
    },
    [aspect, theme, copy, showContactBar, contactName, contactPhone, contactUnit]
  );

  useEffect(() => {
    const src = activeBg.src;
    const cached = loadedBgImgRef.current[src];
    if (cached && cached.complete) {
      renderCanvas(cached);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      loadedBgImgRef.current[src] = img;
      renderCanvas(img);
    };
    img.onerror = () => {
      renderCanvas(null);
    };
    img.src = src;
  }, [activeBg.src, renderCanvas]);

  const handleSelectPreset = (preset: PosterPreset) => {
    setSelectedPresetKey(preset.key);
    setBgId(preset.defaultBgId);
    setPromoMessage(preset.defaultPromo);
    setTargetAudience(preset.defaultAudience);
  };

  const persistHistory = (nextEntry: SavedPosterDraft) => {
    setHistory((prev) => {
      const updated = [nextEntry, ...prev.filter((i) => i.id !== nextEntry.id)].slice(0, 6);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // ignore storage quota
      }
      return updated;
    });
  };

  const handleGenerateCopy = async (isRefinement = false) => {
    if (generating) return;
    if (isRefinement && !editInstruction.trim()) {
      showToast('Hãy nhập yêu cầu chỉnh sửa nội dung poster trước khi áp dụng.', 'warning');
      return;
    }
    setGenerating(true);
    try {
      const result = await requestAiPosterCopy({
        serviceKey: activePreset.key,
        serviceLabel: activePreset.label,
        promoMessage,
        targetAudience,
        tone: theme === 'executive-light' ? 'Trang trọng, doanh nghiệp' : 'Công nghệ số hiện đại, năng động',
        editInstruction: isRefinement ? editInstruction.trim() : undefined,
        previousCopy: isRefinement ? copy : undefined,
        senderName: contactName,
        senderPhone: contactPhone,
        unitName: contactUnit,
      });
      setCopy(result);
      if (isRefinement) {
        setEditInstruction('');
      }
      persistHistory({
        id: `poster_${Date.now()}`,
        serviceLabel: activePreset.label,
        aspect,
        theme,
        bgId,
        copy: result,
        createdAt: new Date().toISOString(),
      });
      showToast(
        isRefinement
          ? 'AI đã cập nhật lại nội dung Poster theo yêu cầu của bạn.'
          : `AI đã sáng tạo xong Poster ${activePreset.label} & bài đăng Zalo!`,
        'success'
      );
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể tạo nội dung Poster AI.', 'error');
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png', 1.0);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `Poster_${activePreset.key}_${aspect.replace(':', 'x')}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast('Đã tải xuống Poster VNPT độ phân giải cao (.PNG)!', 'success');
    } catch {
      showToast('Không thể xuất ảnh PNG từ canvas.', 'error');
    }
  };

  const handleCopyCaption = async () => {
    if (!copy.zaloCaption.trim()) return;
    try {
      await navigator.clipboard.writeText(copy.zaloCaption);
      setCopiedCaption(true);
      setTimeout(() => setCopiedCaption(false), 1800);
      showToast('Đã sao chép bài đăng Zalo kèm hashtag VNPT!', 'success');
    } catch {
      showToast('Không thể sao chép tự động.', 'warning');
    }
  };

  return (
    <div className="p-3 sm:p-5 space-y-4 flex-1 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Thiết kế Poster &amp; Bài đăng Zalo VNPT
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Chọn dịch vụ để AI viết nội dung, xem trước ảnh HD và tải PNG gửi khách hàng.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadPng}
          className="h-9 sm:h-8 px-3.5 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Tải Poster PNG</span>
        </button>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-5 flex-1">
        {/* Left Controls (5 cols) */}
        <div className="xl:col-span-5 space-y-3.5">
          {/* 1. Service Presets */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-2.5">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#005aab]" />
              <span>1. Chọn dịch vụ VNPT cần quảng bá</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {POSTER_PRESETS.map((preset) => {
                const active = preset.key === selectedPresetKey;
                return (
                  <button
                    key={preset.key}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-2.5 py-2 rounded-lg text-left text-xs font-semibold border transition cursor-pointer ${
                      active
                        ? 'bg-[#005aab] text-white border-[#005aab] shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-[#005aab]/50'
                    }`}
                  >
                    <span className="line-clamp-1">{preset.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Ưu đãi / Thông điệp trọng tâm tháng này
                </label>
                <textarea
                  rows={2}
                  value={promoMessage}
                  onChange={(e) => setPromoMessage(e.target.value)}
                  placeholder="VD: Giảm 20% khi gia hạn 3 năm, tặng kèm USB Token..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#005aab] focus:ring-2 focus:ring-[#005aab]/15 resize-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Khách hàng mục tiêu
                </label>
                <input
                  type="text"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:border-[#005aab]"
                />
              </div>
            </div>

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateCopy(false)}
              className="w-full h-9 px-3 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {generating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>AI đang sáng tạo nội dung Poster...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>AI Sáng tạo Poster &amp; Bài đăng Zalo</span>
                </>
              )}
            </button>
          </div>

          {/* 2. Format, Theme & VNPT Artwork Selector */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
            <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[#005aab]" />
              <span>2. Khổ ảnh, Tông màu &amp; Hình nền VNPT</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(['1:1', '16:9', '9:16'] as PosterAspect[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => setAspect(ratio)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                    aspect === ratio
                      ? 'bg-blue-50 text-[#005aab] border-[#005aab]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {ASPECT_DIMENSIONS[ratio].label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {[
                { id: 'executive-light' as const, label: 'Tối giản sáng' },
                { id: 'royal-blue' as const, label: 'Xanh VNPT trầm' },
                { id: 'cyber-cyan' as const, label: 'Xanh hiện đại' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                    theme === t.id
                      ? 'bg-blue-50 text-[#005aab] border-[#005aab]'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <div className="text-[11px] font-semibold text-slate-600 mb-1.5 flex items-center gap-1">
                <ImageIcon className="w-3 h-3 text-[#005aab]" />
                <span>Chọn ảnh nền thương hiệu VNPT</span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {BG_OPTIONS.map((bg) => {
                  const isSel = bg.id === bgId;
                  return (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setBgId(bg.id)}
                      className={`group relative rounded-lg overflow-hidden border text-left transition cursor-pointer aspect-[16/10] ${
                        isSel
                          ? 'border-[#005aab] ring-2 ring-[#005aab]/25'
                          : 'border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <img
                        src={bg.src}
                        alt={bg.label}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-medium text-white truncate">
                        {bg.label}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3. Contact Footer & Manual Quick Edit */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                3. Thông tin nhân viên trên Poster
              </span>
              <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showContactBar}
                  onChange={(e) => setShowContactBar(e.target.checked)}
                  className="rounded text-[#005aab] focus:ring-[#005aab]"
                />
                <span>Hiển thị chân trang</span>
              </label>
            </div>

            {showContactBar && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  placeholder="Họ tên nhân viên"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                />
                <input
                  type="text"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="SĐT / Zalo tư vấn"
                  className="h-8 px-2.5 rounded-lg border border-slate-300 text-xs font-mono text-slate-900"
                />
                <input
                  type="text"
                  value={contactUnit}
                  onChange={(e) => setContactUnit(e.target.value)}
                  placeholder="Đơn vị VNPT"
                  className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900"
                />
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 space-y-2">
              <div className="text-[11px] font-semibold text-slate-600">
                Chỉnh sửa nhanh bằng lệnh AI (hoặc sửa trực tiếp bên dưới)
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={editInstruction}
                  onChange={(e) => setEditInstruction(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleGenerateCopy(true);
                    }
                  }}
                  placeholder="VD: Viết ngắn gọn hơn, nhấn mạnh hỗ trợ tận nơi 24/7..."
                  className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 text-xs text-slate-900 focus:outline-none focus:border-[#005aab]"
                />
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => void handleGenerateCopy(true)}
                  className="h-8 px-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Sửa AI</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Live HD Poster Preview & Export (7 cols) */}
        <div className="xl:col-span-7 space-y-3.5 flex flex-col">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-slate-900">
                  Xem trước Poster HD ({ASPECT_DIMENSIONS[aspect].width} ×{' '}
                  {ASPECT_DIMENSIONS[aspect].height} px)
                </div>
                <div className="text-[11px] text-slate-500">
                  Chữ tiếng Việt có dấu sắc nét 100% — sẵn sàng gửi Zalo hoặc đăng Facebook
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleDownloadPng}
                  className="h-8 px-3.5 rounded-lg bg-[#005aab] hover:bg-[#00488a] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Tải Poster PNG</span>
                </button>
              </div>
            </div>

            <div className="flex items-center justify-center rounded-xl bg-slate-200/70 p-3 border border-slate-200 overflow-hidden">
              <canvas
                ref={canvasRef}
                className={`rounded-lg shadow-lg bg-[#00315f] max-w-full ${
                  aspect === '9:16'
                    ? 'max-h-[460px] w-auto'
                    : aspect === '16:9'
                      ? 'w-full h-auto max-h-[380px]'
                      : 'max-h-[430px] w-auto'
                }`}
              />
            </div>

            {/* Inline direct text fine-tuning */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tiêu đề chính trên Poster
                </label>
                <input
                  type="text"
                  value={copy.headline}
                  onChange={(e) => setCopy((prev) => ({ ...prev, headline: e.target.value }))}
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Điểm nhấn ưu đãi / Giá
                </label>
                <input
                  type="text"
                  value={copy.priceHighlight}
                  onChange={(e) =>
                    setCopy((prev) => ({ ...prev, priceHighlight: e.target.value }))
                  }
                  className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>
            </div>
          </div>

          {/* Ready-to-post Zalo Caption */}
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-900">
                Bài đăng Zalo / Facebook đi kèm Poster
              </span>
              <button
                type="button"
                onClick={() => void handleCopyCaption()}
                className="h-7 px-2.5 rounded-md bg-slate-50 hover:bg-blue-50 border border-slate-200 text-xs font-semibold text-[#005aab] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {copiedCaption ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span className="text-emerald-700">Đã sao chép</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Chép bài đăng</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              rows={4}
              value={copy.zaloCaption}
              onChange={(e) => setCopy((prev) => ({ ...prev, zaloCaption: e.target.value }))}
              className="w-full p-2.5 rounded-lg border border-slate-200 bg-slate-50/50 text-xs text-slate-800 leading-relaxed focus:outline-none focus:border-[#005aab]"
            />
          </div>

          {/* Recent Poster History */}
          {history.length > 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
              <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-slate-500" />
                <span>Poster đã tạo gần đây ({history.length})</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setAspect(item.aspect);
                      setTheme(item.theme);
                      setBgId(item.bgId);
                      setCopy(item.copy);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-blue-50 border border-slate-200 text-[11px] font-medium text-slate-700 hover:text-[#005aab] transition cursor-pointer max-w-[240px] truncate"
                  >
                    {item.serviceLabel}: {item.copy.headline}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
