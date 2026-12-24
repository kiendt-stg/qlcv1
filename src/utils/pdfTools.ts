import { PDFDocument } from 'pdf-lib';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { ContractRecord, UserProfile } from '../types';
import {
  computeRecordMetrics,
  computeRenewalInfo,
  formatDateVN,
  formatQtyVN,
  formatVND,
  normalizeUnitHeader,
  numberToVietnameseCurrencyWords,
  parseRecordServices,
} from './formatters';
import { buildVietQrPayload, SHB_BANK_QR_CONFIG } from './vietqr';

let pdfjsLibPromise: Promise<typeof import('pdfjs-dist')> | null = null;

async function getPdfJs() {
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

export function sanitizeFileSlug(raw: string, fallback = 'HoSo'): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || fallback;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Không đọc được ảnh để ghép PDF.'));
    img.src = src;
  });
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function normalizeImageToJpegBytes(
  src: string,
  maxEdge = 1650,
  quality = 0.84
): Promise<{ bytes: Uint8Array; width: number; height: number }> {
  const img = await loadImageElement(src);
  const naturalW = img.naturalWidth || img.width || 1200;
  const naturalH = img.naturalHeight || img.height || 900;
  const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ canvas để xử lý ảnh.');
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  const jpegDataUrl = canvas.toDataURL('image/jpeg', quality);
  return {
    bytes: dataUrlToUint8Array(jpegDataUrl),
    width: targetW,
    height: targetH,
  };
}

export interface MergeImagesToPdfResult {
  blob: Blob;
  fileName: string;
  pageCount: number;
  sizeBytes: number;
}

/**
 * #101 — Merge multiple document photos (CCCD, GPKD, UNC...) into a clean A4 PDF.
 * Supports:
 * - 'one_per_page': 1 image per A4 page (best for GPKD / contract pages)
 * - 'two_per_page': 2 images stacked neatly on 1 A4 page (best for CCCD front + back)
 */
export async function mergeImagesToA4Pdf(
  sources: Array<{ src: string; name?: string }>,
  options: {
    layout?: 'one_per_page' | 'two_per_page';
    fileName?: string;
    quality?: number;
    maxEdge?: number;
  } = {}
): Promise<MergeImagesToPdfResult> {
  if (!sources || sources.length === 0) {
    throw new Error('Vui lòng chọn ít nhất 1 ảnh để ghép thành file PDF A4.');
  }

  const layout = options.layout || 'one_per_page';
  const quality = options.quality ?? 0.82;
  const maxEdge = options.maxEdge ?? 1600;

  const pdfDoc = await PDFDocument.create();
  const A4_W = 595.28;
  const A4_H = 841.89;
  const margin = 28;
  const slotGap = 18;

  if (layout === 'two_per_page') {
    const slotW = A4_W - margin * 2;
    const slotH = (A4_H - margin * 2 - slotGap) / 2;

    for (let i = 0; i < sources.length; i += 2) {
      const page = pdfDoc.addPage([A4_W, A4_H]);
      const pair = sources.slice(i, i + 2);

      for (let j = 0; j < pair.length; j++) {
        const normalized = await normalizeImageToJpegBytes(pair[j].src, maxEdge, quality);
        const embedded = await pdfDoc.embedJpg(normalized.bytes);
        const fit = Math.min(slotW / normalized.width, slotH / normalized.height);
        const drawW = normalized.width * fit;
        const drawH = normalized.height * fit;
        const x = margin + (slotW - drawW) / 2;
        const slotTopY = j === 0 ? A4_H - margin : A4_H - margin - slotH - slotGap;
        const y = slotTopY - slotH + (slotH - drawH) / 2;
        page.drawImage(embedded, { x, y, width: drawW, height: drawH });
      }
    }
  } else {
    const boxW = A4_W - margin * 2;
    const boxH = A4_H - margin * 2;

    for (const item of sources) {
      const normalized = await normalizeImageToJpegBytes(item.src, maxEdge, quality);
      const embedded = await pdfDoc.embedJpg(normalized.bytes);
      const page = pdfDoc.addPage([A4_W, A4_H]);
      const fit = Math.min(boxW / normalized.width, boxH / normalized.height);
      const drawW = normalized.width * fit;
      const drawH = normalized.height * fit;
      const x = margin + (boxW - drawW) / 2;
      const y = margin + (boxH - drawH) / 2;
      page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    }
  }

  const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
  const blob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
  const finalName = options.fileName?.trim()
    ? options.fileName.trim().toLowerCase().endsWith('.pdf')
      ? options.fileName.trim()
      : `${options.fileName.trim()}.pdf`
    : `HoSo_A4_${new Date().toISOString().slice(0, 10)}.pdf`;

  return {
    blob,
    fileName: finalName,
    pageCount: pdfDoc.getPageCount(),
    sizeBytes: blob.size,
  };
}

