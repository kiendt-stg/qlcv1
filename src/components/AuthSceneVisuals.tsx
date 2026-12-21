import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { VnptLogo } from './VnptLogo';
import { VNPT_LOGIN_BANNER_IMAGE } from './VisualEmblems';

interface AuthMountainSceneProps {
  isNight: boolean;
  onToggleTheme: () => void;
  compactMobile?: boolean;
}

/**
 * Interactive Day / Night VNPT Digital Transformation Hero.
 * Features the official VNPT digital transformation artwork (digital signature, e-invoice,
 * contracts & cloud) harmonized for both Night (twinkling stars + clickable Moon) and
 * Day (bright pearl daylight + clickable Sun).
 */
export const AuthMountainScene: React.FC<AuthMountainSceneProps> = ({
  isNight,
  onToggleTheme,
  compactMobile = false,
}) => {
  return (
    <div
      className={`vnpt-mountain-scene relative overflow-hidden select-none flex flex-col justify-between transition-colors duration-500 ${
        compactMobile ? 'h-52 sm:h-56 p-4' : 'h-full min-h-[510px] p-6 rounded-2xl'
      } ${isNight ? 'vnpt-mountain-scene--night' : 'vnpt-mountain-scene--day'}`}
    >
      {/* Official VNPT Digital Transformation Artwork Backdrop */}
      <img
        src={VNPT_LOGIN_BANNER_IMAGE}
        alt="Hệ sinh thái chuyển đổi số VNPT: Chữ ký số, Hóa đơn điện tử, Hợp đồng số và Cloud"
        referrerPolicy="no-referrer"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center transition-all duration-700"
        style={{
          filter: isNight
            ? 'brightness(0.46) contrast(1.12) saturate(0.92)'
            : 'brightness(0.98) contrast(1.03) saturate(1.04)',
          transform: isNight ? 'scale(1.03)' : 'scale(1)',
        }}
      />

      {/* Atmospheric Night / Day Color Wash over VNPT Artwork */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[1] transition-all duration-500"
        style={{
          background: isNight
            ? 'linear-gradient(180deg, rgba(6, 14, 32, 0.72) 0%, rgba(9, 22, 48, 0.42) 45%, rgba(6, 12, 26, 0.92) 100%)'
            : 'linear-gradient(180deg, rgba(235, 246, 255, 0.25) 0%, rgba(0, 62, 128, 0.08) 45%, rgba(0, 38, 82, 0.84) 100%)',
        }}
      />

      {/* Twinkling Starfield (Night Mode) */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 z-[2] transition-opacity duration-500 ${
          isNight ? 'opacity-100' : 'opacity-0'
        }`}
      >
        <span className="vnpt-star vnpt-star-1" style={{ top: '12%', left: '18%' }} />
        <span className="vnpt-star vnpt-star-2" style={{ top: '20%', left: '36%' }} />
        <span className="vnpt-star vnpt-star-3" style={{ top: '10%', left: '54%' }} />
        <span className="vnpt-star vnpt-star-1" style={{ top: '30%', left: '14%' }} />
        <span className="vnpt-star vnpt-star-2" style={{ top: '26%', left: '72%' }} />
        <span className="vnpt-star vnpt-star-3" style={{ top: '18%', left: '84%' }} />
      </div>

      {/* Interactive Clickable Moon / Sun Orb */}
      <button
        type="button"
        onClick={onToggleTheme}
        title={isNight ? 'Nhấn vào mặt trăng để chuyển chế độ Ban ngày' : 'Nhấn vào mặt trời để chuyển chế độ Ban đêm'}
        aria-label={isNight ? 'Chuyển sang giao diện ban ngày' : 'Chuyển sang giao diện ban đêm'}
        className={`vnpt-celestial-orb absolute z-20 cursor-pointer rounded-full transition-all duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
          compactMobile ? 'top-3.5 right-4 w-10 h-10' : 'top-6 right-6 w-12 h-12'
        } ${isNight ? 'vnpt-celestial-orb--moon' : 'vnpt-celestial-orb--sun'}`}
      >
        <span
          aria-hidden="true"
          className={`absolute inset-0 rounded-full transition-opacity duration-500 ${
            isNight ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <span className="absolute top-2 left-2.5 w-2 h-2 rounded-full bg-slate-400/35" />
          <span className="absolute bottom-2.5 right-2.5 w-2.5 h-2.5 rounded-full bg-slate-400/30" />
          <span className="absolute top-5 right-2 w-1.5 h-1.5 rounded-full bg-slate-400/35" />
        </span>
      </button>

      {/* Top-Left Official VNPT Brand Identity */}
      <div className="relative z-10 flex items-center gap-2.5 pr-14">
        <div className="vnpt-logo-light-box w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-white/95 border border-white shadow-sm flex items-center justify-center p-1.5 shrink-0">
          <VnptLogo />
        </div>
        <div className="min-w-0">
          <div
            className={`inline-block text-[10px] font-bold uppercase tracking-[0.1em] truncate transition-colors duration-500 ${
              isNight
                ? 'text-sky-200 drop-shadow-xs'
                : 'text-[#004687] bg-white/85 backdrop-blur-xs px-2 py-0.5 rounded-md shadow-2xs'
            }`}
          >
            Viễn Thông Cần Thơ · VNPT Ngã Năm
          </div>
          <div
            className={`text-[11px] font-semibold truncate mt-0.5 transition-colors duration-500 ${
              isNight ? 'text-slate-200/90' : 'text-white drop-shadow-xs'
            }`}
          >
            Hệ sinh thái chuyển đổi số VNPT
          </div>
        </div>
      </div>

      {/* Bottom Title & Description over VNPT Artwork */}
      <div className={`relative z-10 text-center ${compactMobile ? 'pb-3' : 'pb-4 px-2'}`}>
        <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-sky-200/95">
          Chuyển đổi số · Cổng nhân viên
        </div>
        <h1
          className={`font-extrabold tracking-tight text-white drop-shadow-xs mt-0.5 ${
            compactMobile ? 'text-lg sm:text-xl' : 'text-2xl'
          }`}
        >
          Quản Lý Công Việc VNPT
        </h1>
        <p
          className={`text-sky-100/90 leading-relaxed mx-auto mt-1.5 ${
            compactMobile ? 'text-[11.5px] max-w-xs' : 'text-xs max-w-[285px]'
          }`}
        >
          Quản lý hợp đồng, chữ ký số, hóa đơn điện tử, công nợ &amp; phiếu lương cùng đội ngũ VNPT.
        </p>

        {!compactMobile && (
          <div className="mt-4 pt-3 border-t border-white/15 text-[11px] text-sky-100/85 font-medium tracking-wide">
            VNPT-CA · VNPT-Invoice · FiberVNN &amp; Cloud
          </div>
        )}
      </div>
    </div>
  );
};

interface AuthPeekingOwlProps {
  litAmount: number; // 0 (hidden in dark) -> 1 (brightly caught in flashlight!)
  dayVisible?: boolean;
  coveringEyes: boolean;
  lookX: number;
  lookY: number;
  isNight: boolean;
  variant?: 'top' | 'bottom';
}

/**
 * Interactive Hidden Owl:
 * - In Night Mode: hides in the shadows until the user shines the full-page flashlight beam
 *   up or down onto it! As the light beam approaches, the owl emerges, glows warmly, blinks,
 *   and tracks the beam with its golden eyes.
 * - In Day Mode: gently peeks when focusing the username field.
 */
export const AuthPeekingOwl: React.FC<AuthPeekingOwlProps> = ({
  litAmount,
  dayVisible = false,
  coveringEyes,
  lookX,
  lookY,
  isNight,
  variant = 'top',
}) => {
  const px = Math.max(-2.4, Math.min(2.4, lookX * 2.4));
  const py = Math.max(-1.6, Math.min(1.6, lookY * 1.6));

  const effectiveReveal = isNight ? litAmount : dayVisible ? 1 : 0.3;
  const isDiscovered = isNight && litAmount > 0.52;
  const isBottom = variant === 'bottom';

  const translateY = isNight
    ? isBottom
      ? Math.round((1 - litAmount) * 14)
      : Math.round((1 - litAmount) * 20)
    : coveringEyes
      ? 14
      : dayVisible
        ? 2
        : 18;

  const opacity = isNight ? Math.max(0, Math.min(1, litAmount * 1.12)) : coveringEyes ? 0.55 : effectiveReveal;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none select-none relative flex items-center justify-center ${
        isBottom ? 'w-[48px] h-[44px]' : 'w-[54px] h-[48px]'
      }`}
    >
      {/* Playful whisper bubble when caught in the flashlight beam */}
      {isDiscovered && (
        <span
          className="absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded-md bg-amber-300/90 text-slate-950 text-[9.5px] font-extrabold whitespace-nowrap shadow-sm transition-opacity duration-200"
          style={{ opacity: Math.min(1, (litAmount - 0.5) * 2.2) }}
        >
          {isBottom ? 'Hú hà! 🦉' : 'Tìm thấy rồi!'}
        </span>
      )}

      <div
        className="w-full h-full transition-transform duration-200 ease-out"
        style={{
          transform: `translate3d(0, ${translateY}px, 0) scale(${isDiscovered ? 1.07 : 0.96})`,
          opacity,
          filter: isDiscovered
            ? 'drop-shadow(0 0 10px rgba(253, 224, 71, 0.55))'
            : 'none',
        }}
      >
        <svg
          viewBox="0 0 64 56"
          width={isBottom ? 46 : 54}
          height={isBottom ? 40 : 48}
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          {/* Ear tufts */}
          <path
            d="M15 16 L10 3 L24 10 Z"
            fill={isBottom ? '#7c6f64' : isNight ? '#7c8ba1' : '#78716c'}
          />
          <path
            d="M49 16 L54 3 L40 10 Z"
            fill={isBottom ? '#7c6f64' : isNight ? '#7c8ba1' : '#78716c'}
          />
          {/* Owl body & head */}
          <ellipse
            cx="32"
            cy="34"
            rx="21"
            ry="22"
            fill={isBottom ? '#8c7a6b' : isNight ? '#64748b' : '#857d76'}
          />
          {/* Soft speckled belly */}
          <ellipse
            cx="32"
            cy="43"
            rx="13.5"
            ry="12"
            fill={isNight ? '#cbd5e1' : '#e7e5e4'}
          />
          <path
            d="M26 40 Q28 42 30 40 M34 40 Q36 42 38 40 M29 45 Q32 47 35 45"
            stroke={isNight ? '#64748b' : '#a8a29e'}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          {/* Facial disc */}
          <circle cx="22.5" cy="24" r="9.5" fill={isNight ? '#f1f5f9' : '#f5f5f4'} />
          <circle cx="41.5" cy="24" r="9.5" fill={isNight ? '#f1f5f9' : '#f5f5f4'} />

          {/* Expressive Eyes */}
          {coveringEyes && !isDiscovered ? (
            <>
              <path d="M17.5 24 Q22.5 28 27.5 24" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M36.5 24 Q41.5 28 46.5 24" stroke="#1e293b" strokeWidth="2.2" strokeLinecap="round" />
            </>
          ) : (
            <g className="vnpt-owl-blink">
              <circle cx="22.5" cy="24" r="6.3" fill="#fbbf24" />
              <circle cx="41.5" cy="24" r="6.3" fill="#fbbf24" />
              <circle cx={22.5 + px} cy={24 + py} r="3.4" fill="#0f172a" />
              <circle cx={41.5 + px} cy={24 + py} r="3.4" fill="#0f172a" />
              <circle cx={21.4 + px} cy={22.7 + py} r="1.25" fill="#ffffff" />
              <circle cx={40.4 + px} cy={22.7 + py} r="1.25" fill="#ffffff" />
            </g>
          )}

          {/* Golden beak */}
          <path d="M29 28.5 L35 28.5 L32 34 Z" fill="#f59e0b" />

          {/* Wings */}
          <path
            d={
              coveringEyes && !isDiscovered
                ? 'M10 38 C10 24 19 20 26 24 C23 32 16 39 10 38 Z'
                : isDiscovered
                  ? 'M8 31 C4 25 8 18 15 24 C15 30 12 35 8 31 Z'
                  : 'M11 33 C8 40 10 48 16 50 C17 44 15 37 11 33 Z'
            }
            fill={isBottom ? '#6b5b4e' : isNight ? '#475569' : '#57534e'}
            className="transition-all duration-300"
          />
          <path
            d={
              coveringEyes && !isDiscovered
                ? 'M54 38 C54 24 45 20 38 24 C41 32 48 39 54 38 Z'
                : isDiscovered
                  ? 'M56 31 C60 25 56 18 49 24 C49 30 52 35 56 31 Z'
                  : 'M53 33 C56 40 54 48 48 50 C47 44 49 37 53 33 Z'
            }
            fill={isBottom ? '#6b5b4e' : isNight ? '#475569' : '#57534e'}
            className="transition-all duration-300"
          />

          {/* Tiny claws */}
          <path
            d="M21 53 V55.5 M24 53 V55.5 M40 53 V55.5 M43 53 V55.5"
            stroke="#f59e0b"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
    </div>
  );
};

interface AuthFlashlightToggleProps {
  isNight: boolean;
  active: boolean;
  aimAngleDeg: number;
  onToggle: () => void;
  buttonRef?: React.RefObject<HTMLButtonElement | null>;
}

/**
 * Interactive Flashlight / Eye button:
 * - Night Mode: Swivels 360° toward the user's cursor/finger when ON, projecting a full-page beam!
 * - Day Mode: Standard Eye / EyeOff password toggle.
 */
export const AuthFlashlightToggle: React.FC<AuthFlashlightToggleProps> = ({
  isNight,
  active,
  aimAngleDeg,
  onToggle,
  buttonRef,
}) => {
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={onToggle}
      aria-label={
        isNight
          ? active
            ? 'Tắt đèn pin soi trang'
            : 'Bật đèn pin soi toàn trang & tìm vật phẩm ẩn'
          : active
            ? 'Ẩn mật khẩu'
            : 'Hiện mật khẩu'
      }
      title={
        isNight
          ? active
            ? 'Tắt đèn pin (đang soi toàn trang)'
            : 'Bật đèn pin: soi mật khẩu hoặc quét khắp trang để tìm 12 vật phẩm ẩn'
          : active
            ? 'Ẩn mật khẩu'
            : 'Hiện mật khẩu'
      }
      className={`vnpt-flashlight-btn relative z-20 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer transition-transform duration-150 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        active ? 'is-beam-on' : ''
      } ${isNight ? 'is-night' : 'is-day'}`}
    >
      {/* Concentric halo ring */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute -inset-2 rounded-full transition-all duration-300 ${
          isNight
            ? active
              ? 'bg-amber-300/25 ring-2 ring-amber-300/60 scale-110'
              : 'bg-white/8 ring-1 ring-white/15'
            : active
              ? 'bg-sky-500/15 ring-1 ring-sky-400/40 scale-105'
              : 'bg-slate-400/12 ring-1 ring-slate-400/20'
        }`}
      />

      {isNight ? (
        <svg
          viewBox="0 0 28 28"
          width="22"
          height="22"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="relative z-10 transition-transform duration-75"
          style={{
            transform: active ? `rotate(${aimAngleDeg - 180}deg) scale(1.08)` : 'rotate(12deg)',
          }}
        >
          <path
            d="M7 9.5 L12.5 11.2 L12.5 16.8 L7 18.5 Z"
            fill={active ? '#fde047' : '#cbd5e1'}
            stroke="#334155"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          <rect
            x="12"
            y="11"
            width="10.5"
            height="6"
            rx="2"
            fill="#94a3b8"
            stroke="#334155"
            strokeWidth="1.2"
          />
          <rect
            x="15.2"
            y="12.6"
            width="3.2"
            height="2.6"
            rx="1"
            fill={active ? '#f59e0b' : '#475569'}
          />
          <path
            d="M6.8 10.2 V17.8"
            stroke={active ? '#fef08a' : '#f8fafc'}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      ) : active ? (
        <EyeOff className="relative z-10 w-[18px] h-[18px] text-[#005aab]" />
      ) : (
        <Eye className="relative z-10 w-[18px] h-[18px] text-slate-600" />
      )}
    </button>
  );
};

