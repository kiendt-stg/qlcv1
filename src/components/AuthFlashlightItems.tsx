import React, { useMemo } from 'react';
import { Compass, RotateCcw, Sparkles, X } from 'lucide-react';

export interface FlashlightTreasureItem {
  id: string;
  name: string;
  caption: string;
  /** Viewport % coordinates for full-screen items (omitted for the 2 form-anchored owls) */
  xPct?: number;
  yPct?: number;
  size?: number;
  accentColor: string;
  isOwl?: boolean;
}

export const FLASHLIGHT_TREASURES: FlashlightTreasureItem[] = [
  {
    id: 'owl-top',
    name: 'Cú mèo canh đêm',
    caption: 'Đậu trên ô tài khoản',
    accentColor: '#fbbf24',
    isOwl: true,
  },
  {
    id: 'owl-bottom',
    name: 'Cú mèo con',
    caption: 'Trốn dưới nút trải nghiệm',
    accentColor: '#f59e0b',
    isOwl: true,
  },
  {
    id: 'duck-surf',
    name: 'Vịt lướt ván',
    caption: 'Cưỡi sóng ban đêm',
    xPct: 7,
    yPct: 16,
    size: 56,
    accentColor: '#38bdf8',
  },
  {
    id: 'firefly-jar',
    name: 'Lọ đom đóm',
    caption: 'Ánh sáng ấm áp',
    xPct: 92,
    yPct: 19,
    size: 52,
    accentColor: '#fde047',
  },
  {
    id: 'vnpt-token',
    name: 'USB Token VNPT-CA',
    caption: 'Chữ ký số bảo mật',
    xPct: 8,
    yPct: 51,
    size: 54,
    accentColor: '#38bdf8',
  },
  {
    id: 'royal-crown',
    name: 'Vương miện vàng',
    caption: 'Bảo vật hoàng gia',
    xPct: 92,
    yPct: 49,
    size: 54,
    accentColor: '#fbbf24',
  },
  {
    id: 'treasure-chest',
    name: 'Rương kho báu',
    caption: 'Đầy ắp vàng bạc',
    xPct: 8,
    yPct: 84,
    size: 56,
    accentColor: '#f59e0b',
  },
  {
    id: 'gold-trophy',
    name: 'Cúp KPI Vàng',
    caption: 'Vinh danh xuất sắc',
    xPct: 92,
    yPct: 83,
    size: 54,
    accentColor: '#facc15',
  },
  {
    id: 'sleepy-cat',
    name: 'Mèo ngủ trăng khuyết',
    caption: 'Đang mơ giấc đẹp',
    xPct: 26,
    yPct: 8,
    size: 54,
    accentColor: '#c084fc',
  },
  {
    id: 'digital-rocket',
    name: 'Tên lửa chuyển đổi số',
    caption: 'Tăng tốc cùng VNPT',
    xPct: 74,
    yPct: 9,
    size: 54,
    accentColor: '#60a5fa',
  },
  {
    id: 'night-soccer',
    name: 'Bóng đá ánh sao',
    caption: 'Sút tung màn đêm',
    xPct: 28,
    yPct: 92,
    size: 50,
    accentColor: '#34d399',
  },
  {
    id: 'golden-key',
    name: 'Chìa khóa vạn năng',
    caption: 'Mở kho dữ liệu số',
    xPct: 72,
    yPct: 92,
    size: 52,
    accentColor: '#fbbf24',
  },
];

export const SCATTERED_TREASURES = FLASHLIGHT_TREASURES.filter(
  (item) => !item.isOwl && typeof item.xPct === 'number' && typeof item.yPct === 'number'
);

/**
 * Play a gentle, pleasant synthesized chime when a hidden item is illuminated & discovered.
 */
let sharedAudioCtx: AudioContext | null = null;
export function playTreasureDiscoverySound(foundTotal: number, allFound: boolean): void {
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtx();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    // Pentatonic scale notes for a pleasant chime
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const baseFreq = pentatonic[(Math.max(1, foundTotal) - 1) % pentatonic.length];

    const notes = allFound
      ? [
          { freq: 523.25, start: 0, dur: 0.16 },
          { freq: 659.25, start: 0.08, dur: 0.16 },
          { freq: 783.99, start: 0.16, dur: 0.18 },
          { freq: 1046.5, start: 0.25, dur: 0.34 },
        ]
      : [
          { freq: baseFreq, start: 0, dur: 0.14 },
          { freq: baseFreq * 1.25, start: 0.07, dur: 0.2 },
        ];

    notes.forEach(({ freq, start, dur }) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    });
  } catch {
    // Audio playback is purely optional; fail silently if blocked
  }
}

