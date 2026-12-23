let pdfjsLibPromise: Promise<typeof import('pdfjs-dist')> | null = null;
async function getPdfJsLib() {
  if (!pdfjsLibPromise) {
    pdfjsLibPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]).then(([pdfjsLib, workerMod]) => {
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerMod.default;
      return pdfjsLib;
    });
  }
  return pdfjsLibPromise;
}

export interface PdfOverlayField {
  id: string;
  pageIndex: number;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  tag: string; // e.g. "{ten_don_vi_mua}" or "Ngày (date) {ngay_hd} tháng (month) {thang_hd} năm (year) {nam_hd}"
  originalText: string;
  fontFamily: string;
  fontSizePt: number;
  bold?: boolean;
  italic?: boolean;
  colorHex?: string; // 6-char hex without '#'
  align?: 'left' | 'center' | 'right';
  maskBgColor?: string; // '#ffffff' or sampled rgb hex, or 'transparent'
  rowIndex?: number; // 0-based index for ds_hang_hoa / ds_hang_muc items
}

export interface PdfExtractedSpan {
  id: string;
  pageIndex: number;
  text: string;
  contextText: string;
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  fontFamily: string;
  fontSizePt: number;
  bold: boolean;
  italic: boolean;
  colorHex: string;
  align: 'left' | 'center' | 'right';
  maskBgColor: string;
}

export interface PdfRenderedPageInfo {
  pageIndex: number;
  widthPt: number;
  heightPt: number;
  widthPx: number;
  heightPx: number;
  imageDataUrl: string;
}

export interface PdfOverlayExtractedDoc {
  pageCount: number;
  defaultFontFamily: string;
  defaultFontSizePt: number;
  pages: PdfRenderedPageInfo[];
  spans: PdfExtractedSpan[];
}

export function isPdfBinary(buf: ArrayBuffer): boolean {
  if (!buf || buf.byteLength < 5) return false;
  const head = new Uint8Array(buf.slice(0, 5));
  return (
    head[0] === 0x25 && // %
    head[1] === 0x50 && // P
    head[2] === 0x44 && // D
    head[3] === 0x46 && // F
    head[4] === 0x2d // -
  );
}

export function normalizeDetectedPdfFont(rawName?: string, fallbackCss?: string): {
  fontFamily: string;
  bold: boolean;
  italic: boolean;
} {
  const raw = String(rawName || '').trim();
  const clean = raw.replace(/^[A-Z]{6}\+/, '');
  const lower = clean.toLowerCase();
  const bold =
    lower.includes('bold') ||
    lower.includes('black') ||
    lower.includes('heavy') ||
    lower.includes('semibold') ||
    lower.includes('demi') ||
    lower.includes(',700') ||
    lower.includes('-700');
  const italic = lower.includes('italic') || lower.includes('oblique');

  const norm = lower
    .replace(
      /[-_,](regular|roman|normal|book|light|medium|semibold|demibold|bold|italic|oblique|mt|psmt|ps)+/gi,
      ''
    )
    .replace(/[\s_-]+/g, '');

  let fontFamily = '';
  if (
    norm.includes('times') ||
    norm.includes('tinos') ||
    norm.includes('liberationserif') ||
    norm.includes('nimbusrom')
  ) {
    fontFamily = 'Times New Roman';
  } else if (
    norm.includes('arial') ||
    norm.includes('arimo') ||
    norm.includes('liberationsans') ||
    norm.includes('nimbussan')
  ) {
    fontFamily = 'Arial';
  } else if (norm.includes('calibri') || norm.includes('carlito')) {
    fontFamily = 'Calibri';
  } else if (norm.includes('tahoma')) {
    fontFamily = 'Tahoma';
  } else if (norm.includes('verdana')) {
    fontFamily = 'Verdana';
  } else if (norm.includes('roboto')) {
    fontFamily = 'Roboto';
  } else if (norm.includes('segoe')) {
    fontFamily = 'Segoe UI';
  } else if (norm.includes('cambria')) {
    fontFamily = 'Cambria';
  } else if (norm.includes('helvetica')) {
    fontFamily = 'Helvetica';
  } else if (norm.includes('courier')) {
    fontFamily = 'Courier New';
  } else if (fallbackCss && /serif/i.test(fallbackCss) && !/sans-serif/i.test(fallbackCss)) {
    fontFamily = 'Times New Roman';
  } else {
    fontFamily = 'Times New Roman';
  }

  return { fontFamily, bold, italic };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((x) => x.toString(16).padStart(2, '0'))
      .join('')
  );
}

