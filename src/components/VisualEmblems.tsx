import React from 'react';
import {
  Building2,
  ClipboardList,
  FileText,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import workspaceHeroImg from '../assets/images/vnpt_toon_office_1797508345848.jpg';
import vnptLoginBannerImg from '../assets/images/vnpt_digital_transform_1797652775649.jpg';
import vnptAiBannerImg from '../assets/images/vnpt_toon_ai_1797508350523.jpg';
import vnptContractsBannerImg from '../assets/images/vnpt_toon_docs_1797508349661.jpg';
import vnptSvcCaImg from '../assets/images/vnpt_toon_ca_1797508349543.jpg';
import vnptSvcInvoiceImg from '../assets/images/vnpt_toon_invoice_1797508350816.jpg';
import vnptSvcCloudImg from '../assets/images/vnpt_toon_cloud_1797508349500.jpg';

export const WORKSPACE_HERO_IMAGE = workspaceHeroImg;
export const VNPT_LOGIN_BANNER_IMAGE = vnptLoginBannerImg;
export const VNPT_AI_BANNER_IMAGE = vnptAiBannerImg;
export const VNPT_CONTRACTS_BANNER_IMAGE = vnptContractsBannerImg;
export const VNPT_SVC_CA_IMAGE = vnptSvcCaImg;
export const VNPT_SVC_INVOICE_IMAGE = vnptSvcInvoiceImg;
export const VNPT_SVC_CLOUD_IMAGE = vnptSvcCloudImg;

export interface VnptServiceVisualItem {
  id: 'ca' | 'invoice' | 'cloud';
  title: string;
  subtitle: string;
  keywords: string[];
  image: string;
  accentGradient: string;
}

export const VNPT_SERVICE_VISUAL_PILLARS: VnptServiceVisualItem[] = [
  {
    id: 'ca',
    title: 'Chữ ký số VNPT-CA & SmartCA',
    subtitle: 'Ký số USB Token & ký số từ xa trên di động chuẩn pháp lý Bộ TT&TT',
    keywords: ['ca', 'smartca', 'chữ ký', 'chuky', 'token'],
    image: vnptSvcCaImg,
    accentGradient: 'from-sky-50 to-blue-50',
  },
  {
    id: 'invoice',
    title: 'Hóa đơn điện tử & VNPT-BHXH',
    subtitle: 'VNPT-Invoice, Biên lai điện tử, Kê khai Thuế & Bảo hiểm xã hội số',
    keywords: ['invoice', 'hóa đơn', 'hddt', 'biên lai', 'bhxh', 'thuế'],
    image: vnptSvcInvoiceImg,
    accentGradient: 'from-slate-50 to-sky-50',
  },
  {
    id: 'cloud',
    title: 'FiberVNN & Hạ tầng VNPT Cloud',
    subtitle: 'Cáp quang doanh nghiệp tốc độ cao, SmartCloud, Tổng đài & eContract',
    keywords: ['fiber', 'internet', 'cloud', 'mạng', 'econtract', 'tổng đài', 'vps'],
    image: vnptSvcCloudImg,
    accentGradient: 'from-sky-50 to-blue-50',
  },
];

export type EmblemKind = 'ledger' | 'contract' | 'ai' | 'finance' | 'hero';

const EMBLEM_CONFIG: Record<
  EmblemKind,
  {
    icon: LucideIcon;
    label: string;
    surfaceClass: string;
  }
> = {
  ledger: {
    icon: ClipboardList,
    label: 'Bảng công việc VNPT',
    surfaceClass: 'bg-sky-50/80 text-[#005aab] border-sky-200/70',
  },
  contract: {
    icon: FileText,
    label: 'Kho hợp đồng và mẫu',
    surfaceClass: 'bg-slate-100/90 text-slate-700 border-slate-200/80',
  },
  ai: {
    icon: Sparkles,
    label: 'Trợ lý AI thông minh',
    surfaceClass: 'bg-sky-50/80 text-[#005aab] border-sky-200/70',
  },
  finance: {
    icon: Wallet,
    label: 'Tài chính và Phiếu lương',
    surfaceClass: 'bg-slate-100/90 text-slate-700 border-slate-200/80',
  },
  hero: {
    icon: Building2,
    label: 'Không gian làm việc số VNPT',
    surfaceClass: 'bg-sky-50/80 text-[#005aab] border-sky-200/70',
  },
};

interface IllustratedEmblemProps {
  kind: EmblemKind;
  size?: number;
  className?: string;
  rounded?: 'md' | 'lg' | 'xl';
  alt?: string;
}

export const IllustratedEmblem: React.FC<IllustratedEmblemProps> = ({
  kind,
  size = 24,
  className = '',
  rounded = 'lg',
  alt,
}) => {
  const cfg = EMBLEM_CONFIG[kind];
  const Icon = cfg.icon;
  const iconSize = Math.max(12, Math.round(size * 0.56));
  const radiusClass =
    rounded === 'xl' ? 'rounded-xl' : rounded === 'md' ? 'rounded-md' : 'rounded-lg';

  return (
    <span
      className={`boat-emblem-frame inline-flex items-center justify-center shrink-0 border ${cfg.surfaceClass} ${radiusClass} ${className}`}
      style={{ width: size, height: size }}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
    >
      <Icon size={iconSize} strokeWidth={1.85} />
    </span>
  );
};

interface VnptBrandBannerProps {
  imageSrc?: string;
  imageAlt?: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  compact?: boolean;
  slim?: boolean;
  className?: string;
}

export const VnptBrandBanner: React.FC<VnptBrandBannerProps> = ({
  eyebrow,
  title,
  subtitle,
  rightSlot,
  compact = false,
  slim = false,
  className = '',
}) => {
  return (
    <div
      className={`vnpt-brand-banner rounded-lg border border-slate-200 bg-white text-slate-900 shadow-2xs flex flex-wrap items-center justify-between gap-2 ${
        slim || compact ? 'px-3 py-1.5' : 'px-3.5 py-2'
      } ${className}`}
    >
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <IllustratedEmblem kind="hero" size={slim || compact ? 22 : 26} rounded="md" />
        <div className="min-w-0 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-[#005aab] shrink-0">
            {eyebrow}
          </span>
          <h3 className="text-xs font-bold text-slate-900 leading-snug truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="hidden xl:block text-[11px] text-slate-500 truncate">
              · {subtitle}
            </p>
          )}
        </div>
      </div>
      {rightSlot && (
        <div className="shrink-0 flex flex-wrap items-center gap-1.5">{rightSlot}</div>
      )}
    </div>
  );
};

