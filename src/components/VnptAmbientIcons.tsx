import React from 'react';
import { Cloud, FileSignature, ReceiptText, Send } from 'lucide-react';

/**
 * Subtle GPU-composited gliding VNPT icons that drift smoothly back and forth
 * across the top workspace header without interfering with buttons or dropdowns.
 */
export const VnptHeaderAmbientIcons: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="vnpt-ambient-track pointer-events-none select-none absolute inset-0 overflow-hidden z-0 print:hidden"
    >
      {/* Lane 1: Paper plane gliding left <-> right */}
      <div className="vnpt-glide-lane vnpt-glide-a top-[6px]">
        <span className="inline-flex items-center justify-center text-sky-100/35">
          <Send className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 2: Cloud gliding right <-> left */}
      <div className="vnpt-glide-lane vnpt-glide-b top-[14px]">
        <span className="inline-flex items-center justify-center text-white/25">
          <Cloud className="w-4 h-4" />
        </span>
      </div>

      {/* Lane 3: Digital signature gliding left <-> right */}
      <div className="vnpt-glide-lane vnpt-glide-c bottom-[6px]">
        <span className="inline-flex items-center justify-center text-sky-200/30">
          <FileSignature className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* Lane 4: E-invoice gliding right <-> left */}
      <div className="vnpt-glide-lane vnpt-glide-d top-[10px]">
        <span className="inline-flex items-center justify-center text-sky-100/25">
          <ReceiptText className="w-3.5 h-3.5" />
        </span>
      </div>
    </div>
  );
};

/**
 * Delicate floating digital-transformation icons gently patrolling the upper band
 * of the VNPT login hero on both desktop and mobile.
 */
export const VnptHeroAmbientIcons: React.FC = () => {
  return (
    <div
      aria-hidden="true"
      className="vnpt-ambient-track pointer-events-none select-none absolute inset-x-0 top-0 h-[56%] overflow-hidden z-[5] print:hidden"
    >
      <div className="vnpt-glide-lane vnpt-hero-glide-1 top-[16%]">
        <span className="vnpt-floating-badge inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/80 backdrop-blur-xs border border-sky-200/80 text-[#005aab] shadow-xs">
          <Send className="w-3.5 h-3.5" />
        </span>
      </div>

      <div className="vnpt-glide-lane vnpt-hero-glide-2 top-[44%]">
        <span className="vnpt-floating-badge inline-flex items-center justify-center w-7 h-7 rounded-lg bg-white/75 backdrop-blur-xs border border-sky-200/80 text-[#0066cc] shadow-xs">
          <FileSignature className="w-3.5 h-3.5" />
        </span>
      </div>

      <div className="vnpt-glide-lane vnpt-hero-glide-3 top-[26%]">
        <span className="vnpt-floating-badge inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/75 backdrop-blur-xs border border-sky-200/80 text-sky-700 shadow-xs">
          <ReceiptText className="w-3 h-3" />
        </span>
      </div>
    </div>
  );
};