function sampleCanvasPatchColor(
  ctx: CanvasRenderingContext2D,
  widthPx: number,
  heightPx: number,
  xPct: number,
  yPct: number,
  wPct: number,
  hPct: number
): string {
  try {
    const x0 = Math.max(0, Math.floor((xPct / 100) * widthPx));
    const y0 = Math.max(0, Math.floor((yPct / 100) * heightPx));
    const x1 = Math.min(widthPx - 1, Math.ceil(((xPct + wPct) / 100) * widthPx));
    const y1 = Math.min(heightPx - 1, Math.ceil(((yPct + hPct) / 100) * heightPx));

    const samplePoints: Array<[number, number]> = [
      [Math.max(0, x0 - 2), y0],
      [Math.min(widthPx - 1, x1 + 2), y0],
      [Math.max(0, x0 - 2), y1],
      [Math.min(widthPx - 1, x1 + 2), y1],
      [Math.floor((x0 + x1) / 2), Math.max(0, y0 - 2)],
      [Math.floor((x0 + x1) / 2), Math.min(heightPx - 1, y1 + 2)],
    ];

    const brightSamples: Array<[number, number, number]> = [];
    for (const [px, py] of samplePoints) {
      const data = ctx.getImageData(px, py, 1, 1).data;
      const lum = (data[0] + data[1] + data[2]) / 3;
      if (lum >= 210) {
        brightSamples.push([data[0], data[1], data[2]]);
      }
    }
    if (brightSamples.length === 0) return '#ffffff';
    const avgR = brightSamples.reduce((s, c) => s + c[0], 0) / brightSamples.length;
    const avgG = brightSamples.reduce((s, c) => s + c[1], 0) / brightSamples.length;
    const avgB = brightSamples.reduce((s, c) => s + c[2], 0) / brightSamples.length;
    if (avgR >= 246 && avgG >= 246 && avgB >= 246) return '#ffffff';
    return rgbToHex(avgR, avgG, avgB);
  } catch {
    return '#ffffff';
  }
}

