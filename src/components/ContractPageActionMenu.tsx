import React, { useEffect, useRef } from 'react';
import { FileText, RotateCcw, Trash2, X } from 'lucide-react';

export interface ContractPageContextMenuState {
  displayIndex: number;
  originalPageIndex: number;
  totalVisiblePages: number;
  x: number;
  y: number;
}

interface ContractPageActionMenuProps {
  menu: ContractPageContextMenuState | null;
  deletedCount: number;
  onDeletePage: (originalPageIndex: number, displayIndex: number) => void;
  onRestoreAllPages: () => void;
  onClose: () => void;
}

export const ContractPageActionMenu: React.FC<ContractPageActionMenuProps> = ({
  menu,
  deletedCount,
  onDeletePage,
  onRestoreAllPages,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const menuWidth = 256;
  const menuHeight = deletedCount > 0 ? 176 : 136;
  const safeLeft = Math.min(
    Math.max(12, menu.x),
    Math.max(12, window.innerWidth - menuWidth - 12)
  );
  const safeTop = Math.min(
    Math.max(12, menu.y),
    Math.max(12, window.innerHeight - menuHeight - 12)
  );
  const cannotDeleteLast = menu.totalVisiblePages <= 1;

  return (
    <div
      ref={menuRef}
      style={{
        position: 'fixed',
        top: `${safeTop}px`,
        left: `${safeLeft}px`,
        width: `${menuWidth}px`,
      }}
      role="menu"
      aria-label={`Tùy chọn trang ${menu.displayIndex + 1}`}
      className="z-[230] rounded-xl bg-white border border-slate-200 shadow-2xl p-1.5 text-xs select-none"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="px-2.5 py-1.5 mb-1 border-b border-slate-100 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-slate-800">
          <FileText className="w-3.5 h-3.5 text-[#005aab] shrink-0" />
          <span>
            Trang {menu.displayIndex + 1} / {menu.totalVisiblePages}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng menu"
          className="w-5 h-5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 inline-flex items-center justify-center cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        disabled={cannotDeleteLast}
        onClick={() => {
          onDeletePage(menu.originalPageIndex, menu.displayIndex);
          onClose();
        }}
        className="w-full px-2.5 py-2 rounded-lg text-left font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-45 disabled:hover:bg-transparent inline-flex items-center gap-2 transition cursor-pointer disabled:cursor-not-allowed"
        title={
          cannotDeleteLast
            ? 'Hợp đồng phải còn tối thiểu 1 trang'
            : `Xóa toàn bộ nội dung trang ${menu.displayIndex + 1}`
        }
      >
        <Trash2 className="w-3.5 h-3.5 shrink-0" />
        <span>
          {cannotDeleteLast
            ? 'Không thể xóa trang cuối cùng'
            : `Xóa toàn bộ trang ${menu.displayIndex + 1}`}
        </span>
      </button>

      {deletedCount > 0 && (
        <button
          type="button"
          onClick={() => {
            onRestoreAllPages();
            onClose();
          }}
          className="w-full mt-0.5 px-2.5 py-2 rounded-lg text-left font-semibold text-[#005aab] hover:bg-blue-50 inline-flex items-center gap-2 transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 shrink-0" />
          <span>Khôi phục {deletedCount} trang đã xóa</span>
        </button>
      )}
    </div>
  );
};
