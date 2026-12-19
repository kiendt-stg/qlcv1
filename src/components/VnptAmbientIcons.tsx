import React from 'react';
import {
  Cloud,
  FileSignature,
  ReceiptText,
  Send,
  ShieldCheck,
  Sparkles,
  Wifi,
} from 'lucide-react';

/**
 * Lively GPU-composited VNPT digital icons & optical-fiber light streaks gliding
 * back and forth across the workspace header behind the z-10 nav bar.
 */
export const VnptHeaderAmbientIcons: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="vnpt-ambient-track pointer-events-none select-none absolute inset-0 overflow-hidden z-0 print:hidden"
    >
      {/* Lane 1: Paper plane gliding left <-> right */}
      <div className="vnpt-glide-lane vnpt-glide-a top-[5px]">
        <span className="inline-flex items-center justify-center text-sky-100/50 drop-shadow-xs">
          <Send className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 2: Cloud gliding right <-> left */}
      <div className="vnpt-glide-lane vnpt-glide-b top-[14px]">
        <span className="inline-flex items-center justify-center text-white/38">
          <Cloud className="w-4 h-4" />
        </span>
      </div>

      {/* Lane 3: Digital signature gliding left <-> right */}
      <div className="vnpt-glide-lane vnpt-glide-c bottom-[5px]">
        <span className="inline-flex items-center justify-center text-sky-200/45">
          <FileSignature className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 4: E-invoice gliding right <-> left */}
      <div className="vnpt-glide-lane vnpt-glide-d top-[9px]">
        <span className="inline-flex items-center justify-center text-sky-100/38">
          <ReceiptText className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 5: Fiber Wifi signal gliding left <-> right */}
      <div className="vnpt-glide-lane vnpt-glide-e top-[16px]">
        <span className="inline-flex items-center justify-center text-cyan-200/42">
          <Wifi className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 6: Verified CA Shield gliding right <-> left */}
      <div className="vnpt-glide-lane vnpt-glide-f bottom-[7px]">
        <span className="inline-flex items-center justify-center text-sky-100/40">
          <ShieldCheck className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 7: AI Sparkle gliding left <-> right */}
      <div className="vnpt-glide-lane vnpt-glide-g top-[6px]">
        <span className="inline-flex items-center justify-center text-amber-200/55">
          <Sparkles className="w-3 h-3" />
        </span>
      </div>

      {/* Bottom edge optical-fiber light beams racing back & forth */}
      <div className="vnpt-fiber-beam vnpt-fiber-beam-lr" />
      <div className="vnpt-fiber-beam vnpt-fiber-beam-rl" />
    </div>
  );
};

/**
 * Rich floating VNPT digital-transformation micro-badges, sweeping sheen, and
 * gentle orbiting signal ring inside both desktop & mobile login heroes.
 */
export const VnptHeroAmbientIcons: React.FC = () => {
  return (
    <>
      {/* Subtle diagonal light sheen sweeping across artwork */}
      <div
        aria-hidden="true"
        className="vnpt-hero-sheen pointer-events-none select-none absolute inset-0 z-[4] print:hidden"
      />

      {/* Soft orbiting signal ring in top-right sky */}
      <div
        aria-hidden="true"
        className="vnpt-orbit-ring pointer-events-none select-none absolute -top-6 -right-6 w-28 h-28 rounded-full border border-dashed border-sky-400/35 z-[4] print:hidden"
      >
        <span className="absolute top-1/2 -left-1.5 -translate-y-1/2 w-2.5 h-2.5 rounded-full bg-sky-400/75 shadow-sm" />
      </div>

      {/* Patrolling glass digital-transformation badges */}
      <div
        aria-hidden="true"
        className="vnpt-ambient-track pointer-events-none select-none absolute inset-x-0 top-0 h-[58%] overflow-hidden z-[5] print:hidden"
      >
        <div className="vnpt-glide-lane vnpt-hero-glide-1 top-[14%]">
          <span className="vnpt-floating-badge inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/82 backdrop-blur-xs border border-sky-200/85 text-[#005aab] shadow-xs">
            <Send className="w-3.5 h-3.5" />
          </span>
        </div>

        <div className="vnpt-glide-lane vnpt-hero-glide-2 top-[44%]">
          <span className="vnpt-floating-badge inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/78 backdrop-blur-xs border border-sky-200/85 text-[#0066cc] shadow-xs">
            <FileSignature className="w-3.5 h-3.5" />
          </span>
        </div>

        <div className="vnpt-glide-lane vnpt-hero-glide-3 top-[24%]">
          <span className="vnpt-floating-badge inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/78 backdrop-blur-xs border border-sky-200/85 text-sky-700 shadow-xs">
            <ReceiptText className="w-3 h-3" />
          </span>
        </div>

        <div className="vnpt-glide-lane vnpt-hero-glide-4 top-[54%]">
          <span className="vnpt-floating-badge inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/76 backdrop-blur-xs border border-sky-200/85 text-cyan-700 shadow-xs">
            <Cloud className="w-3.5 h-3.5" />
          </span>
        </div>

        <div className="vnpt-glide-lane vnpt-hero-glide-5 top-[34%]">
          <span className="vnpt-floating-badge inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/78 backdrop-blur-xs border border-sky-200/85 text-emerald-700 shadow-xs">
            <ShieldCheck className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>
    </>
  );
};

/**
 * Ambient drifting VNPT outline icons & soft cobalt orbs in the outer desktop
 * backdrop behind the login card.
 */
export const VnptLoginBackdropEffects: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="hidden sm:block pointer-events-none select-none fixed inset-0 overflow-hidden z-0 print:hidden"
    >
      {/* Two gentle floating ambient light orbs */}
      <div className="vnpt-ambient-orb vnpt-ambient-orb-a" />
      <div className="vnpt-ambient-orb vnpt-ambient-orb-b" />

      {/* Gently drifting outline digital icons across screen edges */}
      <div className="vnpt-glide-lane vnpt-bg-drift-1 top-[9%]">
        <span className="vnpt-backdrop-icon inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/60 border border-sky-200/60 text-[#005aab]/45 shadow-2xs">
          <Cloud className="w-4 h-4" />
        </span>
      </div>

      <div className="vnpt-glide-lane vnpt-bg-drift-2 top-[22%]">
        <span className="vnpt-backdrop-icon inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/55 border border-sky-200/60 text-[#005aab]/40 shadow-2xs">
          <Wifi className="w-4 h-4" />
        </span>
      </div>

      <div className="vnpt-glide-lane vnpt-bg-drift-3 bottom-[18%]">
        <span className="vnpt-backdrop-icon inline-flex items-center justify-center w-9 h-9 rounded-xl bg-white/60 border border-sky-200/60 text-[#005aab]/45 shadow-2xs">
          <FileSignature className="w-4 h-4" />
        </span>
      </div>

      <div className="vnpt-glide-lane vnpt-bg-drift-4 bottom-[8%]">
        <span className="vnpt-backdrop-icon inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/55 border border-sky-200/60 text-sky-600/45 shadow-2xs">
          <Send className="w-3.5 h-3.5" />
        </span>
      </div>

      <div className="vnpt-glide-lane vnpt-bg-drift-5 top-[50%]">
        <span className="vnpt-backdrop-icon inline-flex items-center justify-center w-8 h-8 rounded-xl bg-white/55 border border-sky-200/60 text-emerald-600/40 shadow-2xs">
          <ShieldCheck className="w-4 h-4" />
        </span>
      </div>
    </div>
  );
};