export async function extractPdfOverlayDocument(
  pdfBinary: ArrayBuffer,
  maxPages = 40
): Promise<PdfOverlayExtractedDoc> {
  if (!isPdfBinary(pdfBinary)) {
    throw new Error('File không phải định dạng PDF hợp lệ.');
  }

  const pdfjsLib = await getPdfJsLib();
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(pdfBinary.slice(0)),
    verbosity: 0,
    useSystemFonts: true,
  });

  const pdfDoc = await loadingTask.promise;
  const pageCount = Math.min(pdfDoc.numPages || 1, maxPages);

  const pages: PdfRenderedPageInfo[] = [];
  const spans: PdfExtractedSpan[] = [];
  const fontFreq = new Map<string, number>();
  const sizeFreq = new Map<number, number>();

  for (let p = 1; p <= pageCount; p += 1) {
    const page = await pdfDoc.getPage(p);
    const vp1 = page.getViewport({ scale: 1 });
    const maxScale = pageCount > 15 ? 2.0 : 2.6;
    const minScale = pageCount > 15 ? 1.6 : 2.0;
    const targetWidth = pageCount > 15 ? 1240 : 1480;
    const renderScale = Math.min(maxScale, Math.max(minScale, targetWidth / Math.max(1, vp1.width)));
    const vpRender = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(vpRender.width);
    canvas.height = Math.ceil(vpRender.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ canvas 2D để kết xuất PDF.');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport: vpRender,
      canvas,
    }).promise;

    const imageDataUrl = canvas.toDataURL('image/png');
    pages.push({
      pageIndex: p - 1,
      widthPt: vp1.width,
      heightPt: vp1.height,
      widthPx: canvas.width,
      heightPx: canvas.height,
      imageDataUrl,
    });

    const textContent = await page.getTextContent();
    const resolvedFontMetaCache = new Map<
      string,
      { fontFamily: string; bold: boolean; italic: boolean }
    >();

    const getFontMeta = (fontKey: string) => {
      const cached = resolvedFontMetaCache.get(fontKey);
      if (cached) return cached;
      let rawFontName = '';
      try {
        if (page.commonObjs.has(fontKey)) {
          const obj = page.commonObjs.get(fontKey) as { name?: string } | null;
          if (obj?.name) rawFontName = obj.name;
        }
      } catch {
        // ignore missing commonObj
      }
      const styleInfo = textContent.styles?.[fontKey];
      const meta = normalizeDetectedPdfFont(rawFontName, styleInfo?.fontFamily);
      resolvedFontMetaCache.set(fontKey, meta);
      return meta;
    };

    interface RawRun {
      str: string;
      xPt: number;
      yTopPt: number;
      wPt: number;
      hPt: number;
      fontFamily: string;
      fontSizePt: number;
      bold: boolean;
      italic: boolean;
    }

    const rawRuns: RawRun[] = [];
    for (const item of textContent.items) {
      if (!('str' in item)) continue;
      const text = item.str;
      if (!text || !text.trim()) continue;

      // item.transform = [a, b, c, d, tx, ty] in PDF user space (bottom-left origin)
      const [xPt, yBaselineViewport] = vp1.convertToViewportPoint(
        item.transform[4],
        item.transform[5]
      );
      const rawH =
        Math.abs(Number(item.height)) ||
        Math.hypot(item.transform[2], item.transform[3]) ||
        10;
      const fontSizePt = Math.max(6.5, Math.min(36, Math.round(rawH * 2) / 2));
      const wPt = Math.max(4, Number(item.width) || text.length * fontSizePt * 0.45);
      const yTopPt = Math.max(0, yBaselineViewport - fontSizePt * 0.92);
      const hPt = fontSizePt * 1.18;

      const fMeta = getFontMeta(item.fontName);
      fontFreq.set(fMeta.fontFamily, (fontFreq.get(fMeta.fontFamily) || 0) + text.length);
      sizeFreq.set(Math.round(fontSizePt), (sizeFreq.get(Math.round(fontSizePt)) || 0) + text.length);

      rawRuns.push({
        str: text,
        xPt,
        yTopPt,
        wPt,
        hPt,
        fontFamily: fMeta.fontFamily,
        fontSizePt,
        bold: fMeta.bold,
        italic: fMeta.italic,
      });
    }

    // Merge tiny kerning fragments on the SAME line, SAME font & style when gap is tight
    const mergedRuns: RawRun[] = [];
    for (const run of rawRuns) {
      const prev = mergedRuns[mergedRuns.length - 1];
      if (
        prev &&
        Math.abs(prev.yTopPt - run.yTopPt) <= Math.max(2.5, prev.fontSizePt * 0.35) &&
        prev.fontFamily === run.fontFamily &&
        prev.bold === run.bold &&
        prev.italic === run.italic &&
        Math.abs(prev.fontSizePt - run.fontSizePt) <= 1.1
      ) {
        const prevEnd = prev.xPt + prev.wPt;
        const gap = run.xPt - prevEnd;
        if (gap >= -prev.fontSizePt * 0.4 && gap <= prev.fontSizePt * 0.45) {
          const joiner = gap > prev.fontSizePt * 0.16 && !prev.str.endsWith(' ') && !run.str.startsWith(' ') ? ' ' : '';
          prev.str = `${prev.str}${joiner}${run.str}`;
          prev.wPt = Math.max(prev.wPt, run.xPt + run.wPt - prev.xPt);
          prev.hPt = Math.max(prev.hPt, run.hPt);
          continue;
        }
      }
      mergedRuns.push({ ...run });
    }

    // Trim leading ": " or ":" separator cleanly so colons in original PDF stay untouched
    const normalizedRuns: RawRun[] = [];
    for (const run of mergedRuns) {
      const trimmedLeft = run.str.replace(/^\s+/, '');
      const colonMatch = /^(:+\s*)(.+)$/.exec(trimmedLeft);
      if (colonMatch && colonMatch[2].trim().length > 0 && run.str.length > 0) {
        const prefixLen = run.str.indexOf(colonMatch[2]);
        const frac = Math.min(0.65, Math.max(0.03, prefixLen / Math.max(1, run.str.length)));
        const shiftPt = run.wPt * frac;
        normalizedRuns.push({
          ...run,
          str: colonMatch[2].trim(),
          xPt: run.xPt + shiftPt,
          wPt: Math.max(10, run.wPt - shiftPt),
        });
      } else {
        normalizedRuns.push({ ...run, str: run.str.trim() });
      }
    }

    // Build sibling row contextText for every span so AI & auto-mapper know nearby labels
    normalizedRuns.forEach((run, idx) => {
      if (!run.str) return;
      const xPct = Math.max(0, Math.min(99, (run.xPt / vp1.width) * 100));
      const yPct = Math.max(0, Math.min(99, (run.yTopPt / vp1.height) * 100));
      const wPct = Math.max(1.2, Math.min(100 - xPct, (run.wPt / vp1.width) * 100));
      const hPct = Math.max(1.0, Math.min(100 - yPct, (run.hPt / vp1.height) * 100));

      const leftSiblings = normalizedRuns
        .filter(
          (other, oIdx) =>
            oIdx !== idx &&
            Math.abs(other.yTopPt - run.yTopPt) <= Math.max(6, run.fontSizePt * 0.7) &&
            other.xPt < run.xPt &&
            run.xPt - (other.xPt + other.wPt) < vp1.width * 0.65
        )
        .sort((a, b) => a.xPt - b.xPt)
        .map((s) => s.str)
        .join(' ')
        .trim();

      const maskBgColor = sampleCanvasPatchColor(
        ctx,
        canvas.width,
        canvas.height,
        xPct,
        yPct,
        wPct,
        hPct
      );

      spans.push({
        id: `pdfspan_p${p - 1}_${idx}`,
        pageIndex: p - 1,
        text: run.str,
        contextText: leftSiblings,
        xPct: Number(xPct.toFixed(3)),
        yPct: Number(yPct.toFixed(3)),
        wPct: Number(wPct.toFixed(3)),
        hPct: Number(hPct.toFixed(3)),
        fontFamily: run.fontFamily,
        fontSizePt: run.fontSizePt,
        bold: run.bold,
        italic: run.italic,
        colorHex: '0F172A',
        align: 'left',
        maskBgColor,
      });
    });
  }

  const defaultFontFamily =
    Array.from(fontFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ||
    'Times New Roman';
  const defaultFontSizePt =
    Array.from(sizeFreq.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || 11;

  return {
    pageCount,
    defaultFontFamily,
    defaultFontSizePt,
    pages,
    spans,
  };
}

export const LINE_ITEM_FIELD_TAGS = new Set([
  'stt',
  'ten',
  'ten_hh_dv',
  'dvt',
  'so_luong',
  'don_gia',
  'thanh_tien',
  'thue_suat',
  'tien_vat',
  'tien_thue',
  'cong',
  'tong_cong',
  'ghi_chu',
]);

export function resolvePdfOverlayFieldValue(
  field: PdfOverlayField,
  dataMap: Record<string, unknown>,
  fallbackIfMissing = ''
): string {
  const rawTemplate = String(field.tag || '').trim();
  if (!rawTemplate) return fallbackIfMissing;

  const lineItems = Array.isArray(dataMap.ds_hang_hoa)
    ? (dataMap.ds_hang_hoa as Array<Record<string, unknown>>)
    : Array.isArray(dataMap.ds_hang_muc)
    ? (dataMap.ds_hang_muc as Array<Record<string, unknown>>)
    : [];
  const rowItem = lineItems[field.rowIndex ?? 0];

  const resolveKey = (keyRaw: string): string => {
    const k = keyRaw.trim();
    if (!k) return '';

    // Check explicit row-prefixed tags like hh1_ten, hh2_don_gia
    const rowMatch = /^hh(\d+)_([a-z0-9_]+)$/i.exec(k);
    if (rowMatch) {
      const idx = Math.max(0, Number(rowMatch[1]) - 1);
      const subKey = rowMatch[2].toLowerCase();
      const targetRow = lineItems[idx];
      if (!targetRow) return '';
      const val = targetRow[subKey] ?? targetRow[subKey === 'ten' ? 'ten_hh_dv' : subKey];
      return val !== undefined && val !== null ? String(val) : '';
    }

    if (LINE_ITEM_FIELD_TAGS.has(k) && rowItem) {
      const val = rowItem[k];
      if (val !== undefined && val !== null) return String(val);
    }

    const direct = dataMap[k];
    if (direct !== undefined && direct !== null && !Array.isArray(direct)) {
      return String(direct);
    }
    return '';
  };

  if (/^\{[a-zA-Z0-9_.-]+\}$/.test(rawTemplate)) {
    const key = rawTemplate.slice(1, -1);
    const val = resolveKey(key);
    return val;
  }

  return rawTemplate.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (_full, key: string) => {
    return resolveKey(key);
  });
}

