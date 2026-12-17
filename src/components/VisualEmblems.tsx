import React, { useState } from 'react';
import {
  Building2,
  ClipboardList,
  FileText,
  Sparkles,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import workspaceHeroImg from '../assets/images/vnpt_toon_office_1797508345848.jpg';
import vnptLoginBannerImg from '../assets/images/vnpt_toon_office_1797508345848.jpg';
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
  imageSrc: string;
  imageAlt: string;
  eyebrow: string;
  title: string;
  subtitle?: string;
  rightSlot?: React.ReactNode;
  compact?: boolean;
  slim?: boolean;
  className?: string;
}

export const VnptBrandBanner: React.FC<VnptBrandBannerProps> = ({
  imageSrc,
  imageAlt,
  eyebrow,
  title,
  subtitle,
  rightSlot,
  compact = false,
  slim = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (slim) {
    return (
      <div
        className={`vnpt-brand-banner relative overflow-hidden rounded-xl border border-sky-200/80 bg-gradient-to-r from-[#f4f9fe] via-white to-[#eef6fd] text-slate-900 shadow-2xs flex items-stretch min-h-[60px] sm:min-h-[66px] ${className}`}
      >
        <div className="flex-1 min-w-0 px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {!imgFailed && (
              <div className="vnpt-artwork-frame relative sm:hidden w-20 h-12 rounded-lg overflow-hidden border border-sky-200/80 bg-sky-50 shrink-0">
                <img
                  src={imageSrc}
                  alt={imageAlt}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="vnpt-artwork-img w-full h-full object-cover object-center select-none"
                />
              </div>
            )}
            <div className="min-w-0">
              <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-[#005aab] truncate">
                {eyebrow}
              </div>
              <h3 className="text-xs sm:text-[13.5px] font-bold text-slate-900 leading-snug truncate mt-0.5">
                {title}
              </h3>
              {subtitle && (
                <p className="hidden xl:block text-[11px] text-slate-500 truncate mt-0.5">
                  {subtitle}
                </p>
              )}
            </div>
          </div>
          {rightSlot && (
            <div className="shrink-0 flex flex-wrap items-center gap-1.5">{rightSlot}</div>
          )}
        </div>

        {!imgFailed && (
          <div className="vnpt-artwork-frame hidden sm:block relative w-40 md:w-52 lg:w-64 shrink-0 overflow-hidden bg-[#edf6fd] border-l border-sky-100/90">
            <img
              src={imageSrc}
              alt={imageAlt}
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="vnpt-artwork-img w-full h-full object-cover object-center select-none"
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      className={`vnpt-brand-banner relative overflow-hidden rounded-xl border border-sky-200/80 bg-gradient-to-r from-[#f4f9fe] via-white to-[#edf6fd] text-slate-900 shadow-2xs flex items-stretch ${
        compact ? 'min-h-[68px]' : 'min-h-[88px] sm:min-h-[96px]'
      } ${className}`}
    >
      <div
        className={`flex-1 min-w-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
          compact ? 'px-3.5 py-2' : 'px-4 py-3'
        }`}
      >
        <div className="min-w-0 max-w-2xl">
          <div className="text-[10px] font-bold uppercase tracking-[0.09em] text-[#005aab]">
            {eyebrow}
          </div>
          <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug mt-0.5 truncate">
            {title}
          </h3>
          {subtitle && (
            <p className="hidden md:block text-[11px] text-slate-600 mt-0.5 leading-snug line-clamp-1">
              {subtitle}
            </p>
          )}
        </div>
        {rightSlot && <div className="shrink-0 flex flex-wrap items-center gap-1.5">{rightSlot}</div>}
      </div>

      {!imgFailed && (
        <div className="vnpt-artwork-frame hidden sm:block relative w-44 md:w-56 lg:w-72 shrink-0 overflow-hidden bg-[#edf6fd] border-l border-sky-100">
          <img
            src={imageSrc}
            alt={imageAlt}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="vnpt-artwork-img w-full h-full object-cover object-center select-none"
          />
        </div>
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
  compact = true,
  className = '',
}) => {
  const [failedIds, setFailedIds] = useState<Record<string, boolean>>({});

  return (
    <div
      className={`flex md:grid md:grid-cols-3 gap-2 overflow-x-auto md:overflow-visible snap-x snap-mandatory no-scrollbar pb-0.5 md:pb-0 ${className}`}
    >
      {VNPT_SERVICE_VISUAL_PILLARS.map((pillar) => {
        const isSelected = activePillarId === pillar.id;
        const count = countsByPillar?.[pillar.id];

        if (compact) {
          return (
            <button
              key={pillar.id}
              type="button"
              onClick={() => onSelectPillar?.(pillar)}
              title={`${pillar.title} — ${pillar.subtitle}`}
              className={`group relative overflow-hidden rounded-xl border text-left transition-all duration-150 cursor-pointer bg-white min-w-[244px] w-[76vw] max-w-[280px] shrink-0 snap-start md:w-auto md:min-w-0 md:max-w-none h-[62px] sm:h-[66px] flex items-stretch ${
                isSelected
                  ? 'border-[#005aab] bg-blue-50 ring-1 ring-[#005aab]/25 shadow-2xs'
                  : 'border-slate-200 hover:border-sky-300 hover:shadow-2xs'
              }`}
            >
              <div className="vnpt-artwork-frame relative w-[104px] sm:w-[116px] h-full shrink-0 overflow-hidden bg-sky-50 border-r border-slate-100">
                {!failedIds[pillar.id] && (
                  <img
                    src={pillar.image}
                    alt={pillar.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() =>
                      setFailedIds((prev) => ({
                        ...prev,
                        [pillar.id]: true,
                      }))
                    }
                    className="vnpt-artwork-img w-full h-full object-cover object-center transition-transform duration-200 group-hover:scale-105 select-none"
                  />
                )}
              </div>

              <div className="px-2.5 py-1.5 flex-1 min-w-0 flex flex-col justify-between">
                <div className="min-w-0">
                  <div className="text-[11.5px] sm:text-xs font-bold text-slate-900 group-hover:text-[#005aab] transition-colors truncate leading-tight">
                    {pillar.title}
                  </div>
                  <div className="text-[10.5px] text-slate-500 truncate leading-tight mt-0.5">
                    {pillar.subtitle}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-1.5 text-[10.5px] leading-none">
                  <span className="font-semibold text-[#005aab] truncate">
                    {isSelected ? 'Đang lọc · Bỏ lọc' : 'Lọc nhóm'}
                  </span>
                  {typeof count === 'number' && (
                    <span
                      className={`font-bold tabular-nums shrink-0 ${
                        isSelected ? 'text-[#005aab]' : 'text-slate-700'
                      }`}
                    >
                      {count} {countSuffix}
                    </span>
                  )}
                </div>
              </div>
            </button>
          );
        }

        return (
          <button
            key={pillar.id}
            type="button"
            onClick={() => onSelectPillar?.(pillar)}
            className={`group relative overflow-hidden rounded-xl border text-left transition-all duration-200 cursor-pointer bg-white min-w-[235px] w-[74vw] max-w-[265px] shrink-0 snap-start md:w-auto md:min-w-0 md:max-w-none ${
              isSelected
                ? 'border-[#005aab] ring-2 ring-[#005aab]/15 shadow-xs'
                : 'border-slate-200 hover:border-slate-300 hover:shadow-xs'
            }`}
          >
            <div className="flex items-stretch h-full">
              <div className="vnpt-artwork-frame relative w-20 sm:w-24 shrink-0 overflow-hidden bg-slate-100 border-r border-slate-100">
                {!failedIds[pillar.id] && (
                  <img
                    src={pillar.image}
                    alt={pillar.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() =>
                      setFailedIds((prev) => ({
                        ...prev,
                        [pillar.id]: true,
                      }))
                    }
                    className="vnpt-artwork-img w-full h-full object-cover transition-transform duration-300 group-hover:scale-105 select-none"
                  />
                )}
              </div>

              <div className="p-2.5 flex-1 min-w-0 flex flex-col justify-between gap-1">
                <div>
                  <span className="text-xs font-bold text-slate-900 group-hover:text-[#005aab] transition-colors line-clamp-1">
                    {pillar.title}
                  </span>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-snug line-clamp-1">
                    {pillar.subtitle}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px]">
                  <span className="font-semibold text-[#005aab]">
                    {isSelected ? 'Đang lọc' : 'Xem nhóm'}
                  </span>
                  {typeof count === 'number' && (
                    <span className="font-semibold text-slate-600 tabular-nums">
                      {count} {countSuffix}
                    </span>
                  )}
                </div>
              </div>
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