/**
 * Compute illumination intensity (0..1) for a point (ix, iy) given flashlight origin & spotlight target.
 * Combines strong circular spotlight around cursor + soft conical beam sweep illumination.
 */
export function computeBeamIllumination(
  ix: number,
  iy: number,
  origin: { x: number; y: number },
  target: { x: number; y: number }
): number {
  // 1. Direct spotlight proximity around target
  const dSpot = Math.hypot(target.x - ix, target.y - iy);
  const spotLit = Math.max(0, Math.min(1, 1 - (dSpot - 52) / 138));

  // 2. Soft illumination if the item lies inside the golden beam cone
  const vx = target.x - origin.x;
  const vy = target.y - origin.y;
  const vLen = Math.hypot(vx, vy);
  let coneLit = 0;

  if (vLen > 30) {
    const ux = vx / vLen;
    const uy = vy / vLen;
    const rx = ix - origin.x;
    const ry = iy - origin.y;
    const proj = rx * ux + ry * uy;
    const farDist = Math.max(220, vLen + 120);

    if (proj > 24 && proj < farDist) {
      const perp = Math.abs(rx * -uy + ry * ux);
      const coneHalfWidth = 10 + proj * 0.28;
      if (perp < coneHalfWidth) {
        const edgeFade = 1 - perp / coneHalfWidth;
        const distFade = 1 - (proj / farDist) * 0.45;
        coneLit = Math.max(0, Math.min(0.75, edgeFade * distFade * 0.85));
      }
    }
  }

  return Math.max(spotLit, coneLit);
}

/**
 * Handcrafted, high-detail SVG artwork for every hidden flashlight collectible.
 */