// Cached TTF font bytes so exporting PDFs is instantaneous after first load
const ttfFontBytesCache = new Map<string, Uint8Array>();

async function fetchLocalFontBytes(path: string): Promise<Uint8Array | null> {
  const cached = ttfFontBytesCache.get(path);
  if (cached) return cached;
  try {
    const res = await fetch(path);
    if (!res.ok) return null;
    const arr = new Uint8Array(await res.arrayBuffer());
    ttfFontBytesCache.set(path, arr);
    return arr;
  } catch {
    return null;
  }
}

function isSerifFamily(fontFamily?: string): boolean {
  return /times|cambria|georgia|serif|tinos/i.test(fontFamily || '');
}

function parseHexToRgbNorm(hexRaw?: string): [number, number, number] {
  const clean = String(hexRaw || '0F172A').replace(/^#/, '').trim();
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [15 / 255, 23 / 255, 42 / 255];
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

export async function exportPdfWithOverlayFields(
  originalPdfBinary: ArrayBuffer,
  fields: PdfOverlayField[],
  dataMap: Record<string, unknown>
): Promise<{ blob: Blob; bytes: Uint8Array }> {
  const [{ PDFDocument, rgb }, { default: fontkit }] = await Promise.all([
    import('pdf-lib'),
    import('@pdf-lib/fontkit'),
  ]);
  const pdfDoc = await PDFDocument.load(originalPdfBinary.slice(0), {
    ignoreEncryption: true,
  });
  pdfDoc.registerFontkit(fontkit);

  const fontPaths = {
    serifRegular: '/fonts/LiberationSerif-Regular.ttf',
    serifBold: '/fonts/LiberationSerif-Bold.ttf',
    serifItalic: '/fonts/LiberationSerif-Italic.ttf',
    serifBoldItalic: '/fonts/LiberationSerif-BoldItalic.ttf',
    sansRegular: '/fonts/LiberationSans-Regular.ttf',
    sansBold: '/fonts/LiberationSans-Bold.ttf',
    sansItalic: '/fonts/LiberationSans-Italic.ttf',
    sansBoldItalic: '/fonts/LiberationSans-BoldItalic.ttf',
  } as const;

  const loadedFonts = new Map<string, Awaited<ReturnType<typeof pdfDoc.embedFont>>>();
  const getEmbeddedFont = async (
    fontFamily?: string,
    bold?: boolean,
    italic?: boolean
  ) => {
    const serif = isSerifFamily(fontFamily);
    const key = serif
      ? bold && italic
        ? 'serifBoldItalic'
        : bold
        ? 'serifBold'
        : italic
        ? 'serifItalic'
        : 'serifRegular'
      : bold && italic
      ? 'sansBoldItalic'
      : bold
      ? 'sansBold'
      : italic
      ? 'sansItalic'
      : 'sansRegular';

    const existing = loadedFonts.get(key);
    if (existing) return existing;

    const bytes = await fetchLocalFontBytes(fontPaths[key]);
    if (!bytes) {
      const fallbackBytes = await fetchLocalFontBytes(fontPaths.serifRegular);
      if (!fallbackBytes) {
        throw new Error('Không tải được font Unicode nhúng để xuất PDF.');
      }
      const embedded = await pdfDoc.embedFont(fallbackBytes, { subset: true });
      loadedFonts.set(key, embedded);
      return embedded;
    }
    const embedded = await pdfDoc.embedFont(bytes, { subset: true });
    loadedFonts.set(key, embedded);
    return embedded;
  };

  const pdfPages = pdfDoc.getPages();

  for (const field of fields) {
    const page = pdfPages[field.pageIndex];
    if (!page) continue;

    const { width: pageW, height: pageH } = page.getSize();
    const boxX = (field.xPct / 100) * pageW;
    const boxW = Math.max(8, (field.wPct / 100) * pageW);
    const boxH = Math.max(8, (field.hPct / 100) * pageH);
    const boxTopFromTop = (field.yPct / 100) * pageH;
    const boxYBottom = pageH - boxTopFromTop - boxH;

    // 1. Clean background patch covering ONLY the replaced text span
    if (field.maskBgColor !== 'transparent') {
      const [mr, mg, mb] = parseHexToRgbNorm(field.maskBgColor || 'FFFFFF');
      const padX = 1.4;
      const padY = 1.2;
      page.drawRectangle({
        x: Math.max(0, boxX - padX),
        y: Math.max(0, boxYBottom - padY),
        width: boxW + padX * 2,
        height: boxH + padY * 2,
        color: rgb(mr, mg, mb),
      });
    }

    const mergedText = resolvePdfOverlayFieldValue(field, dataMap);
    if (!mergedText) continue;

    const font = await getEmbeddedFont(field.fontFamily, field.bold, field.italic);
    const targetSize = Math.max(6.5, Math.min(34, Number(field.fontSizePt) || 10.5));
    const maxDrawWidth = Math.max(boxW + 6, boxW * 1.05);

    // Shrink font mildly only if text doesn't fit cleanly on single line and width is fixed narrow
    let drawSize = targetSize;
    const measuredAtFull = font.widthOfTextAtSize(mergedText, drawSize);
    if (measuredAtFull > maxDrawWidth && boxH < targetSize * 2.0) {
      const ratio = maxDrawWidth / measuredAtFull;
      if (ratio >= 0.72) {
        drawSize = Math.max(6.5, Number((targetSize * ratio).toFixed(2)));
      }
    }

    const [tr, tg, tb] = parseHexToRgbNorm(field.colorHex || '0F172A');
    const textWidth = font.widthOfTextAtSize(mergedText, drawSize);
    const drawX =
      field.align === 'center'
        ? boxX + Math.max(0, (boxW - textWidth) / 2)
        : field.align === 'right'
        ? boxX + Math.max(0, boxW - textWidth)
        : boxX;
    const baselineY = boxYBottom + Math.max(1.5, (boxH - drawSize) * 0.45 + drawSize * 0.16);

    page.drawText(mergedText, {
      x: drawX,
      y: baselineY,
      size: drawSize,
      font,
      color: rgb(tr, tg, tb),
      maxWidth: boxH >= targetSize * 1.9 ? boxW : undefined,
      lineHeight: drawSize * 1.22,
    });
  }

  const outBytes = await pdfDoc.save();
  const safeUint8 = new Uint8Array(outBytes);
  const blob = new Blob([safeUint8], { type: 'application/pdf' });
  return { blob, bytes: safeUint8 };
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

export async function exportDocxFromPdfOverlay(
  pages: PdfRenderedPageInfo[],
  fields: PdfOverlayField[],
  dataMap: Record<string, unknown>
): Promise<{ blob: Blob; buffer: ArrayBuffer }> {
  const { Document, ImageRun, Packer, Paragraph } = await import('docx');
  const sections = [];

  for (const page of pages) {
    const canvas = document.createElement('canvas');
    canvas.width = page.widthPx;
    canvas.height = page.heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Không thể dựng trang xuất Word.');

    const bgImg = await loadImageElement(page.imageDataUrl);
    ctx.drawImage(bgImg, 0, 0, page.widthPx, page.heightPx);

    const scaleRatio = page.widthPx / Math.max(1, page.widthPt);
    const pageFields = fields.filter((f) => f.pageIndex === page.pageIndex);

    for (const f of pageFields) {
      const px = (f.xPct / 100) * page.widthPx;
      const py = (f.yPct / 100) * page.heightPx;
      const pw = (f.wPct / 100) * page.widthPx;
      const ph = (f.hPct / 100) * page.heightPx;

      if (f.maskBgColor !== 'transparent') {
        ctx.fillStyle = f.maskBgColor || '#ffffff';
        ctx.fillRect(px - 2, py - 2, pw + 4, ph + 4);
      }

      const value = resolvePdfOverlayFieldValue(f, dataMap);
      if (!value) continue;

      const fontPx = Math.max(10, (Number(f.fontSizePt) || 10.5) * scaleRatio);
      const cssFamily = isSerifFamily(f.fontFamily)
        ? '"Times New Roman", "Tinos", serif'
        : `"${f.fontFamily || 'Arial'}", "Arimo", sans-serif`;
      ctx.font = `${f.italic ? 'italic ' : ''}${f.bold ? 'bold ' : ''}${fontPx.toFixed(1)}px ${cssFamily}`;
      ctx.fillStyle = `#${String(f.colorHex || '0F172A').replace(/^#/, '')}`;
      ctx.textBaseline = 'middle';

      let drawX = px;
      if (f.align === 'center') {
        ctx.textAlign = 'center';
        drawX = px + pw / 2;
      } else if (f.align === 'right') {
        ctx.textAlign = 'right';
        drawX = px + pw;
      } else {
        ctx.textAlign = 'left';
      }

      ctx.fillText(value, drawX, py + ph / 2);
    }

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Lỗi đóng gói hình ảnh trang PDF.'))),
        'image/png'
      );
    });
    const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());

    // Exact page size in twips (1 pt = 20 dxa) and EMU/pixel for ImageRun (~96 DPI equivalent)
    const widthTwips = Math.round(page.widthPt * 20);
    const heightTwips = Math.round(page.heightPt * 20);
    const imgWidthPx = Math.round((page.widthPt * 96) / 72);
    const imgHeightPx = Math.round((page.heightPt * 96) / 72);

    sections.push({
      properties: {
        page: {
          size: { width: widthTwips, height: heightTwips },
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
        },
      },
      children: [
        new Paragraph({
          spacing: { before: 0, after: 0, line: 240 },
          children: [
            new ImageRun({
              type: 'png',
              data: pngBytes,
              transformation: {
                width: imgWidthPx,
                height: imgHeightPx,
              },
            }),
          ],
        }),
      ],
    });
  }

  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);
  const buffer = await blob.arrayBuffer();
  return { blob, buffer };
}
