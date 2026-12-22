import React, { useEffect, useId, useMemo, useState } from 'react';

interface OdometerTextProps {
  value: string;
  className?: string;
}

/**
 * Lightweight tabular text display (simplified from multi-slot digit rolls
 * to eliminate unnecessary animated DOM nodes).
 */
export const OdometerText: React.FC<OdometerTextProps> = ({ value, className = '' }) => {
  return <span className={`tabular-nums ${className}`}>{value}</span>;
};

interface TactileRadialGaugeProps {
  percent: number;
  label: string;
  valueText: string;
  subText?: string;
  trendText?: string;
  trendPositive?: boolean;
  size?: number;
  accentColor?: string;
}

/**
 * Clean circular KPI dial rendered immediately without mount animation delays.
 */
export const TactileRadialGauge: React.FC<TactileRadialGaugeProps> = ({
  percent,
  label,
  valueText,
  subText,
  trendText,
  trendPositive = true,
  size = 112,
  accentColor = '#005aab',
}) => {
  const gradId = useId();
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percent) ? percent : 0));
  const strokeWidth = 7;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeOffset = circumference - (clamped / 100) * circumference;

  return (
    <div
      className="studio-radial-dial relative inline-flex items-center justify-center rounded-full shrink-0 select-none"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90 block"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={accentColor} />
            <stop offset="100%" stopColor={clamped >= 100 ? '#10b981' : '#0ea5e9'} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          className="studio-radial-track"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeOffset}
        />
      </svg>

      <div className="absolute inset-[13px] rounded-full studio-radial-core flex flex-col items-center justify-center text-center px-1.5">
        <span className="text-[9px] font-medium text-slate-500 leading-tight truncate max-w-full">
          {label}
        </span>
        <span className="text-[13px] font-bold text-slate-900 leading-tight mt-0.5 tabular-nums">
          {valueText}
        </span>
        {subText && (
          <span className="text-[9px] font-semibold text-slate-500 leading-tight mt-0.5 truncate max-w-full">
            {subText}
          </span>
        )}
        {trendText && (
          <span
            className={`text-[9px] font-bold leading-tight mt-0.5 tabular-nums ${
              trendPositive ? 'text-emerald-600' : 'text-rose-600'
            }`}
          >
            {trendText}
          </span>
        )}
      </div>
    </div>
  );
};

export interface AreaTrendPoint {
  ym: string;
  shortLabel: string;
  yearShort: string;
  fullLabel: string;
  revenuePreTax: number;
  netIncome: number;
  count: number;
  momDeltaPct: number | null;
  prevFullLabel: string | null;
  compactLabel: string;
}

interface StudioAreaTrendChartProps {
  points: AreaTrendPoint[];
  maxVal: number;
  selectedPeriod: string;
  onSelectPeriod: (ym: string) => void;
  onHoverPeriod: (ym: string | null) => void;
}

/**
 * Clean editorial SVG area + line trend chart without heavy draw animations.
 */
