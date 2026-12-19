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

      {/* Bottom waterline: Cute 4-animal surfing squad gliding back & forth */}

      {/* 1. Surfing Duck (Yellow duck on sky-white board) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '18s', '--surf-delay': '0s', '--bob-dur': '1.45s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="vnpt-surf-bob inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 36 24"
              width="30"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              <path
                d="M1.5 20.5C3.5 18.8 5.2 21.2 7.2 19.6"
                stroke="#bae6fd"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.85"
              />
              <circle cx="4" cy="17.5" r="0.9" fill="#e0f2fe" opacity="0.8" />
              <path
                d="M7 19.8C12 18.4 23 18.2 31.5 19.3C33.2 19.5 34.4 18.9 35 18.2C33.8 20.7 31 21.8 26.5 21.9L10.5 21.6C8.5 21.5 7.3 20.8 7 19.8Z"
                fill="#ffffff"
                stroke="#38bdf8"
                strokeWidth="1"
              />
              <path d="M12.5 20.3H27.5" stroke="#0284c7" strokeWidth="1.1" strokeLinecap="round" />
              <path
                d="M17.2 17.4L16.5 19.3M21.4 17.4L22.2 19.3"
                stroke="#f97316"
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <ellipse cx="19" cy="14.2" rx="6.2" ry="4.1" fill="#facc15" />
              <path d="M13.2 13.5L10.6 11.4C11.4 13.6 11.7 15.1 13.4 15.8Z" fill="#facc15" />
              <path d="M16.2 13.8C17.4 11.8 20.1 11.6 21.3 13.2C19.8 14.9 17.5 15.2 16.2 13.8Z" fill="#eab308" />
              <circle cx="23.5" cy="8.4" r="3.9" fill="#fde047" />
              <path d="M22.5 4.7C22.8 3.2 24.3 3.1 24.4 4.5" stroke="#facc15" strokeWidth="1.2" strokeLinecap="round" />
              <path d="M26.9 7.8L30.8 8.4C31.2 8.5 31.2 9.4 30.6 9.6L26.8 10Z" fill="#f97316" />
              <circle cx="25.1" cy="7.6" r="0.95" fill="#0f172a" />
              <circle cx="25.4" cy="7.3" r="0.32" fill="#ffffff" />
            </svg>
          </span>
        </span>
      </div>

      {/* 2. Surfing Penguin (Cute penguin on coral-red board) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '22s', '--surf-delay': '-11s', '--bob-dur': '1.65s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="vnpt-surf-bob inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 36 24"
              width="30"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              <path
                d="M1.5 20.6C3.4 19 5.3 21.1 7.1 19.7"
                stroke="#bae6fd"
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity="0.85"
              />
              <circle cx="3.8" cy="17.8" r="0.85" fill="#e0f2fe" opacity="0.8" />
              {/* Coral surfboard */}
              <path
                d="M7 19.9C12 18.5 23 18.3 31.5 19.4C33.2 19.6 34.4 19 35 18.3C33.8 20.8 31 21.9 26.5 22L10.5 21.7C8.5 21.6 7.3 20.9 7 19.9Z"
                fill="#fb7185"
                stroke="#ffffff"
                strokeWidth="0.9"
              />
              <path d="M13 20.4H27.5" stroke="#fff1f2" strokeWidth="1.1" strokeLinecap="round" />
              {/* Orange feet */}
              <path
                d="M17.5 18L16.8 19.4M22 18L22.8 19.4"
                stroke="#f97316"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
              {/* Penguin body */}
              <ellipse cx="19.8" cy="12.8" rx="4.7" ry="5.8" fill="#1e293b" />
              {/* White belly */}
              <ellipse cx="21" cy="13.6" rx="3.1" ry="4.4" fill="#f8fafc" />
              {/* Raised flipper */}
              <path d="M16.2 12.2C13.8 10.6 12.8 12.4 14.8 14.3L16.9 14.6Z" fill="#0f172a" />
              {/* Penguin head */}
              <circle cx="20.4" cy="6.8" r="3.6" fill="#1e293b" />
              <circle cx="21.9" cy="7" r="1.7" fill="#f8fafc" />
              {/* Cute scarf */}
              <path d="M16.8 9.8C19.2 10.6 22.2 10.5 23.9 9.7" stroke="#38bdf8" strokeWidth="1.6" strokeLinecap="round" />
              {/* Beak */}
              <path d="M23.7 6.8L27.1 7.6L23.6 8.5Z" fill="#fb923c" />
              {/* Eye */}
              <circle cx="22.1" cy="6.6" r="0.85" fill="#0f172a" />
              <circle cx="22.35" cy="6.35" r="0.28" fill="#ffffff" />
            </svg>
          </span>
        </span>
      </div>

      {/* 3. Surfing Ginger Cat (Cheerful kitty on mint-emerald board) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '25s', '--surf-delay': '-6s', '--bob-dur': '1.55s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="vnpt-surf-bob inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 36 24"
              width="30"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              <path
                d="M1.4 20.6C3.3 19.1 5.1 21.1 7 19.6"
                stroke="#bae6fd"
                strokeWidth="1.35"
                strokeLinecap="round"
                opacity="0.82"
              />
              {/* Mint surfboard */}
              <path
                d="M7 19.8C12 18.5 23 18.3 31.5 19.3C33.2 19.5 34.4 18.9 35 18.2C33.8 20.7 31 21.8 26.5 21.9L10.5 21.6C8.5 21.5 7.3 20.8 7 19.8Z"
                fill="#34d399"
                stroke="#ecfdf5"
                strokeWidth="0.9"
              />
              <path d="M12.5 20.3H27.2" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" />
              {/* Curled tail */}
              <path
                d="M13.8 14.8C10.5 13.8 10.2 10.2 12.6 9.5"
                stroke="#fb923c"
                strokeWidth="1.9"
                strokeLinecap="round"
              />
              {/* Cat body & paws */}
              <ellipse cx="18.8" cy="14.7" rx="5.5" ry="3.7" fill="#fb923c" />
              <path
                d="M16.2 17.4L15.8 19.4M21.8 17.4L22.5 19.4"
                stroke="#fed7aa"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
              {/* Cat head + pointy ears */}
              <path d="M20.3 6.6L21 3.3L23.3 5.7Z" fill="#f97316" />
              <path d="M24.2 5.6L26.5 3.3L27.1 6.7Z" fill="#f97316" />
              <circle cx="23.6" cy="8.5" r="3.7" fill="#fb923c" />
              <ellipse cx="24.5" cy="9.4" rx="2.1" ry="1.5" fill="#fff7ed" />
              {/* Eyes + cute pink nose */}
              <circle cx="22.8" cy="7.8" r="0.8" fill="#0f172a" />
              <circle cx="25.6" cy="7.8" r="0.8" fill="#0f172a" />
              <circle cx="24.5" cy="9" r="0.55" fill="#fb7185" />
            </svg>
          </span>
        </span>
      </div>

      {/* 4. Surfing Sea Turtle (Happy green turtle on sunny gold board) */}
      <div
        className="vnpt-surf-lane hidden sm:block"
        style={{ '--surf-dur': '29s', '--surf-delay': '-16s', '--bob-dur': '1.8s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="vnpt-surf-bob inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 36 24"
              width="30"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              <path
                d="M1.6 20.5C3.5 19 5.2 21 7 19.7"
                stroke="#bae6fd"
                strokeWidth="1.35"
                strokeLinecap="round"
                opacity="0.82"
              />
              {/* Sunny gold surfboard */}
              <path
                d="M7 19.8C12 18.4 23 18.3 31.5 19.3C33.2 19.5 34.4 18.9 35 18.2C33.8 20.7 31 21.8 26.5 21.9L10.5 21.6C8.5 21.5 7.3 20.8 7 19.8Z"
                fill="#fbbf24"
                stroke="#fef3c7"
                strokeWidth="0.9"
              />
              <path d="M12.5 20.3H27.2" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" />
              {/* Turtle flippers */}
              <path
                d="M15.4 16.5L13.5 19.1M22.2 16.5L24.2 19"
                stroke="#4ade80"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
              {/* Turtle shell */}
              <path
                d="M12.8 16.5C12.8 11.4 16 8.8 19.4 8.8C22.8 8.8 25.4 11.4 25.4 16.5Z"
                fill="#16a34a"
                stroke="#86efac"
                strokeWidth="0.9"
              />
              <path
                d="M16.5 11.5L19.4 10.6L22.2 11.7M15.4 14.5H23.2"
                stroke="#bbf7d0"
                strokeWidth="0.85"
                strokeLinecap="round"
              />
              {/* Turtle head */}
              <circle cx="27.2" cy="12.2" r="2.7" fill="#4ade80" />
              <circle cx="28.3" cy="11.6" r="0.75" fill="#0f172a" />
              <circle cx="28.55" cy="11.35" r="0.24" fill="#ffffff" />
              <path d="M27.6 13.4C28.3 13.8 29 13.6 29.4 13.1" stroke="#14532d" strokeWidth="0.8" strokeLinecap="round" />
            </svg>
          </span>
        </span>
      </div>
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
