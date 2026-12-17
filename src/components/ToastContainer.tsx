import React from 'react';
import { ToastItem } from '../types';

interface ToastContainerProps {
  toasts: ToastItem[];
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts }) => {
  const colorMap: Record<ToastItem['type'], string> = {
    success: 'bg-emerald-600 text-white border-emerald-700',
    error: 'bg-red-600 text-white border-red-700',
    warning: 'bg-amber-500 text-slate-950 border-amber-600',
    info: 'bg-slate-800 text-white border-slate-700',
  };

  return (
    <div className="fixed bottom-16 inset-x-3 sm:inset-x-auto sm:bottom-4 sm:right-4 z-[100] flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`toast-item pointer-events-auto px-4 py-2.5 rounded-xl shadow-xl border text-xs font-semibold flex items-center gap-2 ${
            colorMap[t.type] || colorMap.info
          }`}
        >
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
};