interface FullPageFlashlightOverlayProps {
  active: boolean;
  origin: { x: number; y: number };
  target: { x: number; y: number };
}

/**
 * Full-Viewport Interactive Golden Flashlight Beam:
 * Projects a continuous conical light beam from the flashlight nozzle (origin) across
 * the entire page toward the pointer/finger (target), with a warm spotlight circle
 * illuminating passwords or hidden owls wherever you aim!
 */
export const FullPageFlashlightOverlay: React.FC<FullPageFlashlightOverlayProps> = ({
  active,
  origin,
  target,
}) => {
  if (!active) return null;

  const dx = target.x - origin.x;
  const dy = target.y - origin.y;
  const dist = Math.max(40, Math.hypot(dx, dy));
  const ux = dx / dist;
  const uy = dy / dist;
  const px = -uy;
  const py = ux;

  // Nozzle start (12px ahead of flashlight center)
  const startX = origin.x + ux * 10;
  const startY = origin.y + uy * 10;
  const startHalf = 7;

  // Far end of the cone extends past cursor for natural beam falloff
  const farDist = Math.max(220, dist + 140);
  const endX = origin.x + ux * farDist;
  const endY = origin.y + uy * farDist;
  const endHalf = Math.min(220, Math.max(84, farDist * 0.34));

  const p1x = startX + px * startHalf;
  const p1y = startY + py * startHalf;
  const p2x = startX - px * startHalf;
  const p2y = startY - py * startHalf;
  const p3x = endX - px * endHalf;
  const p3y = endY - py * endHalf;
  const p4x = endX + px * endHalf;
  const p4y = endY + py * endHalf;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[70] overflow-hidden"
      style={{ mixBlendMode: 'screen' }}
    >
      {/* Conical beam from flashlight nozzle aimed toward cursor/finger */}
      <svg className="w-full h-full">
        <defs>
          <radialGradient
            id="vnpt-full-beam-grad"
            gradientUnits="userSpaceOnUse"
            cx={startX}
            cy={startY}
            r={farDist}
          >
            <stop offset="0%" stopColor="#fef08a" stopOpacity="0.62" />
            <stop offset="28%" stopColor="#fde047" stopOpacity="0.34" />
            <stop offset="66%" stopColor="#facc15" stopOpacity="0.14" />
            <stop offset="100%" stopColor="#facc15" stopOpacity="0" />
          </radialGradient>
        </defs>
        <polygon
          points={`${p1x},${p1y} ${p2x},${p2y} ${p3x},${p3y} ${p4x},${p4y}`}
          fill="url(#vnpt-full-beam-grad)"
        />
      </svg>

      {/* Warm Spotlight Halo right where the user is aiming */}
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          left: target.x,
          top: target.y,
          width: 240,
          height: 240,
          background:
            'radial-gradient(circle, rgba(254, 249, 195, 0.36) 0%, rgba(253, 224, 71, 0.16) 42%, rgba(250, 204, 21, 0.04) 70%, transparent 100%)',
        }}
      />
    </div>
  );
};
