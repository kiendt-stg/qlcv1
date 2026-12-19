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

      {/* Playful Animated Animal Squad doing varied actions across the header */}

      {/* 1. Surfing Duck (Lướt ván) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '19s', '--surf-delay': '0s', '--bob-dur': '1.45s' } as React.CSSProperties}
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

      {/* 2. Soccer Puppy (Đá banh — running & dribbling a spinning football!) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '17s', '--surf-delay': '-8.5s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 42 24"
              width="35"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              {/* Running Puppy body with energetic bounce */}
              <g className="vnpt-run-bounce">
                {/* Wagging tail */}
                <path
                  d="M7.5 13.6C5 12 4.6 9.6 6.4 8.6"
                  stroke="#d97706"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                />
                {/* Back & front running legs */}
                <path
                  d="M11 16.5L8.2 20.6M13.8 16.8L12.6 21"
                  stroke="#b45309"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <path
                  d="M19.2 16.8L22.6 19.6M17.2 17L17.8 21"
                  stroke="#d97706"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                {/* Jersey + puppy torso */}
                <ellipse cx="14.6" cy="14.2" rx="6.2" ry="3.8" fill="#f59e0b" />
                {/* Cute blue VNPT-style sports jersey stripe */}
                <path
                  d="M11.8 11.1C14.2 10.4 16.8 10.6 18.8 11.7L18.2 16.9C15.8 17.5 13.3 17.4 11.2 16.6Z"
                  fill="#0284c7"
                />
                <path d="M13.4 11.4V16.8M16.2 11.4V16.8" stroke="#ffffff" strokeWidth="1" opacity="0.9" />
                {/* Puppy head + floppy ear */}
                <circle cx="21.4" cy="8.5" r="3.9" fill="#fbbf24" />
                <ellipse cx="19.3" cy="9.2" rx="1.4" ry="2.7" transform="rotate(14 19.3 9.2)" fill="#b45309" />
                <ellipse cx="23.4" cy="9.4" rx="1.8" ry="1.4" fill="#fef3c7" />
                <circle cx="22.8" cy="7.6" r="0.9" fill="#0f172a" />
                <circle cx="23.1" cy="7.3" r="0.3" fill="#ffffff" />
                <circle cx="25.1" cy="9.1" r="0.75" fill="#1e293b" />
              </g>

              {/* Spinning & bouncing Soccer Ball ahead of puppy */}
              <g className="vnpt-ball-dribble">
                <g className="vnpt-svg-spin">
                  <circle cx="33.5" cy="17.8" r="3.8" fill="#ffffff" stroke="#0f172a" strokeWidth="0.9" />
                  <polygon points="33.5,15.8 35.1,16.9 34.5,18.7 32.5,18.7 31.9,16.9" fill="#0f172a" />
                  <path
                    d="M33.5 14V15.8M35.1 16.9L36.9 16.4M34.5 18.7L35.6 20.5M32.5 18.7L31.4 20.5M31.9 16.9L30.1 16.4"
                    stroke="#0f172a"
                    strokeWidth="0.75"
                  />
                </g>
              </g>
            </svg>
          </span>
        </span>
      </div>

      {/* 3. Cycling Ginger Cat (Đạp xe — spinning wheels!) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '23s', '--surf-delay': '-5s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="vnpt-cycle-bob inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 40 24"
              width="34"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              {/* Rear wheel spinning */}
              <g className="vnpt-svg-spin-fast">
                <circle cx="11" cy="18.2" r="4.2" stroke="#e0f2fe" strokeWidth="1.5" fill="rgba(15,23,42,0.22)" />
                <path d="M11 14V22.4M6.8 18.2H15.2" stroke="#bae6fd" strokeWidth="0.8" />
                <circle cx="11" cy="18.2" r="1" fill="#ffffff" />
              </g>
              {/* Front wheel spinning */}
              <g className="vnpt-svg-spin-fast">
                <circle cx="29.5" cy="18.2" r="4.2" stroke="#e0f2fe" strokeWidth="1.5" fill="rgba(15,23,42,0.22)" />
                <path d="M29.5 14V22.4M25.3 18.2H33.7" stroke="#bae6fd" strokeWidth="0.8" />
                <circle cx="29.5" cy="18.2" r="1" fill="#ffffff" />
              </g>
              {/* Mint bicycle frame + handlebars */}
              <path
                d="M11 18.2L17.5 12.2H26.5L29.5 18.2M17.5 12.2L20.5 18.2H11M26.5 12.2L25.4 9.5H28.4"
                stroke="#34d399"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {/* Ginger cat rider */}
              <path d="M13 11.6C10.4 10.6 10.5 8 12.6 7.5" stroke="#fb923c" strokeWidth="1.6" strokeLinecap="round" />
              <ellipse cx="18.5" cy="11.2" rx="4.4" ry="3" fill="#fb923c" />
              {/* Paws reaching handlebar */}
              <path d="M21.8 10.6L26.6 9.8" stroke="#fed7aa" strokeWidth="1.5" strokeLinecap="round" />
              {/* Cat head + pointy ears */}
              <path d="M20.5 4.8L21.1 2.1L23 4.2Z" fill="#f97316" />
              <path d="M23.8 4.2L25.6 2.1L26.2 4.9Z" fill="#f97316" />
              <circle cx="23.2" cy="6.6" r="3.2" fill="#fb923c" />
              <circle cx="24.5" cy="6.2" r="0.75" fill="#0f172a" />
              <circle cx="25.8" cy="7.2" r="0.5" fill="#fb7185" />
            </svg>
          </span>
        </span>
      </div>

      {/* 4. Skateboarding Bunny (Trượt ván — spinning mini wheels & ollie hop!) */}
      <div
        className="vnpt-surf-lane"
        style={{ '--surf-dur': '21s', '--surf-delay': '-14s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-end">
          <span className="vnpt-skate-hop inline-flex items-end drop-shadow-xs">
            <svg
              viewBox="0 0 36 24"
              width="30"
              height="20"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              {/* Coral Skateboard deck */}
              <path
                d="M7.5 18.8C9.2 19.8 11.4 20 13.5 20H24.5C26.6 20 28.8 19.8 30.5 18.8"
                stroke="#fb7185"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              {/* Spinning mini skate wheels */}
              <g className="vnpt-svg-spin-fast">
                <circle cx="13.2" cy="21.6" r="1.7" fill="#fef08a" stroke="#0f172a" strokeWidth="0.7" />
                <circle cx="13.2" cy="21.6" r="0.5" fill="#0f172a" />
              </g>
              <g className="vnpt-svg-spin-fast">
                <circle cx="24.8" cy="21.6" r="1.7" fill="#fef08a" stroke="#0f172a" strokeWidth="0.7" />
                <circle cx="24.8" cy="21.6" r="0.5" fill="#0f172a" />
              </g>
              {/* Cute White Bunny */}
              <circle cx="14" cy="15.2" r="1.7" fill="#f8fafc" />
              <ellipse cx="19" cy="14.5" rx="4.6" ry="3.8" fill="#ffffff" />
              {/* Bunny feet */}
              <path d="M16.5 17.7L15.8 19.3M21.5 17.7L22.3 19.3" stroke="#fbcfe8" strokeWidth="1.6" strokeLinecap="round" />
              {/* Long bouncy ears */}
              <ellipse cx="19.6" cy="3.8" rx="1.25" ry="3.4" transform="rotate(-14 19.6 3.8)" fill="#ffffff" />
              <ellipse cx="19.6" cy="3.9" rx="0.6" ry="2.2" transform="rotate(-14 19.6 3.9)" fill="#fda4af" />
              <ellipse cx="22.8" cy="3.7" rx="1.25" ry="3.4" transform="rotate(8 22.8 3.7)" fill="#ffffff" />
              <ellipse cx="22.8" cy="3.8" rx="0.6" ry="2.2" transform="rotate(8 22.8 3.8)" fill="#fda4af" />
              {/* Bunny head */}
              <circle cx="21.5" cy="9" r="3.4" fill="#ffffff" />
              {/* Cool mini sunglasses */}
              <rect x="21.8" y="7.5" width="3.2" height="1.5" rx="0.5" fill="#0f172a" />
              <circle cx="24.8" cy="9.6" r="0.55" fill="#fb7185" />
            </svg>
          </span>
        </span>
      </div>

      {/* 5. Balloon-Flying Penguin (Bay bóng bay — floating in upper sky band!) */}
      <div
        className="vnpt-sky-lane"
        style={{ '--surf-dur': '26s', '--surf-delay': '-3s' } as React.CSSProperties}
      >
        <span className="vnpt-surf-flip inline-flex items-start">
          <span className="vnpt-balloon-sway inline-flex items-center drop-shadow-xs">
            <svg
              viewBox="0 0 32 28"
              width="25"
              height="22"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              className="overflow-visible"
            >
              {/* Bright Red & Sky Balloons */}
              <ellipse cx="12.5" cy="5.5" rx="4.2" ry="5" fill="#f43f5e" />
              <ellipse cx="11.2" cy="4" rx="1" ry="1.6" fill="#fda4af" opacity="0.7" />
              <ellipse cx="19.5" cy="6.2" rx="3.8" ry="4.6" fill="#38bdf8" />
              <ellipse cx="18.3" cy="4.8" rx="0.9" ry="1.4" fill="#e0f2fe" opacity="0.75" />
              {/* Strings */}
              <path d="M13 10.4L15.6 16.5M19 10.8L16.4 16.5" stroke="#e2e8f0" strokeWidth="0.9" />
              {/* Little hanging Penguin */}
              <ellipse cx="16" cy="21" rx="3.8" ry="4.5" fill="#1e293b" />
              <ellipse cx="16.8" cy="21.6" rx="2.4" ry="3.3" fill="#f8fafc" />
              <circle cx="16.4" cy="16.4" r="2.8" fill="#1e293b" />
              <circle cx="17.5" cy="16.6" r="1.3" fill="#f8fafc" />
              <path d="M19 16.4L21.5 17L18.9 17.7Z" fill="#fb923c" />
              <circle cx="17.7" cy="16.2" r="0.65" fill="#0f172a" />
              {/* Flippers holding strings */}
              <path d="M13 19.6L14.8 16.8M19.2 19.6L17.4 16.8" stroke="#0f172a" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </span>
        </span>
      </div>

      {/* 6. Surfing Sea Turtle (Rùa biển lướt sóng — desktop/tablet) */}
      <div
        className="vnpt-surf-lane hidden sm:block"
        style={{ '--surf-dur': '30s', '--surf-delay': '-19s', '--bob-dur': '1.8s' } as React.CSSProperties}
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
              <path
                d="M7 19.8C12 18.4 23 18.3 31.5 19.3C33.2 19.5 34.4 18.9 35 18.2C33.8 20.7 31 21.8 26.5 21.9L10.5 21.6C8.5 21.5 7.3 20.8 7 19.8Z"
                fill="#fbbf24"
                stroke="#fef3c7"
                strokeWidth="0.9"
              />
              <path d="M12.5 20.3H27.2" stroke="#ffffff" strokeWidth="1.1" strokeLinecap="round" />
              <path
                d="M15.4 16.5L13.5 19.1M22.2 16.5L24.2 19"
                stroke="#4ade80"
                strokeWidth="2.1"
                strokeLinecap="round"
              />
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