export const HiddenTreasureArtwork: React.FC<{ id: string; size?: number }> = ({
  id,
  size = 52,
}) => {
  switch (id) {
    case 'duck-surf':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Water ripple */}
          <path
            d="M8 52 Q20 47 32 52 T56 52"
            stroke="#38bdf8"
            strokeWidth="2.5"
            strokeLinecap="round"
            opacity="0.85"
          />
          {/* Blue Surfboard */}
          <ellipse cx="32" cy="46" rx="22" ry="6" fill="#0284c7" stroke="#bae6fd" strokeWidth="1.5" />
          <path d="M16 46 H48" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
          {/* Yellow Duck Body */}
          <ellipse cx="31" cy="36" rx="13" ry="9.5" fill="#fde047" stroke="#ca8a04" strokeWidth="1.3" />
          {/* Wing */}
          <path d="M23 36 Q30 31 37 36 Q31 41 23 36 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="1" />
          {/* Duck Head */}
          <circle cx="38" cy="23" r="8.5" fill="#fde047" stroke="#ca8a04" strokeWidth="1.3" />
          {/* Cool Sunglasses */}
          <rect x="34" y="19.5" width="6.5" height="4" rx="1.4" fill="#0f172a" />
          <rect x="41.5" y="19.5" width="5.5" height="4" rx="1.4" fill="#0f172a" />
          <path d="M32 21 H47" stroke="#0f172a" strokeWidth="1.2" />
          <path d="M35.5 21 H38.5 M42.5 21 H45" stroke="#38bdf8" strokeWidth="1" strokeLinecap="round" />
          {/* Orange Beak */}
          <path d="M46 23.5 L53 25 L46 27.5 Z" fill="#f97316" stroke="#c2410c" strokeWidth="1" />
          {/* Tail feather */}
          <path d="M18 35 L13 30 L21 32 Z" fill="#fde047" stroke="#ca8a04" strokeWidth="1.1" />
        </svg>
      );

    case 'firefly-jar':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Warm inner jar glow */}
          <circle cx="32" cy="36" r="18" fill="#fef08a" opacity="0.22" />
          {/* Lid */}
          <rect x="21" y="10" width="22" height="6" rx="2.5" fill="#b45309" stroke="#fde68a" strokeWidth="1.2" />
          <rect x="24" y="16" width="16" height="3.5" rx="1" fill="#92400e" />
          {/* Glass Jar Body */}
          <rect
            x="17"
            y="19"
            width="30"
            height="35"
            rx="9"
            fill="rgba(186, 230, 253, 0.2)"
            stroke="#bae6fd"
            strokeWidth="2"
          />
          {/* Glass reflection */}
          <path d="M22 25 V46" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" opacity="0.55" />
          {/* 3 Glowing Fireflies */}
          <circle cx="28" cy="31" r="4.5" fill="#fde047" opacity="0.45" />
          <circle cx="28" cy="31" r="2.2" fill="#fef9c3" />
          <circle cx="38" cy="38" r="5" fill="#facc15" opacity="0.45" />
          <circle cx="38" cy="38" r="2.4" fill="#ffffff" />
          <circle cx="29" cy="44" r="3.8" fill="#fde047" opacity="0.4" />
          <circle cx="29" cy="44" r="1.8" fill="#fef9c3" />
        </svg>
      );

    case 'vnpt-token':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          <g transform="rotate(-24 32 32)">
            {/* USB Metallic Connector */}
            <rect x="44" y="25" width="13" height="14" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1.5" />
            <rect x="48" y="28" width="4" height="2.6" rx="0.6" fill="#334155" />
            <rect x="48" y="33.4" width="4" height="2.6" rx="0.6" fill="#334155" />
            {/* Sleek VNPT Blue Token Body */}
            <rect x="10" y="21" width="35" height="22" rx="6" fill="#005aab" stroke="#7dd3fc" strokeWidth="1.6" />
            {/* Gold Accent Band */}
            <rect x="37" y="22" width="4" height="20" fill="#fbbf24" />
            {/* Keyring hole */}
            <circle cx="15.5" cy="32" r="2.6" fill="#0f172a" stroke="#bae6fd" strokeWidth="1.2" />
            {/* Glowing CA Status LED */}
            <circle cx="29" cy="27.5" r="2.2" fill="#34d399" />
            <text
              x="21.5"
              y="37.5"
              fill="#ffffff"
              fontSize="7.5"
              fontWeight="800"
              fontFamily="sans-serif"
            >
              CA
            </text>
          </g>
        </svg>
      );

    case 'royal-crown':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Crown Base */}
          <path
            d="M12 44 L9 22 L22 31 L32 16 L42 31 L55 22 L52 44 Z"
            fill="#fbbf24"
            stroke="#fef08a"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Velvet Band */}
          <rect x="12" y="42" width="40" height="7" rx="3" fill="#d97706" stroke="#fde68a" strokeWidth="1.3" />
          {/* Crown Tips Pearls */}
          <circle cx="9" cy="20" r="3" fill="#fef08a" />
          <circle cx="32" cy="14" r="3.6" fill="#fef08a" />
          <circle cx="55" cy="20" r="3" fill="#fef08a" />
          {/* Center Ruby & Side Sapphires */}
          <polygon points="32,29 36,34 32,39 28,34" fill="#f43f5e" stroke="#ffe4e6" strokeWidth="1" />
          <circle cx="20" cy="36" r="2.5" fill="#38bdf8" />
          <circle cx="44" cy="36" r="2.5" fill="#38bdf8" />
        </svg>
      );

    case 'treasure-chest':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Open Lid */}
          <path
            d="M12 26 C12 16 20 12 32 12 C44 12 52 16 52 26 Z"
            fill="#92400e"
            stroke="#fbbf24"
            strokeWidth="2"
          />
          {/* Gold Coins Mound */}
          <ellipse cx="32" cy="28" rx="16" ry="6" fill="#fde047" />
          <circle cx="24" cy="26" r="3.5" fill="#facc15" stroke="#b45309" strokeWidth="1" />
          <circle cx="32" cy="24" r="4" fill="#fef08a" stroke="#b45309" strokeWidth="1" />
          <circle cx="40" cy="26" r="3.5" fill="#facc15" stroke="#b45309" strokeWidth="1" />
          {/* Sparkle Gem */}
          <polygon points="32,16 35,21 32,25 29,21" fill="#38bdf8" stroke="#e0f2fe" strokeWidth="1" />
          {/* Chest Box */}
          <rect x="11" y="29" width="42" height="23" rx="4" fill="#78350f" stroke="#fbbf24" strokeWidth="2" />
          {/* Vertical gold bands */}
          <rect x="18" y="29" width="4" height="23" fill="#f59e0b" />
          <rect x="42" y="29" width="4" height="23" fill="#f59e0b" />
          {/* Center Lock */}
          <rect x="28" y="34" width="8" height="9" rx="2" fill="#fde047" stroke="#92400e" strokeWidth="1.2" />
          <circle cx="32" cy="38.5" r="1.4" fill="#78350f" />
        </svg>
      );

    case 'gold-trophy':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Handles */}
          <path
            d="M19 19 C11 19 10 30 19 32 M45 19 C53 19 54 30 45 32"
            stroke="#fbbf24"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {/* Cup Body */}
          <path
            d="M18 14 H46 V26 C46 35 40 40 32 40 C24 40 18 35 18 26 Z"
            fill="#facc15"
            stroke="#fef08a"
            strokeWidth="1.6"
          />
          {/* Stem & Pedestal */}
          <rect x="29" y="40" width="6" height="8" fill="#eab308" />
          <rect x="21" y="47" width="22" height="5" rx="2" fill="#d97706" stroke="#fde68a" strokeWidth="1.2" />
          <rect x="18" y="51" width="28" height="4" rx="1.5" fill="#92400e" />
          {/* Star on Cup */}
          <polygon
            points="32,19 34,24 39,24 35,27 36.5,32 32,29 27.5,32 29,27 25,24 30,24"
            fill="#ffffff"
          />
        </svg>
      );

    case 'sleepy-cat':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Crescent Moon Cradle */}
          <path
            d="M44 46 C33 52 19 48 14 37 C10 28 13 18 21 13 C18 22 21 33 30 38 C36 41 42 41 48 39 C47 42 46 44 44 46 Z"
            fill="#fde68a"
            stroke="#fbbf24"
            strokeWidth="1.4"
          />
          {/* Curled Cozy Cat Body */}
          <ellipse cx="35" cy="36" rx="11" ry="8" fill="#475569" stroke="#cbd5e1" strokeWidth="1.2" />
          {/* Cat Head */}
          <circle cx="29" cy="27" r="7.5" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.2" />
          {/* Cat Ears */}
          <path d="M23 23 L22 15 L28 20 Z" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.1" />
          <path d="M35 23 L36 15 L30 20 Z" fill="#64748b" stroke="#cbd5e1" strokeWidth="1.1" />
          {/* Sleeping Closed Eyes */}
          <path d="M25.5 27.5 Q27 29.2 28.5 27.5 M30.5 27.5 Q32 29.2 33.5 27.5" stroke="#f8fafc" strokeWidth="1.5" strokeLinecap="round" />
          {/* Cute pink nose */}
          <circle cx="29.5" cy="30" r="1" fill="#fda4af" />
          {/* Floating Zzz */}
          <text x="42" y="21" fill="#e9d5ff" fontSize="9" fontWeight="800" fontFamily="sans-serif">
            zZ
          </text>
        </svg>
      );

    case 'digital-rocket':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          <g transform="rotate(34 32 32)">
            {/* Thruster Flame */}
            <path d="M27 48 L32 60 L37 48 Z" fill="#f97316" />
            <path d="M29.5 48 L32 55.5 L34.5 48 Z" fill="#fef08a" />
            {/* Side Fins */}
            <path d="M22 36 L14 47 L23 45 Z" fill="#0284c7" stroke="#bae6fd" strokeWidth="1.1" />
            <path d="M42 36 L50 47 L41 45 Z" fill="#0284c7" stroke="#bae6fd" strokeWidth="1.1" />
            {/* Rocket Hull */}
            <path
              d="M32 8 C39 15 42 26 41 46 H23 C22 26 25 15 32 8 Z"
              fill="#f8fafc"
              stroke="#38bdf8"
              strokeWidth="1.6"
            />
            {/* Nose Cone */}
            <path d="M32 8 C36 12 38.5 16 39.5 20 H24.5 C25.5 16 28 12 32 8 Z" fill="#005aab" />
            {/* Porthole Window */}
            <circle cx="32" cy="29" r="5" fill="#38bdf8" stroke="#005aab" strokeWidth="2" />
            <circle cx="30.5" cy="27.5" r="1.4" fill="#ffffff" />
          </g>
        </svg>
      );

    case 'night-soccer':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          {/* Speed starlight lines */}
          <path d="M6 22 H15 M4 32 H12 M8 42 H16" stroke="#34d399" strokeWidth="2" strokeLinecap="round" opacity="0.8" />
          {/* Soccer Ball */}
          <circle cx="36" cy="32" r="18" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="2" />
          {/* Center Pentagon */}
          <polygon points="36,24 43,29 40,37 32,37 29,29" fill="#0f172a" />
          {/* Outer Patches */}
          <polygon points="36,14 41,18 39,20 33,20 31,18" fill="#0f172a" />
          <polygon points="51,26 53,33 48,35 46,29" fill="#0f172a" />
          <polygon points="21,26 26,29 24,35 19,33" fill="#0f172a" />
          <polygon points="27,45 32,42 36,46 31,49" fill="#0f172a" />
          <polygon points="45,45 41,49 38,46 42,42" fill="#0f172a" />
          {/* Seam Lines */}
          <path
            d="M36 24 V19 M43 29 L47 28 M29 29 L25 28 M40 37 L42 42 M32 37 L30 42"
            stroke="#334155"
            strokeWidth="1.4"
          />
        </svg>
      );

    case 'golden-key':
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          <g transform="rotate(-30 32 32)">
            {/* Ornate Bow */}
            <circle cx="20" cy="32" r="11" fill="#fbbf24" stroke="#fef08a" strokeWidth="1.8" />
            <circle cx="20" cy="32" r="5" fill="#0f172a" stroke="#d97706" strokeWidth="1.4" />
            {/* Shaft */}
            <rect x="30" y="29.2" width="26" height="5.6" rx="2.5" fill="#facc15" stroke="#fef08a" strokeWidth="1.2" />
            {/* Teeth */}
            <rect x="43" y="34.5" width="4" height="7" rx="1.2" fill="#fbbf24" />
            <rect x="50" y="34.5" width="4" height="9.5" rx="1.2" fill="#fbbf24" />
            {/* Tiny glint */}
            <circle cx="17" cy="26" r="1.8" fill="#ffffff" />
          </g>
        </svg>
      );

    default:
      return (
        <svg viewBox="0 0 64 64" width={size} height={size} fill="none">
          <circle cx="32" cy="32" r="18" fill="#fbbf24" />
        </svg>
      );
  }
};

