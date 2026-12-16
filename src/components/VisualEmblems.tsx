import React, { useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import workspaceHeroImg from '../assets/images/vnpt_workspace_hero_1797408405031.jpg';
import iconWorkLedgerImg from '../assets/images/icon_work_ledger_1797408406195.jpg';
import iconContractVaultImg from '../assets/images/icon_contract_vault_1797408406980.jpg';
import iconAiAssistantImg from '../assets/images/icon_ai_assistant_1797408403345.jpg';
import iconFinancePayslipImg from '../assets/images/icon_finance_payslip_1797408407349.jpg';

export const WORKSPACE_HERO_IMAGE = workspaceHeroImg;

export type EmblemKind = 'ledger' | 'contract' | 'ai' | 'finance' | 'hero';

const EMBLEM_CONFIG: Record<
  EmblemKind,
  {
    src: string;
    alt: string;
    fallbackGradient: string;
    ringClass: string;
  }
> = {
  ledger: {
    src: iconWorkLedgerImg,
    alt: 'Biểu tượng Bảng công việc VNPT',
    fallbackGradient: 'from-sky-500 to-blue-700',
    ringClass: 'ring-blue-200/90',
  },
  contract: {
    src: iconContractVaultImg,
    alt: 'Biểu tượng Kho hợp đồng và mẫu',
    fallbackGradient: 'from-emerald-500 to-teal-700',
    ringClass: 'ring-emerald-200/90',
  },
  ai: {
    src: iconAiAssistantImg,
    alt: 'Biểu tượng Trợ lý AI thông minh',
    fallbackGradient: 'from-indigo-500 to-violet-700',
    ringClass: 'ring-indigo-200/90',
  },
  finance: {
    src: iconFinancePayslipImg,
    alt: 'Biểu tượng Tài chính và Phiếu lương',
    fallbackGradient: 'from-amber-400 to-blue-700',
    ringClass: 'ring-amber-200/90',
  },
  hero: {
    src: workspaceHeroImg,
    alt: 'Không gian làm việc số VNPT',
    fallbackGradient: 'from-blue-600 to-indigo-800',
    ringClass: 'ring-sky-200/90',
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
  const [imgFailed, setImgFailed] = useState(false);
  const cfg = EMBLEM_CONFIG[kind];
  const radiusClass =
    rounded === 'xl' ? 'rounded-xl' : rounded === 'md' ? 'rounded-md' : 'rounded-lg';

  return (
    <span
      className={`boat-emblem-frame inline-flex items-center justify-center shrink-0 overflow-hidden bg-gradient-to-br ${cfg.fallbackGradient} ring-1 ${cfg.ringClass} shadow-xs ${radiusClass} ${className}`}
      style={{ width: size, height: size }}
      aria-hidden={alt ? undefined : true}
    >
      {!imgFailed ? (
        <img
          src={cfg.src}
          alt={alt || cfg.alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover select-none"
        />
      ) : (
        <span className="w-2.5 h-2.5 rounded-full bg-white/85" />
      )}
    </span>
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
  blue: 'from-sky-500 via-[#005aab] to-blue-800 text-white shadow-blue-900/20 ring-blue-300/60',
  indigo: 'from-violet-500 via-indigo-600 to-indigo-800 text-white shadow-indigo-900/20 ring-indigo-300/60',
  emerald: 'from-teal-400 via-emerald-600 to-emerald-800 text-white shadow-emerald-900/20 ring-emerald-300/60',
  amber: 'from-amber-400 via-orange-500 to-amber-700 text-white shadow-amber-900/20 ring-amber-300/60',
  rose: 'from-rose-400 via-rose-600 to-red-800 text-white shadow-rose-900/20 ring-rose-300/60',
  sky: 'from-cyan-400 via-sky-500 to-blue-700 text-white shadow-sky-900/20 ring-sky-300/60',
  slate: 'from-slate-500 via-slate-600 to-slate-800 text-white shadow-slate-900/20 ring-slate-300/60',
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
      className={`boat-gloss-badge relative inline-flex items-center justify-center shrink-0 bg-gradient-to-br ${BADGE_TONE_STYLES[tone]} ring-1 shadow-xs overflow-hidden ${boxDim} ${className}`}
      aria-hidden="true"
    >
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/35 to-transparent"
        aria-hidden="true"
      />
      <Icon className={`${iconDim} relative z-[1] drop-shadow-[0_1px_1px_rgba(0,0,0,0.22)]`} />
    </span>
  );
};