export interface CompressPdfResult {
  blob: Blob;
  fileName: string;
  originalBytes: number;
  compressedBytes: number;
  pageCount: number;
  reachedTarget: boolean;
}

async function resolveInputPdfArrayBuffer(
  source: File | Blob | string
): Promise<{ buffer: ArrayBuffer; originalBytes: number; defaultName: string }> {
  if (typeof source === 'string') {
    if (source.startsWith('data:')) {
      const bytes = dataUrlToUint8Array(source);
      return {
        buffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer,
        originalBytes: bytes.byteLength,
        defaultName: 'HoSo_Nen.pdf',
      };
    }
    const resp = await fetch(source);
    const buf = await resp.arrayBuffer();
    return { buffer: buf, originalBytes: buf.byteLength, defaultName: 'HoSo_Nen.pdf' };
  }
  const buf = await source.arrayBuffer();
  const name = source instanceof File ? source.name : 'HoSo_Nen.pdf';
  return { buffer: buf, originalBytes: buf.byteLength, defaultName: name };
}

/**
 * #112 — Compress a PDF file directly in the browser to fit under a target byte limit
 * (e.g., 1 MB or 2 MB for OneBSS / VNPT-CA / Cổng Thuế upload limits).
 */
export async function compressPdfToTargetSize(
  source: File | Blob | string,
  options: {
    targetMaxBytes: number;
    fileName?: string;
    onProgress?: (msg: string) => void;
  }
): Promise<CompressPdfResult> {
  const { buffer, originalBytes, defaultName } = await resolveInputPdfArrayBuffer(source);
  const rawName = (options.fileName || defaultName || 'HoSo_Nen.pdf').replace(/\.pdf$/i, '');
  const outFileName = `${rawName}_nen.pdf`;

  // If already smaller than target, still try lightweight pdf-lib stream compaction and return smallest
  const pdfjsLib = await getPdfJs();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer.slice(0)) });
  const pdfProxy = await loadingTask.promise;
  const pageCount = pdfProxy.numPages;

  if (originalBytes <= options.targetMaxBytes) {
    try {
      const quickDoc = await PDFDocument.load(buffer.slice(0), { ignoreEncryption: true });
      const compacted = await quickDoc.save({ useObjectStreams: true });
      const bestBytes = compacted.byteLength < originalBytes ? compacted : new Uint8Array(buffer);
      const blob = new Blob([bestBytes as unknown as BlobPart], { type: 'application/pdf' });
      return {
        blob,
        fileName: outFileName,
        originalBytes,
        compressedBytes: blob.size,
        pageCount,
        reachedTarget: true,
      };
    } catch {
      const blob = new Blob([buffer], { type: 'application/pdf' });
      return {
        blob,
        fileName: outFileName,
        originalBytes,
        compressedBytes: blob.size,
        pageCount,
        reachedTarget: true,
      };
    }
  }

  // Adaptive scale & JPEG quality passes
  const passes: Array<{ scale: number; quality: number; label: string }> =
    options.targetMaxBytes <= 200 * 1024
      ? [
          { scale: 1.0, quality: 0.55, label: 'Mức chuẩn nhẹ' },
          { scale: 0.85, quality: 0.42, label: 'Mức siêu nhẹ' },
          { scale: 0.72, quality: 0.34, label: 'Mức tối đa' },
        ]
      : [
          { scale: 1.45, quality: 0.76, label: 'Mức sắc nét' },
          { scale: 1.25, quality: 0.65, label: 'Mức cân bằng' },
          { scale: 1.05, quality: 0.55, label: 'Mức nén gọn' },
          { scale: 0.88, quality: 0.45, label: 'Mức nén sâu' },
          { scale: 0.74, quality: 0.36, label: 'Mức nén tối đa' },
        ];

  let bestBlob: Blob | null = null;

  for (let pIdx = 0; pIdx < passes.length; pIdx++) {
    const pass = passes[pIdx];
    options.onProgress?.(`Đang nén (${pass.label} · ${pageCount} trang)...`);

    const outDoc = await PDFDocument.create();
    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfProxy.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const renderViewport = page.getViewport({ scale: pass.scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(renderViewport.width));
      canvas.height = Math.max(1, Math.round(renderViewport.height));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Không thể khởi tạo canvas nén PDF.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: ctx,
        viewport: renderViewport,
        canvas,
      } as unknown as Parameters<typeof page.render>[0]).promise;

      const jpegUrl = canvas.toDataURL('image/jpeg', pass.quality);
      const jpgImage = await outDoc.embedJpg(dataUrlToUint8Array(jpegUrl));
      const outPage = outDoc.addPage([baseViewport.width, baseViewport.height]);
      outPage.drawImage(jpgImage, {
        x: 0,
        y: 0,
        width: baseViewport.width,
        height: baseViewport.height,
      });
    }

    const bytes = await outDoc.save({ useObjectStreams: true });
    const candidateBlob = new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
    if (!bestBlob || candidateBlob.size < bestBlob.size) {
      bestBlob = candidateBlob;
    }
    if (candidateBlob.size <= options.targetMaxBytes) {
      return {
        blob: candidateBlob,
        fileName: outFileName,
        originalBytes,
        compressedBytes: candidateBlob.size,
        pageCount,
        reachedTarget: true,
      };
    }
  }

  const finalBlob = bestBlob || new Blob([buffer], { type: 'application/pdf' });
  return {
    blob: finalBlob,
    fileName: outFileName,
    originalBytes,
    compressedBytes: finalBlob.size,
    pageCount,
    reachedTarget: finalBlob.size <= options.targetMaxBytes,
  };
}