interface AuthFlashlightHiddenItemsLayerProps {
  active: boolean;
  origin: { x: number; y: number };
  target: { x: number; y: number };
  discoveredIds: string[];
  hintItemId: string | null;
}

/**
 * Full-Viewport Hidden Collectibles Layer:
 * Invisible in the dark when the flashlight is off. When the user turns on the flashlight
 * and sweeps around the page, items smoothly emerge in the golden light beam!
 */
export const AuthFlashlightHiddenItemsLayer: React.FC<AuthFlashlightHiddenItemsLayerProps> = ({
  active,
  origin,
  target,
  discoveredIds,
  hintItemId,
}) => {
  const discoveredSet = useMemo(() => new Set(discoveredIds), [discoveredIds]);

  if (!active) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 760;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[45] overflow-hidden select-none"
    >
      {SCATTERED_TREASURES.map((item) => {
        const ix = ((item.xPct ?? 50) / 100) * vw;
        const iy = ((item.yPct ?? 50) / 100) * vh;
        const lit = computeBeamIllumination(ix, iy, origin, target);
        const isFound = discoveredSet.has(item.id);
        const isHinted = hintItemId === item.id;
        const isBrightlyLit = lit > 0.48;

        // Completely hidden in the dark until illuminated; once found, keep a faint 0.24 ghost memory
        // so players know where they already searched, brightening to 1.0 whenever swept again!
        const finalOpacity = Math.max(
          lit > 0.05 ? Math.min(1, lit * 1.15) : 0,
          isFound ? 0.22 : 0,
          isHinted ? 0.48 : 0
        );

        const scale = isBrightlyLit ? 1.12 : isFound ? 0.94 : 0.88 + lit * 0.2;

        return (
          <div
            key={item.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center justify-center"
            style={{
              left: `${item.xPct}%`,
              top: `${item.yPct}%`,
            }}
          >
            {/* Optional Radar Hint Pulse Ring */}
            {isHinted && !isFound && (
              <span className="absolute w-16 h-16 rounded-full border-2 border-amber-300/80 animate-ping" />
            )}

            {/* Illuminated Collectible */}
            <div
              className="relative flex flex-col items-center transition-transform duration-200 ease-out"
              style={{
                opacity: finalOpacity,
                transform: `translate3d(0, ${isBrightlyLit ? -3 : 0}px, 0) scale(${scale})`,
                filter: isBrightlyLit
                  ? `drop-shadow(0 0 14px ${item.accentColor})`
                  : isFound
                    ? 'saturate(0.75)'
                    : 'none',
              }}
            >
              {/* Discovery Callout Label when shining directly on item */}
              {isBrightlyLit && (
                <div className="mb-1 px-2 py-0.5 rounded-md bg-amber-300/95 text-slate-950 text-[10px] font-extrabold whitespace-nowrap shadow-md">
                  {item.name}
                </div>
              )}

              <HiddenTreasureArtwork id={item.id} size={item.size ?? 52} />

              {isBrightlyLit && (
                <div className="mt-0.5 text-[9.5px] font-semibold text-amber-100/95 whitespace-nowrap drop-shadow-xs">
                  {item.caption}
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};

interface AuthFlashlightHuntHudProps {
  active: boolean;
  discoveredIds: string[];
  lastFoundName: string | null;
  onTriggerHint: () => void;
  onResetHunt: () => void;
  onTurnOffFlashlight: () => void;
}

/**
 * Unobtrusive Flashlight Treasure Hunt HUD:
 * Appears smoothly at the top-center of the login screen ONLY while the flashlight is ON,
 * showing progress across all 12 hidden treasures (2 owls + 10 scattered items) with a Hint button.
 */
export const AuthFlashlightHuntHud: React.FC<AuthFlashlightHuntHudProps> = ({
  active,
  discoveredIds,
  lastFoundName,
  onTriggerHint,
  onResetHunt,
  onTurnOffFlashlight,
}) => {
  if (!active) return null;

  const total = FLASHLIGHT_TREASURES.length;
  const foundCount = discoveredIds.length;
  const allFound = foundCount >= total;
  const foundSet = new Set(discoveredIds);

  return (
    <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[80] max-w-[calc(100vw-24px)] pointer-events-auto">
      <div className="bg-slate-950/88 backdrop-blur-md border border-amber-300/30 rounded-2xl px-3.5 py-2 shadow-[0_12px_30px_rgba(2,6,23,0.65)] flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 text-xs text-slate-100">
        {/* Progress readout */}
        <div className="flex items-center gap-2 whitespace-nowrap">
          <Sparkles className={`w-3.5 h-3.5 shrink-0 ${allFound ? 'text-emerald-400' : 'text-amber-300'}`} />
          <span className="font-bold tabular-nums">
            {allFound ? (
              <span className="text-emerald-300">Xuất sắc! Đủ {total}/{total} vật phẩm</span>
            ) : (
              <>
                Tìm vật phẩm: <span className="text-amber-300">{foundCount}</span>/{total}
              </>
            )}
          </span>
          {lastFoundName && !allFound && (
            <span className="hidden sm:inline text-[11px] text-amber-200/90 font-medium">
              · Vừa thấy: {lastFoundName}
            </span>
          )}
        </div>

        {/* Mini collectible slots (clean dots/slots showing found status) */}
        <div className="hidden md:flex items-center gap-1" aria-label="Tiến độ vật phẩm">
          {FLASHLIGHT_TREASURES.map((item) => {
            const found = foundSet.has(item.id);
            return (
              <span
                key={item.id}
                title={found ? `Đã tìm thấy: ${item.name}` : 'Vật phẩm chưa tìm thấy'}
                className={`w-2.5 h-2.5 rounded-full transition-all duration-300 ${
                  found
                    ? 'bg-amber-300 shadow-[0_0_8px_rgba(253,224,71,0.85)] scale-110'
                    : 'bg-slate-700/90 border border-slate-600/70'
                }`}
              />
            );
          })}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5">
          {!allFound && (
            <button
              type="button"
              onClick={onTriggerHint}
              className="px-2.5 py-1 rounded-lg bg-amber-400/18 hover:bg-amber-400/28 border border-amber-300/40 text-amber-200 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              title="Phát tín hiệu gợi ý vị trí 1 vật phẩm chưa tìm thấy"
            >
              <Compass className="w-3 h-3" />
              <span>Gợi ý</span>
            </button>
          )}
          {foundCount > 0 && (
            <button
              type="button"
              onClick={onResetHunt}
              className="px-2 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-slate-700 text-slate-200 text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
              title="Chơi tìm lại từ đầu"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Tìm lại</span>
            </button>
          )}
          <button
            type="button"
            onClick={onTurnOffFlashlight}
            className="p-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer"
            title="Tắt đèn pin (Esc)"
            aria-label="Tắt đèn pin"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
