import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Eraser,
  Italic,
  Search,
  Sparkles,
  Tag,
  X,
} from 'lucide-react';
import {
  PdfExtractedSpan,
  PdfOverlayField,
  PdfRenderedPageInfo,
  resolvePdfOverlayFieldValue,
} from '../utils/pdfOverlayTemplate';
import { WORD_MERGE_TAG_GROUPS } from '../utils/wordTemplateStore';

interface PdfOverlayCanvasProps {
  pages: PdfRenderedPageInfo[];
  spans?: PdfExtractedSpan[];
  fields: PdfOverlayField[];
  dataMap?: Record<string, unknown>;
  showSamplePreview?: boolean;
  editable?: boolean;
  zoom?: number;
  selectedFieldId?: string | null;
  onSelectFieldId?: (id: string | null) => void;
  onUpsertField?: (field: PdfOverlayField) => void;
  onRemoveField?: (id: string) => void;
  onPageDoubleClick?: (
    pageIndex: number,
    displayIndex: number,
    clientX: number,
    clientY: number
  ) => void;
}

interface FloatingPdfPickerState {
  pageIndex: number;
  fieldId?: string;
  spanId?: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  originalText: string;
  contextText: string;
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  colorHex: string;
  align: 'left' | 'center' | 'right';
  maskBgColor: string;
  draftTag: string;
  anchorScreenRect: { top: number; left: number; bottom: number };
}

function getFontCssStack(fontFamily?: string): string {
  if (/times|cambria|georgia|serif|tinos/i.test(fontFamily || '')) {
    return '"Times New Roman", "Tinos", "Noto Serif", serif';
  }
  if (/courier|mono/i.test(fontFamily || '')) {
    return '"Courier New", "JetBrains Mono", monospace';
  }
  return `"${fontFamily || 'Arial'}", "Arimo", "Noto Sans", sans-serif`;
}

