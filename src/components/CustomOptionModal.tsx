import React, { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2, X } from 'lucide-react';

interface CustomOptionModalProps {
  open: boolean;
  type: 'service' | 'docStatus';
  items: string[];
  onClose: () => void;
  onAdd: (value: string) => Promise<void>;
  onRename: (index: number, newValue: string) => Promise<boolean>;
  onDelete: (index: number) => Promise<void>;
}

export const CustomOptionModal: React.FC<CustomOptionModalProps> = ({
  open,
  type,
  items,
  onClose,
  onAdd,
  onRename,
  onDelete,
}) => {
  const [inputValue, setInputValue] = useState('');
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setInputValue('');
      setEditingIndex(null);
      setEditingText('');
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open, type]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inputValue.trim();
    if (!clean) return;
    await onAdd(clean);
    setInputValue('');
  };

  const startEdit = (idx: number, val: string) => {
    setEditingIndex(idx);
    setEditingText(val);
  };

  const saveEdit = async (idx: number) => {
    const ok = await onRename(idx, editingText);
    if (ok) {
      setEditingIndex(null);
      setEditingText('');
    }
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 border border-slate-200">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-base font-bold text-slate-900">
            {type === 'service'
              ? 'Quản Lý Danh Mục Loại Dịch Vụ'
              : 'Quản Lý Danh Mục Trạng Thái Hồ Sơ'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              {type === 'service'
                ? 'Thêm loại dịch vụ mới (VD: VNPT-MyTV, VNPT-POS...)'
                : 'Thêm trạng thái hồ sơ mới (VD: Chờ nghiệm thu, Đã hủy...)'}
            </label>
            <div className="flex items-center gap-2">
              <input
                ref={inputRef}
                type="text"
                required
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                placeholder="Nhập tên mục mới..."
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm cursor-pointer shrink-0"
              >
                + Thêm
              </button>
            </div>
          </div>
        </form>

        <div className="mt-4 pt-3 border-t border-slate-100">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2">
            Danh sách hiện có (Sửa hoặc xóa mục thừa):
          </div>
          <div className="max-h-52 overflow-y-auto space-y-1.5 pr-1">
            {items.length === 0 ? (
              <div className="text-xs text-slate-400 italic py-2 text-center">Danh sách trống.</div>
            ) : (
              items.map((item, idx) => (
                <div
                  key={`${item}-${idx}`}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                >
                  {editingIndex === idx ? (
                    <>
                      <input
                        type="text"
                        autoFocus
                        value={editingText}
                        onChange={(e) => setEditingText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            saveEdit(idx);
                          }
                        }}
                        className="flex-1 px-2 py-1 rounded-lg border border-blue-400 text-xs font-semibold bg-white"
                      />
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => saveEdit(idx)}
                          className="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                        >
                          Lưu
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingIndex(null)}
                          className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 text-[11px] font-semibold cursor-pointer"
                        >
                          Hủy
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <span className="font-medium text-slate-800 truncate">{item}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(idx, item)}
                          className="p-1 rounded-lg text-blue-600 hover:bg-blue-100 transition cursor-pointer"
                          title="Sửa tên mục này"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDelete(idx)}
                          className="p-1 rounded-lg text-red-600 hover:bg-red-100 transition cursor-pointer"
                          title="Xóa mục thừa này"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="flex justify-end pt-4 mt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