export function blobToFile(blob: Blob, fileName: string): File {
  return new File([blob], fileName, { type: blob.type || 'application/pdf' });
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generates a crisp standalone A4 PDF for Giấy báo phí / Đề nghị thanh toán
 * (rendered via high-DPI canvas with Vietnamese system fonts + embedded VietQR)
 * so #86 1-click full ZIP bundle always includes a clean Payment Notice PDF!
 */
export async function buildPaymentNoticePdfBlob(
  record: ContractRecord,
  profile: UserProfile
): Promise<{ blob: Blob; fileName: string }> {
  const m = computeRecordMetrics(record, 'ALL');
  const rInfo = computeRenewalInfo(record);
  const services = parseRecordServices(record);
  const unitHeader = normalizeUnitHeader(profile.unitHeader);
  const todayVN = formatDateVN(new Date().toISOString().slice(0, 10));

  const transferDesc = `${record.paymentCode || record.taxId || ''} ${record.invoiceNo || ''}`.trim();
  let qrDataUrl = '';
  if (m.feeAfterTax > 0 && (record.paymentCode?.trim() || transferDesc)) {
    try {
      const payload = buildVietQrPayload({
        amount: m.feeAfterTax,
        addInfo: transferDesc || record.customerName || 'VNPT',
      });
      if (payload) {
        qrDataUrl = await QRCode.toDataURL(payload, {
          width: 260,
          margin: 1,
          errorCorrectionLevel: 'M',
        });
      }
    } catch {
      qrDataUrl = '';
    }
  }

  // Render crisp A4 sheet at 1240 x 1754 px (~150 DPI) with native Vietnamese font rendering
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Không thể tạo PDF Giấy báo phí.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const fontSerif = '"Times New Roman", "Liberation Serif", Georgia, serif';
  const fontSans = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

  // Top VNPT Blue Accent Bar
  ctx.fillStyle = '#005aab';
  ctx.fillRect(0, 0, W, 16);

  const padX = 86;
  let y = 78;

  // Header
  ctx.fillStyle = '#005aab';
  ctx.font = `700 26px ${fontSans}`;
  ctx.fillText('VNPT', padX, y);
  ctx.fillStyle = '#0f172a';
  ctx.font = `700 22px ${fontSerif}`;
  ctx.fillText(unitHeader.toUpperCase(), padX + 90, y - 2);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#475569';
  ctx.font = `italic 20px ${fontSerif}`;
  ctx.fillText(`Ngày lập: ${todayVN}`, W - padX, y);
  ctx.textAlign = 'left';

  y += 22;
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(W - padX, y);
  ctx.stroke();

  // Title
  y += 66;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#005aab';
  ctx.font = `700 36px ${fontSerif}`;
  ctx.fillText('GIẤY BÁO PHÍ / ĐỀ NGHỊ THANH TOÁN', W / 2, y);
  y += 34;
  ctx.fillStyle = '#475569';
  ctx.font = `italic 21px ${fontSerif}`;
  ctx.fillText(
    record.contractNumber
      ? `Hợp đồng số: ${record.contractNumber}`
      : `Mã thanh toán: ${record.paymentCode || '—'} · Mã thuê bao: ${record.subscriberCode || '—'}`,
    W / 2,
    y
  );
  ctx.textAlign = 'left';

  // Customer info box
  y += 44;
  const drawWrappedLine = (label: string, value: string, startY: number, maxWidth = W - padX * 2) => {
    ctx.fillStyle = '#334155';
    ctx.font = `700 22px ${fontSerif}`;
    const labelW = ctx.measureText(label).width;
    ctx.fillText(label, padX, startY);
    ctx.fillStyle = '#0f172a';
    ctx.font = `400 22px ${fontSerif}`;

    const words = String(value || '—').split(/\s+/);
    let line = '';
    let curY = startY;
    let first = true;
    for (const word of words) {
      const test = line ? `${line} ${word}` : word;
      const limit = first ? maxWidth - labelW : maxWidth;
      if (ctx.measureText(test).width > limit && line) {
        ctx.fillText(line, first ? padX + labelW : padX, curY);
        line = word;
        curY += 32;
        first = false;
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, first ? padX + labelW : padX, curY);
    }
    return curY + 38;
  };

  y = drawWrappedLine('Kính gửi Quý khách hàng: ', (record.customerName || 'Khách hàng').toUpperCase(), y);
  if (record.taxId) y = drawWrappedLine('Mã số thuế / CCCD: ', record.taxId, y);
  if (record.customerAddress) y = drawWrappedLine('Địa chỉ: ', record.customerAddress, y);
  y = drawWrappedLine(
    'Dịch vụ đăng ký: ',
    `${services.join(', ') || 'Dịch vụ VNPT'}${record.packageName ? ` — Gói: ${record.packageName}` : ''}`,
    y
  );
  if (rInfo.hasCycle) {
    y = drawWrappedLine('Chu kỳ sử dụng: ', `${record.cycleMonths} tháng (Hiệu lực đến ${rInfo.expiryVN})`, y);
  }
  if (record.invoiceNo) {
    y = drawWrappedLine(
      'Thông tin hóa đơn: ',
      `Số HĐ ${record.invoiceNo}${record.invoiceDate ? ` · Ngày xuất: ${formatDateVN(record.invoiceDate)}` : ''}`,
      y
    );
  }

  // Fee Summary Table
  y += 18;
  const tableX = padX;
  const tableW = W - padX * 2;
  const rowH = 54;

  ctx.fillStyle = '#eff6ff';
  ctx.fillRect(tableX, y, tableW, rowH);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(tableX, y, tableW, rowH);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 21px ${fontSerif}`;
  ctx.fillText('Nội dung khoản thu', tableX + 18, y + 34);
  ctx.textAlign = 'right';
  ctx.fillText('Thành tiền (VNĐ)', tableX + tableW - 18, y + 34);
  ctx.textAlign = 'left';
  y += rowH;

  const tableRows: Array<{ label: string; amount: string; bold?: boolean; accent?: boolean }> = [
    {
      label: `Phí dịch vụ trước thuế (SL: ${formatQtyVN(m.serviceQty)} × ${formatVND(m.unitFeePreTax)})`,
      amount: formatVND(m.feePreTax),
    },
    {
      label: `Thuế GTGT (${m.taxRatePct}%)`,
      amount: formatVND(m.serviceTaxAmount),
    },
  ];
  if (m.equipFeePreTax > 0) {
    tableRows.push({
      label: `Thiết bị kèm theo (${m.equipQty} TB, gồm VAT)`,
      amount: formatVND(m.equipAfterTax),
    });
  }
  tableRows.push({
    label: 'TỔNG CỘNG TIỀN THANH TOÁN (ĐÃ GỒM VAT)',
    amount: formatVND(m.feeAfterTax),
    bold: true,
    accent: true,
  });

  for (const tr of tableRows) {
    if (tr.accent) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(tableX, y, tableW, rowH + 6);
    }
    ctx.strokeStyle = '#cbd5e1';
    ctx.strokeRect(tableX, y, tableW, tr.accent ? rowH + 6 : rowH);
    ctx.fillStyle = tr.accent ? '#005aab' : '#0f172a';
    ctx.font = `${tr.bold ? '700' : '400'} ${tr.accent ? 23 : 21}px ${fontSerif}`;
    ctx.fillText(tr.label, tableX + 18, y + 35);
    ctx.textAlign = 'right';
    ctx.fillText(tr.amount, tableX + tableW - 18, y + 35);
    ctx.textAlign = 'left';
    y += tr.accent ? rowH + 6 : rowH;
  }

  y += 38;
  y = drawWrappedLine('Số tiền bằng chữ: ', numberToVietnameseCurrencyWords(m.feeAfterTax), y);

  // Payment & VietQR Card
  y += 22;
  const qrBoxH = 290;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(padX, y, tableW, qrBoxH);
  ctx.strokeStyle = '#93c5fd';
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, y, tableW, qrBoxH);

  let qy = y + 42;
  ctx.fillStyle = '#005aab';
  ctx.font = `700 23px ${fontSerif}`;
  ctx.fillText('THÔNG TIN CHUYỂN KHOẢN THANH TOÁN', padX + 24, qy);
  qy += 38;
  ctx.fillStyle = '#0f172a';
  ctx.font = `400 21px ${fontSerif}`;
  ctx.fillText(`• Đơn vị thụ hưởng: ${SHB_BANK_QR_CONFIG.accountName}`, padX + 24, qy);
  qy += 34;
  ctx.fillText(`• Ngân hàng: ${SHB_BANK_QR_CONFIG.bankName}`, padX + 24, qy);
  qy += 34;
  ctx.font = `700 22px ${fontSerif}`;
  ctx.fillText(`• Số tài khoản: ${SHB_BANK_QR_CONFIG.accountNo}`, padX + 24, qy);
  qy += 34;
  ctx.font = `400 21px ${fontSerif}`;
  ctx.fillText(`• Nội dung CK: ${transferDesc || record.customerName || 'Thanh toan dich vu VNPT'}`, padX + 24, qy);
  qy += 34;
  ctx.fillStyle = '#047857';
  ctx.font = `700 22px ${fontSerif}`;
  ctx.fillText(`• Số tiền: ${formatVND(m.feeAfterTax)}`, padX + 24, qy);

  if (qrDataUrl) {
    try {
      const qrImg = await loadImageElement(qrDataUrl);
      const qrSize = 230;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(W - padX - qrSize - 24, y + 20, qrSize, qrSize);
      ctx.drawImage(qrImg, W - padX - qrSize - 24, y + 20, qrSize, qrSize);
      ctx.fillStyle = '#475569';
      ctx.font = `700 16px ${fontSans}`;
      ctx.textAlign = 'center';
      ctx.fillText('Quét mã VietQR thanh toán', W - padX - qrSize / 2 - 24, y + qrSize + 44);
      ctx.textAlign = 'left';
    } catch {
      // ignore QR draw error
    }
  }

  // Contact Footer
  y += qrBoxH + 54;
  ctx.fillStyle = '#334155';
  ctx.font = `400 20px ${fontSerif}`;
  ctx.fillText(
    `Nhân viên phụ trách: ${profile.displayName || 'Nhân viên Kinh doanh VNPT'}${
      profile.phoneNumber ? ` · ĐT/Zalo: ${profile.phoneNumber}` : ''
    }`,
    padX,
    y
  );
  y += 32;
  ctx.fillStyle = '#64748b';
  ctx.font = `italic 19px ${fontSerif}`;
  ctx.fillText('Trân trọng cảm ơn Quý khách đã tin tưởng và sử dụng dịch vụ của VNPT!', padX, y);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const imgData = canvas.toDataURL('image/jpeg', 0.88);
  pdf.addImage(imgData, 'JPEG', 0, 0, 210, 297);
  const blob = pdf.output('blob');
  const slug = sanitizeFileSlug(record.customerName || record.taxId || 'KhachHang');
  const fileName = `GiayBaoPhi_${record.taxId ? `${sanitizeFileSlug(record.taxId)}_` : ''}${slug}.pdf`;
  return { blob, fileName };
}