export const PdfOverlayCanvas: React.FC<PdfOverlayCanvasProps> = ({
  pages,
  spans = [],
  fields,
  dataMap = {},
  showSamplePreview = false,
  editable = false,
  zoom = 1,
  selectedFieldId,
  onSelectFieldId,
  onUpsertField,
  onRemoveField,
  onPageDoubleClick,
}) => {
  const [picker, setPicker] = useState<FloatingPdfPickerState | null>(null);
  const [tagSearch, setTagSearch] = useState('');
  const [dragBox, setDragBox] = useState<{
    pageIndex: number;
    startXPct: number;
    startYPct: number;
    currXPct: number;
    currYPct: number;
  } | null>(null);
  const pageContainerRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const selectableGroups = useMemo(() => {
    const groups = WORD_MERGE_TAG_GROUPS.map((g) => ({
      groupTitle: g.groupTitle,
      items: g.items.filter((it) => !it.tag.startsWith('{#') && !it.tag.startsWith('{/')),
    })).filter((g) => g.items.length > 0);

    const extraLineTags = {
      groupTitle: 'Dòng hàng hóa hóa đơn (Dòng 1)',
      items: [
        { tag: '{stt}', label: 'Số thứ tự (STT)', example: '1' },
        { tag: '{ten_hh_dv}', label: 'Tên hàng hóa / dịch vụ', example: 'Chữ ký số VNPT-SmartCA' },
        { tag: '{dvt}', label: 'Đơn vị tính (ĐVT)', example: 'Gói' },
        { tag: '{so_luong}', label: 'Số lượng', example: '13' },
        { tag: '{don_gia}', label: 'Đơn giá', example: '50.000' },
        { tag: '{thanh_tien}', label: 'Thành tiền chưa VAT', example: '650.000' },
      ],
    };

    const sorted = [extraLineTags, ...groups];
    const q = tagSearch.trim().toLowerCase();
    if (!q) return sorted;
    return sorted
      .map((g) => ({
        ...g,
        items: g.items.filter(
          (it) =>
            it.tag.toLowerCase().includes(q) ||
            it.label.toLowerCase().includes(q) ||
            it.example.toLowerCase().includes(q)
        ),
      }))
      .filter((g) => g.items.length > 0);
  }, [tagSearch]);

  useEffect(() => {
    if (!picker) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPicker(null);
    };
    const onMouseDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setPicker(null);
      }
    };
    window.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [picker]);

  const openPickerForField = (f: PdfOverlayField, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    onSelectFieldId?.(f.id);
    setTagSearch('');
    setPicker({
      pageIndex: f.pageIndex,
      fieldId: f.id,
      xPct: f.xPct,
      yPct: f.yPct,
      wPct: f.wPct,
      hPct: f.hPct,
      originalText: f.originalText,
      contextText: '',
      fontFamily: f.fontFamily,
      fontSizePt: f.fontSizePt,
      bold: Boolean(f.bold),
      italic: Boolean(f.italic),
      colorHex: f.colorHex || '0F172A',
      align: f.align || 'left',
      maskBgColor: f.maskBgColor || '#ffffff',
      draftTag: f.tag,
      anchorScreenRect: { top: rect.top, left: rect.left, bottom: rect.bottom },
    });
  };

  const openPickerForSpan = (sp: PdfExtractedSpan, el: HTMLElement) => {
    const existingField = fields.find(
      (f) =>
        f.pageIndex === sp.pageIndex &&
        Math.abs(f.xPct - sp.xPct) < 1.2 &&
        Math.abs(f.yPct - sp.yPct) < 1.2
    );
    if (existingField) {
      openPickerForField(existingField, el);
      return;
    }

    const rect = el.getBoundingClientRect();
    setTagSearch('');
    setPicker({
      pageIndex: sp.pageIndex,
      spanId: sp.id,
      xPct: sp.xPct,
      yPct: sp.yPct,
      wPct: sp.wPct,
      hPct: sp.hPct,
      originalText: sp.text,
      contextText: sp.contextText,
      fontFamily: sp.fontFamily,
      fontSizePt: sp.fontSizePt,
      bold: sp.bold,
      italic: sp.italic,
      colorHex: sp.colorHex || '0F172A',
      align: sp.align || 'left',
      maskBgColor: sp.maskBgColor || '#ffffff',
      draftTag: '',
      anchorScreenRect: { top: rect.top, left: rect.left, bottom: rect.bottom },
    });
  };

  const commitPickerTag = (tagTextOverride?: string) => {
    if (!picker || !onUpsertField) return;
    const finalTag = (tagTextOverride ?? picker.draftTag).trim();
    if (!finalTag) return;

    const fieldId =
      picker.fieldId ||
      `pdffld_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

    onUpsertField({
      id: fieldId,
      pageIndex: picker.pageIndex,
      xPct: picker.xPct,
      yPct: picker.yPct,
      wPct: picker.wPct,
      hPct: picker.hPct,
      tag: finalTag,
      originalText: picker.originalText,
      fontFamily: picker.fontFamily,
      fontSizePt: picker.fontSizePt,
      bold: picker.bold,
      italic: picker.italic,
      colorHex: picker.colorHex,
      align: picker.align,
      maskBgColor: picker.maskBgColor,
    });
    setPicker(null);
  };

  const handleSurfaceMouseDown = (
    pageIndex: number,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (!editable || e.button !== 0) return;
    const targetEl = e.target as HTMLElement;
    if (targetEl.closest('[data-pdf-interactive="true"]')) return;

    const host = pageContainerRefs.current[pageIndex];
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(98, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(98, ((e.clientY - rect.top) / rect.height) * 100));
    setDragBox({
      pageIndex,
      startXPct: xPct,
      startYPct: yPct,
      currXPct: xPct,
      currYPct: yPct,
    });
  };

  const handleSurfaceMouseMove = (
    pageIndex: number,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (!dragBox || dragBox.pageIndex !== pageIndex) return;
    const host = pageContainerRefs.current[pageIndex];
    if (!host) return;
    const rect = host.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(99, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(99, ((e.clientY - rect.top) / rect.height) * 100));
    setDragBox((prev) => (prev ? { ...prev, currXPct: xPct, currYPct: yPct } : null));
  };

  const handleSurfaceMouseUp = (
    pageIndex: number,
    e: React.MouseEvent<HTMLDivElement>
  ) => {
    if (!dragBox || dragBox.pageIndex !== pageIndex) return;
    const minX = Math.min(dragBox.startXPct, dragBox.currXPct);
    const minY = Math.min(dragBox.startYPct, dragBox.currYPct);
    const wPct = Math.abs(dragBox.currXPct - dragBox.startXPct);
    const hPct = Math.abs(dragBox.currYPct - dragBox.startYPct);
    setDragBox(null);

    if (wPct < 2.2 || hPct < 0.8) return;

    const firstFont = spans[0]?.fontFamily || 'Times New Roman';
    setTagSearch('');
    setPicker({
      pageIndex,
      xPct: Number(minX.toFixed(2)),
      yPct: Number(minY.toFixed(2)),
      wPct: Number(wPct.toFixed(2)),
      hPct: Number(Math.max(1.8, hPct).toFixed(2)),
      originalText: '',
      contextText: 'Vùng vẽ thủ công trên trang PDF',
      fontFamily: firstFont,
      fontSizePt: 10.5,
      bold: false,
      italic: false,
      colorHex: '0F172A',
      align: 'left',
      maskBgColor: 'transparent',
      draftTag: '',
      anchorScreenRect: {
        top: e.clientY,
        left: e.clientX,
        bottom: e.clientY + 20,
      },
    });
  };

  return (
    <div className="flex flex-col items-center gap-4 select-none">
      {pages.map((page, displayIdx) => {
        const displayWidthPx = Math.round(page.widthPt * 1.3333 * zoom);
        const displayHeightPx = Math.round(page.heightPt * 1.3333 * zoom);
        const scalePtToDisplayPx = displayWidthPx / Math.max(1, page.widthPt);

        const pageFields = fields.filter((f) => f.pageIndex === page.pageIndex);
        const pageSpans = editable
          ? spans.filter((sp) => sp.pageIndex === page.pageIndex)
          : [];

        return (
          <div
            key={page.pageIndex}
            data-pdf-page-index={page.pageIndex}
            className="flex flex-col items-center gap-1 shrink-0"
          >
            {pages.length > 1 && (
              <div
                style={{ width: `${displayWidthPx}px` }}
                onDoubleClick={(e) => {
                  if (onPageDoubleClick) {
                    e.preventDefault();
                    e.stopPropagation();
                    setPicker(null);
                    onPageDoubleClick(page.pageIndex, displayIdx, e.clientX, e.clientY);
                  }
                }}
                title={
                  onPageDoubleClick
                    ? 'Nhấp đúp để mở menu xóa trang này'
                    : undefined
                }
                className={`flex items-center justify-between px-2 py-0.5 text-[11px] font-semibold text-slate-600 ${
                  onPageDoubleClick ? 'cursor-pointer hover:text-rose-700' : ''
                }`}
              >
                <span>
                  Trang {displayIdx + 1} / {pages.length}
                </span>
                <span className="text-[10.5px] text-[#005aab] tabular-nums">
                  {pageFields.length > 0 ? `${pageFields.length} biến đã gắn` : 'Chưa gắn biến'}
                </span>
              </div>
            )}
            <div
              ref={(el) => {
                pageContainerRefs.current[page.pageIndex] = el;
              }}
              onMouseDown={(e) => handleSurfaceMouseDown(page.pageIndex, e)}
              onMouseMove={(e) => handleSurfaceMouseMove(page.pageIndex, e)}
              onMouseUp={(e) => handleSurfaceMouseUp(page.pageIndex, e)}
              onDoubleClick={(e) => {
                if (!onPageDoubleClick) return;
                const el = e.target as HTMLElement | null;
                if (editable && el?.closest('[data-pdf-interactive="true"]')) return;
                e.preventDefault();
                e.stopPropagation();
                setPicker(null);
                onPageDoubleClick(page.pageIndex, displayIdx, e.clientX, e.clientY);
              }}
              style={{
                width: `${displayWidthPx}px`,
                height: `${displayHeightPx}px`,
              }}
              title={
                onPageDoubleClick
                  ? 'Nhấp đúp vào trang để mở menu xóa trang dư thừa'
                  : undefined
              }
              className={`relative bg-white shadow-md border border-slate-300 overflow-hidden shrink-0 ${
                editable ? 'cursor-crosshair' : onPageDoubleClick ? 'cursor-pointer' : ''
              }`}
            >
              {/* 100% Pixel-Perfect Original PDF Page */}
              <img
                src={page.imageDataUrl}
                alt={`Trang ${page.pageIndex + 1}`}
                draggable={false}
                className="w-full h-full object-fill pointer-events-none block"
              />

            {/* Clickable extracted spans in Edit Mode */}
            {editable &&
              pageSpans.map((sp) => {
                const alreadyMapped = pageFields.some(
                  (f) =>
                    Math.abs(f.xPct - sp.xPct) < 1.2 && Math.abs(f.yPct - sp.yPct) < 1.2
                );
                if (alreadyMapped) return null;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    data-pdf-interactive="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      openPickerForSpan(sp, e.currentTarget);
                    }}
                    title={`Bấm để gắn biến thay cho: "${sp.text}"`}
                    style={{
                      left: `${sp.xPct}%`,
                      top: `${sp.yPct}%`,
                      width: `${sp.wPct}%`,
                      height: `${sp.hPct}%`,
                    }}
                    className="absolute rounded-[2px] border border-transparent hover:border-blue-500/80 hover:bg-blue-500/15 transition cursor-pointer z-10"
                  />
                );
              })}

            {/* Mapped variable overlay fields */}
            {pageFields.map((field) => {
              const isSelected = selectedFieldId === field.id;
              const mergedValue = resolvePdfOverlayFieldValue(field, dataMap);
              const pxFont = Math.max(8, (field.fontSizePt || 10.5) * scalePtToDisplayPx);
              const justifyCls =
                field.align === 'center'
                  ? 'justify-center text-center'
                  : field.align === 'right'
                  ? 'justify-end text-right'
                  : 'justify-start text-left';

              // Live sample preview / Final merged invoice view: clean white/sampled mask + merged typography
              if (!editable || showSamplePreview) {
                return (
                  <div
                    key={field.id}
                    data-pdf-interactive={editable ? 'true' : undefined}
                    onClick={
                      editable
                        ? (e) => {
                            e.stopPropagation();
                            openPickerForField(field, e.currentTarget);
                          }
                        : undefined
                    }
                    style={{
                      left: `${field.xPct}%`,
                      top: `${field.yPct}%`,
                      width: `${Math.max(field.wPct, 3)}%`,
                      minHeight: `${field.hPct}%`,
                      backgroundColor:
                        field.maskBgColor === 'transparent'
                          ? 'transparent'
                          : field.maskBgColor || '#ffffff',
                      fontFamily: getFontCssStack(field.fontFamily),
                      fontSize: `${pxFont.toFixed(1)}px`,
                      fontWeight: field.bold ? 700 : 400,
                      fontStyle: field.italic ? 'italic' : 'normal',
                      color: `#${String(field.colorHex || '0F172A').replace(/^#/, '')}`,
                      lineHeight: 1.16,
                    }}
                    className={`absolute flex items-center ${justifyCls} z-20 px-[1px] ${
                      editable
                        ? 'cursor-pointer hover:outline hover:outline-1 hover:outline-blue-500'
                        : ''
                    }`}
                  >
                    <span className="w-full break-words">{mergedValue}</span>
                  </div>
                );
              }

              // Interactive Variable Tag View (mask underlying old value + crisp indigo pill)
              return (
                <button
                  key={field.id}
                  type="button"
                  data-pdf-interactive="true"
                  onClick={(e) => {
                    e.stopPropagation();
                    openPickerForField(field, e.currentTarget);
                  }}
                  title={`Biến ${field.tag} (thay thế: "${field.originalText || 'Vùng trống'}") — Bấm để sửa`}
                  style={{
                    left: `${field.xPct}%`,
                    top: `${field.yPct}%`,
                    minWidth: `${Math.max(field.wPct, 3.5)}%`,
                    minHeight: `${field.hPct}%`,
                    backgroundColor:
                      field.maskBgColor === 'transparent'
                        ? 'rgba(238, 242, 255, 0.9)'
                        : field.maskBgColor || '#ffffff',
                    fontFamily: getFontCssStack(field.fontFamily),
                    fontSize: `${Math.max(9.5, pxFont * 0.92).toFixed(1)}px`,
                    lineHeight: 1.15,
                  }}
                  className={`absolute flex items-center ${justifyCls} px-1 rounded-[3px] border z-20 transition cursor-pointer ${
                    isSelected
                      ? 'border-[#005aab] bg-blue-50/95 text-[#005aab] ring-2 ring-[#005aab]/30 font-bold'
                      : 'border-indigo-400/90 bg-indigo-50/95 text-indigo-800 hover:border-[#005aab] font-semibold'
                  }`}
                >
                  <span className="truncate max-w-full">{field.tag}</span>
                </button>
              );
            })}

            {/* Active drag selection box */}
            {dragBox && dragBox.pageIndex === page.pageIndex && (
              <div
                style={{
                  left: `${Math.min(dragBox.startXPct, dragBox.currXPct)}%`,
                  top: `${Math.min(dragBox.startYPct, dragBox.currYPct)}%`,
                  width: `${Math.abs(dragBox.currXPct - dragBox.startXPct)}%`,
                  height: `${Math.abs(dragBox.currYPct - dragBox.startYPct)}%`,
                }}
                className="absolute border-2 border-dashed border-[#005aab] bg-[#005aab]/10 pointer-events-none z-30"
              />
            )}
            </div>
          </div>
        );
      })}

      {/* Floating Variable Picker Popover for PDF spans/fields */}
      {editable && picker && (() => {
        const popoverHeight = 420;
        const popoverWidth = 328;
        const fitsBelow = picker.anchorScreenRect.bottom + popoverHeight + 14 <= window.innerHeight;
        const safeTop = fitsBelow
          ? Math.max(12, picker.anchorScreenRect.bottom + 6)
          : Math.max(
              12,
              Math.min(
                window.innerHeight - popoverHeight - 12,
                picker.anchorScreenRect.top - popoverHeight - 6
              )
            );
        const safeLeft = Math.min(
          Math.max(12, picker.anchorScreenRect.left),
          Math.max(12, window.innerWidth - popoverWidth - 12)
        );
        return (
        <div
          ref={popoverRef}
          style={{
            position: 'fixed',
            top: `${safeTop}px`,
            left: `${safeLeft}px`,
            width: `${popoverWidth}px`,
          }}
          className="z-[220] bg-white rounded-xl border border-slate-300 shadow-2xl p-3 space-y-2.5 text-xs max-h-[calc(100vh-24px)] overflow-y-auto"
        >
          <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-200">
            <div className="min-w-0">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-[#005aab]" />
                <span>{picker.fieldId ? 'Chỉnh sửa biến trên PDF gốc' : 'Gắn biến vào bản PDF gốc'}</span>
              </div>
              {picker.originalText && (
                <div className="text-[11px] text-slate-500 truncate mt-0.5">
                  Chữ gốc: <strong className="text-slate-700">"{picker.originalText}"</strong>
                </div>
              )}
              <div className="text-[10.5px] text-emerald-700 font-medium mt-0.5">
                Font gốc: {picker.fontFamily} · {picker.fontSizePt}pt
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPicker(null)}
              className="p-1 rounded-md hover:bg-slate-100 text-slate-400 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Style controls (Align, Bold, Italic, Size, Mask background) */}
          <div className="flex items-center justify-between gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
            <div className="inline-flex items-center gap-0.5">
              {(['left', 'center', 'right'] as const).map((al) => (
                <button
                  key={al}
                  type="button"
                  onClick={() => setPicker((p) => (p ? { ...p, align: al } : p))}
                  className={`w-6 h-6 rounded inline-flex items-center justify-center cursor-pointer ${
                    picker.align === al
                      ? 'bg-white text-[#005aab] shadow-xs border border-slate-200'
                      : 'text-slate-500 hover:bg-white'
                  }`}
                  title={`Căn ${al}`}
                >
                  {al === 'left' ? (
                    <AlignLeft className="w-3.5 h-3.5" />
                  ) : al === 'center' ? (
                    <AlignCenter className="w-3.5 h-3.5" />
                  ) : (
                    <AlignRight className="w-3.5 h-3.5" />
                  )}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setPicker((p) => (p ? { ...p, bold: !p.bold } : p))}
                className={`w-6 h-6 rounded inline-flex items-center justify-center cursor-pointer ${
                  picker.bold
                    ? 'bg-white text-[#005aab] shadow-xs border border-slate-200'
                    : 'text-slate-500 hover:bg-white'
                }`}
                title="In đậm"
              >
                <Bold className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPicker((p) => (p ? { ...p, italic: !p.italic } : p))}
                className={`w-6 h-6 rounded inline-flex items-center justify-center cursor-pointer ${
                  picker.italic
                    ? 'bg-white text-[#005aab] shadow-xs border border-slate-200'
                    : 'text-slate-500 hover:bg-white'
                }`}
                title="In nghiêng"
              >
                <Italic className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                step={0.5}
                min={6.5}
                max={32}
                value={picker.fontSizePt}
                onChange={(e) =>
                  setPicker((p) =>
                    p ? { ...p, fontSizePt: Math.max(6.5, Number(e.target.value) || 10) } : p
                  )
                }
                className="w-12 h-6 px-1 rounded border border-slate-300 bg-white text-[11px] font-semibold text-center"
                title="Cỡ chữ (pt)"
              />
              <button
                type="button"
                onClick={() =>
                  setPicker((p) =>
                    p
                      ? {
                          ...p,
                          maskBgColor: p.maskBgColor === 'transparent' ? '#ffffff' : 'transparent',
                        }
                      : p
                  )
                }
                className={`h-6 px-1.5 rounded text-[10px] font-semibold border cursor-pointer ${
                  picker.maskBgColor === 'transparent'
                    ? 'bg-white text-slate-600 border-slate-300'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
                title="Bật để che chữ cũ trên PDF, tắt nếu ghi lên vùng trống"
              >
                {picker.maskBgColor === 'transparent' ? 'Nền trong' : 'Che chữ cũ'}
              </button>
            </div>
          </div>

          {/* Custom composite tag input */}
          <div className="flex gap-1.5">
            <input
              type="text"
              value={picker.draftTag}
              onChange={(e) => setPicker((p) => (p ? { ...p, draftTag: e.target.value } : p))}
              placeholder="VD: {ten_don_vi_mua} hoặc Ngày {ngay_hd}..."
              className="flex-1 h-8 px-2 rounded-lg border border-slate-300 font-mono text-[11px] focus:border-[#005aab] focus:outline-none"
            />
            <button
              type="button"
              disabled={!picker.draftTag.trim()}
              onClick={() => commitPickerTag()}
              className="h-8 px-2.5 rounded-lg bg-[#005aab] hover:bg-[#004a8f] text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Áp dụng</span>
            </button>
          </div>

          {/* Search & quick pick tags */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={tagSearch}
              onChange={(e) => setTagSearch(e.target.value)}
              placeholder="Tìm nhanh biến (ten_don_vi_mua, mst, tong_tien...)"
              className="w-full h-7 pl-8 pr-2.5 rounded-md border border-slate-200 bg-slate-50 text-[11px] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="max-h-48 overflow-y-auto space-y-2 pr-1">
            {selectableGroups.map((g) => (
              <div key={g.groupTitle} className="space-y-0.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 sticky top-0 bg-white py-0.5">
                  {g.groupTitle}
                </div>
                {g.items.map((it) => (
                  <button
                    key={it.tag}
                    type="button"
                    onClick={() => commitPickerTag(it.tag)}
                    className="w-full text-left px-2 py-1 rounded hover:bg-blue-50 flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <span className="truncate text-slate-700 font-medium">{it.label}</span>
                    <span className="font-mono text-[10.5px] font-bold text-indigo-700 shrink-0">
                      {it.tag}
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>

          {picker.fieldId && onRemoveField && (
            <div className="pt-1.5 border-t border-slate-200 flex justify-between items-center">
              <span className="text-[10.5px] text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3" /> Giữ nguyên 100% chữ &amp; khung PDF khác
              </span>
              <button
                type="button"
                onClick={() => {
                  onRemoveField(picker.fieldId!);
                  setPicker(null);
                }}
                className="h-7 px-2 rounded-md text-rose-600 hover:bg-rose-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Eraser className="w-3 h-3" />
                <span>Gỡ biến</span>
              </button>
            </div>
          )}
        </div>
        );
      })()}
    </div>
  );
};