interface VnptServiceShowcaseStripProps {
  activePillarId?: string | null;
  countsByPillar?: Partial<Record<'ca' | 'invoice' | 'cloud', number>>;
  countSuffix?: string;
  onSelectPillar?: (pillar: VnptServiceVisualItem) => void;
  compact?: boolean;
  className?: string;
}

export const VnptServiceShowcaseStrip: React.FC<VnptServiceShowcaseStripProps> = ({
  activePillarId = null,
  countsByPillar,
  countSuffix = 'hồ sơ',
  onSelectPillar,
  className = '',
}) => {
  return (
    <div
      className={`flex md:grid md:grid-cols-3 gap-1.5 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar pb-0.5 md:pb-0 ${className}`}
    >
      {VNPT_SERVICE_VISUAL_PILLARS.map((pillar) => {
        const isSelected = activePillarId === pillar.id;
        const count = countsByPillar?.[pillar.id];

        return (
          <button
            key={pillar.id}
            type="button"
            onClick={() => onSelectPillar?.(pillar)}
            title={`${pillar.title} — ${pillar.subtitle}`}
            className={`group rounded-lg border text-left transition-colors duration-150 cursor-pointer min-w-[210px] w-[72vw] max-w-[255px] shrink-0 snap-start md:w-auto md:min-w-0 md:max-w-none px-2.5 py-1.5 flex items-center justify-between gap-2 ${
              isSelected
                ? 'border-[#005aab] bg-blue-50/90 ring-1 ring-[#005aab]/25 shadow-2xs'
                : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-slate-50/70'
            }`}
          >
            <div className="min-w-0 flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isSelected ? 'bg-[#005aab]' : 'bg-sky-400 group-hover:bg-[#005aab]'
                }`}
                aria-hidden="true"
              />
              <span className="text-[11.5px] font-semibold text-slate-800 group-hover:text-[#005aab] transition-colors truncate">
                {pillar.title}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 text-[11px] tabular-nums">
              {typeof count === 'number' && (
                <span
                  className={`font-bold ${
                    isSelected ? 'text-[#005aab]' : 'text-slate-600'
                  }`}
                >
                  {count} {countSuffix}
                </span>
              )}
              {isSelected && (
                <span className="text-[10px] font-semibold text-[#005aab]">· Bỏ lọc</span>
              )}
            </div>
          </button>
        );
      })}
    </div>
  );
};

export type RichBadgeTone =
  | 'blue'
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'slate';

const BADGE_TONE_STYLES: Record<RichBadgeTone, string> = {
  blue: 'bg-sky-50/80 text-[#005aab] border-sky-200/70',
  indigo: 'bg-slate-100/90 text-[#005aab] border-slate-200/80',
  emerald: 'bg-emerald-50/75 text-emerald-700 border-emerald-200/70',
  amber: 'bg-amber-50/75 text-amber-700 border-amber-200/70',
  rose: 'bg-rose-50/75 text-rose-700 border-rose-200/70',
  sky: 'bg-sky-50/80 text-[#005aab] border-sky-200/70',
  slate: 'bg-slate-100 text-slate-600 border-slate-200/80',
};

interface RichMenuBadgeProps {
  icon: LucideIcon;
  tone?: RichBadgeTone;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const RichMenuBadge: React.FC<RichMenuBadgeProps> = ({
  icon: Icon,
  tone = 'blue',
  size = 'sm',
  className = '',
}) => {
  const boxDim =
    size === 'xs'
      ? 'w-5 h-5 rounded-md'
      : size === 'md'
        ? 'w-7 h-7 rounded-lg'
        : 'w-6 h-6 rounded-md';
  const iconDim =
    size === 'xs' ? 'w-3 h-3' : size === 'md' ? 'w-4 h-4' : 'w-3.5 h-3.5';

  return (
    <span
      className={`boat-gloss-badge inline-flex items-center justify-center shrink-0 border ${BADGE_TONE_STYLES[tone]} ${boxDim} ${className}`}
      aria-hidden="true"
    >
      <Icon className={iconDim} strokeWidth={1.85} />
    </span>
  );
};