export const StudioAreaTrendChart: React.FC<StudioAreaTrendChartProps> = ({
  points,
  maxVal,
  selectedPeriod,
  onSelectPeriod,
  onHoverPeriod,
}) => {
  const [hoveredYm, setHoveredYm] = useState<string | null>(null);
  const gradRevId = useId();
  const gradIncId = useId();

  const width = 320;
  const height = 84;
  const padX = 18;
  const padTop = 10;
  const padBottom = 8;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;
  const safeMax = maxVal > 0 ? maxVal : 1;

  const coords = useMemo(() => {
    const count = Math.max(points.length, 1);
    return points.map((pt, idx) => {
      const x = count === 1 ? width / 2 : padX + (idx / (count - 1)) * innerW;
      const revY = padTop + innerH - (pt.revenuePreTax / safeMax) * innerH;
      const incY = padTop + innerH - (pt.netIncome / safeMax) * innerH;
      return { ...pt, x, revY, incY };
    });
  }, [points, innerW, innerH, safeMax]);

  const buildSmoothPath = (pts: Array<{ x: number; y: number }>) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const cx = ((p0.x + p1.x) / 2).toFixed(1);
      d += ` C ${cx} ${p0.y.toFixed(1)}, ${cx} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
    }
    return d;
  };

  const revPts = coords.map((c) => ({ x: c.x, y: c.revY }));
  const incPts = coords.map((c) => ({ x: c.x, y: c.incY }));
  const revLine = buildSmoothPath(revPts);
  const incLine = buildSmoothPath(incPts);
  const baseLineY = padTop + innerH;

  const revArea =
    revPts.length > 0
      ? `${revLine} L ${revPts[revPts.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${revPts[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`
      : '';
  const incArea =
    incPts.length > 0
      ? `${incLine} L ${incPts[incPts.length - 1].x.toFixed(1)} ${baseLineY.toFixed(1)} L ${incPts[0].x.toFixed(1)} ${baseLineY.toFixed(1)} Z`
      : '';

  return (
    <div className="w-full">
      <div className="studio-chart-well relative rounded-xl px-1.5 pt-1.5 pb-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-[78px] overflow-visible block"
          role="img"
          aria-label="Biểu đồ xu hướng doanh thu và thực nhận 6 kỳ"
        >
          <defs>
            <linearGradient id={gradRevId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0f766e" stopOpacity="0.24" />
              <stop offset="100%" stopColor="#0f766e" stopOpacity="0.01" />
            </linearGradient>
            <linearGradient id={gradIncId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#005aab" stopOpacity="0.16" />
              <stop offset="100%" stopColor="#005aab" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + innerH * frac;
            return (
              <line
                key={frac}
                x1={padX - 6}
                x2={width - padX + 6}
                y1={y}
                y2={y}
                className="studio-chart-gridline"
                strokeDasharray={frac === 1 ? undefined : '3 3'}
                strokeWidth="1"
              />
            );
          })}

          {revArea && <path d={revArea} fill={`url(#${gradRevId})`} />}
          {incArea && <path d={incArea} fill={`url(#${gradIncId})`} />}

          {revLine && (
            <path
              d={revLine}
              fill="none"
              stroke="#0f766e"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}
          {incLine && (
            <path
              d={incLine}
              fill="none"
              stroke="#005aab"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="4 3"
              opacity="0.88"
            />
          )}

          {coords.map((pt) => {
            const isSelected = selectedPeriod === pt.ym;
            const isHover = hoveredYm === pt.ym;
            const sliceW = coords.length > 1 ? innerW / (coords.length - 1) : innerW;
            return (
              <g
                key={pt.ym}
                className="cursor-pointer"
                onMouseEnter={() => {
                  setHoveredYm(pt.ym);
                  onHoverPeriod(pt.ym);
                }}
                onMouseLeave={() => {
                  setHoveredYm((cur) => (cur === pt.ym ? null : cur));
                  onHoverPeriod(null);
                }}
                onClick={() => onSelectPeriod(isSelected ? 'ALL' : pt.ym)}
              >
                {(isHover || isSelected) && (
                  <line
                    x1={pt.x}
                    x2={pt.x}
                    y1={padTop}
                    y2={baseLineY}
                    stroke={isSelected ? '#005aab' : '#0f766e'}
                    strokeWidth="1"
                    strokeDasharray="2 2"
                    opacity="0.5"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.revY}
                  r={isHover || isSelected ? 4.2 : 2.8}
                  fill={isSelected ? '#005aab' : '#0f766e'}
                  stroke="#ffffff"
                  strokeWidth="1.6"
                />
                <circle
                  cx={pt.x}
                  cy={pt.incY}
                  r={isHover || isSelected ? 3.2 : 2}
                  fill="#005aab"
                  stroke="#ffffff"
                  strokeWidth="1.2"
                />
                <rect
                  x={pt.x - sliceW / 2}
                  y={0}
                  width={sliceW}
                  height={height}
                  fill="transparent"
                />
              </g>
            );
          })}
        </svg>
      </div>

      <div className="grid grid-cols-6 gap-1 pt-1.5 text-center tabular-nums">
        {coords.map((pt) => {
          const isSelected = selectedPeriod === pt.ym;
          const isHover = hoveredYm === pt.ym;
          return (
            <button
              key={`${pt.ym}_axis`}
              type="button"
              onMouseEnter={() => {
                setHoveredYm(pt.ym);
                onHoverPeriod(pt.ym);
              }}
              onMouseLeave={() => {
                setHoveredYm((cur) => (cur === pt.ym ? null : cur));
                onHoverPeriod(null);
              }}
              onClick={() => onSelectPeriod(isSelected ? 'ALL' : pt.ym)}
              className={`py-0.5 rounded-md text-[10px] leading-tight cursor-pointer ${
                isSelected
                  ? 'studio-pill-active font-bold text-[#005aab]'
                  : isHover
                    ? 'bg-slate-200/70 text-slate-900 font-semibold'
                    : 'font-medium text-slate-500 hover:text-slate-800'
              }`}
            >
              <span>{pt.shortLabel}</span>
              <span className="text-slate-400">/{pt.yearShort}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
  direction?: 'up' | 'left' | 'scale';
}

/**
 * Direct passthrough container (IntersectionObserver fade-reveal removed for instant rendering).
 */
export const ScrollReveal: React.FC<ScrollRevealProps> = ({
  children,
  className = '',
}) => {
  return <div className={className}>{children}</div>;
};

/**
 * Header scroll progress bar disabled for minimal overhead.
 */
export const WorkspaceScrollProgressBar: React.FC = () => null;

/**
 * Lightweight Scroll-to-Top button (appears after scrolling 280px).
 */
export const FloatingScrollToTop: React.FC = () => {
  const btnRef = React.useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let isShown = false;
    const update = () => {
      const shouldShow = window.scrollY > 280;
      const btn = btnRef.current;
      if (btn && shouldShow !== isShown) {
        isShown = shouldShow;
        btn.dataset.visible = shouldShow ? 'true' : 'false';
      }
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
    };
  }, []);

  return (
    <button
      ref={btnRef}
      type="button"
      data-visible="false"
      onClick={() => window.scrollTo({ top: 0, behavior: 'auto' })}
      aria-label="Cuộn lên đầu trang"
      title="Cuộn lên đầu trang"
      className="studio-fab-top fixed z-40 right-4 bottom-20 lg:right-6 lg:bottom-6 w-10 h-10 rounded-full flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#005aab]"
    >
      <svg
        viewBox="0 0 20 20"
        width="16"
        height="16"
        fill="none"
        className="text-slate-700"
        aria-hidden="true"
      >
        <path
          d="M10 15V5M10 5L5.5 9.5M10 5L14.5 9.5"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </button>
  );
};

export interface TableHorizontalScrollRefs {
  controlsWrapRef: React.RefObject<HTMLDivElement | null>;
  leftBtnRef: React.RefObject<HTMLButtonElement | null>;
  rightBtnRef: React.RefObject<HTMLButtonElement | null>;
  percentLabelRef: React.RefObject<HTMLSpanElement | null>;
  hairlineWrapRef: React.RefObject<HTMLDivElement | null>;
  hairlineBarRef: React.RefObject<HTMLDivElement | null>;
  leftShadowRef: React.RefObject<HTMLDivElement | null>;
  rightShadowRef: React.RefObject<HTMLDivElement | null>;
  scrollByDelta: (delta: number) => void;
}

/**
 * Zero-re-render horizontal scroll tracker for the wide contract ledger table.
 * Updates DOM refs directly inside rAF and ignores vertical-only scroll ticks.
 */
export function useTableHorizontalScroll(
  containerRef: React.RefObject<HTMLDivElement | null>,
  depsKey?: number | string
): TableHorizontalScrollRefs {
  const controlsWrapRef = React.useRef<HTMLDivElement>(null);
  const leftBtnRef = React.useRef<HTMLButtonElement>(null);
  const rightBtnRef = React.useRef<HTMLButtonElement>(null);
  const percentLabelRef = React.useRef<HTMLSpanElement>(null);
  const hairlineWrapRef = React.useRef<HTMLDivElement>(null);
  const hairlineBarRef = React.useRef<HTMLDivElement>(null);
  const leftShadowRef = React.useRef<HTMLDivElement>(null);
  const rightShadowRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let rafId = 0;
    let cachedMax = 0;
    let lastLeft = -1;
    let lastHasOverflow: boolean | null = null;
    let lastCanLeft: boolean | null = null;
    let lastCanRight: boolean | null = null;
    let lastPct = -1;

    const recalcBounds = () => {
      cachedMax = Math.max(0, el.scrollWidth - el.clientWidth);
    };

    const sync = (force = false) => {
      rafId = 0;
      const left = el.scrollLeft;
      if (!force && left === lastLeft) return;
      lastLeft = left;

      const hasOverflow = cachedMax > 6;
      const canLeft = left > 6;
      const canRight = hasOverflow && left < cachedMax - 6;
      const progress = hasOverflow ? Math.min(1, Math.max(0, left / cachedMax)) : 0;
      const pct = Math.round(progress * 100);

      if (hasOverflow !== lastHasOverflow) {
        lastHasOverflow = hasOverflow;
        if (controlsWrapRef.current) {
          controlsWrapRef.current.style.display = hasOverflow ? '' : 'none';
        }
        if (hairlineWrapRef.current) {
          hairlineWrapRef.current.style.display = hasOverflow ? '' : 'none';
        }
      }

      if (canLeft !== lastCanLeft) {
        lastCanLeft = canLeft;
        if (leftBtnRef.current) leftBtnRef.current.disabled = !canLeft;
        if (leftShadowRef.current) leftShadowRef.current.style.opacity = canLeft ? '1' : '0';
      }

      if (canRight !== lastCanRight) {
        lastCanRight = canRight;
        if (rightBtnRef.current) rightBtnRef.current.disabled = !canRight;
        if (rightShadowRef.current) rightShadowRef.current.style.opacity = canRight ? '1' : '0';
      }

      if (hasOverflow && hairlineBarRef.current) {
        hairlineBarRef.current.style.transform = `scaleX(${Math.max(0.06, progress).toFixed(3)})`;
      }

      if (pct !== lastPct) {
        lastPct = pct;
        if (percentLabelRef.current) {
          percentLabelRef.current.textContent = `${pct}%`;
        }
      }
    };

    const onScroll = () => {
      if (el.scrollLeft === lastLeft) return;
      if (!rafId) rafId = window.requestAnimationFrame(() => sync(false));
    };

    const onResizeOrLayout = () => {
      recalcBounds();
      if (!rafId) rafId = window.requestAnimationFrame(() => sync(true));
    };

    recalcBounds();
    sync(true);
    el.addEventListener('scroll', onScroll, { passive: true });
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(onResizeOrLayout);
      ro.observe(el);
    }
    window.addEventListener('resize', onResizeOrLayout, { passive: true });

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResizeOrLayout);
      ro?.disconnect();
    };
  }, [containerRef, depsKey]);

  const scrollByDelta = React.useCallback(
    (delta: number) => {
      const el = containerRef.current;
      if (!el) return;
      el.scrollBy({ left: delta, behavior: 'smooth' });
    },
    [containerRef]
  );

  return {
    controlsWrapRef,
    leftBtnRef,
    rightBtnRef,
    percentLabelRef,
    hairlineWrapRef,
    hairlineBarRef,
    leftShadowRef,
    rightShadowRef,
    scrollByDelta,
  };
}
