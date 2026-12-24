import jsQR from 'jsqr';

export type ParsedQrKind = 'CCCD' | 'EINVOICE' | 'GPKD_MST' | 'SERIAL_OR_TEXT';

export interface ParsedQrResult {
  kind: ParsedQrKind;
  kindLabel: string;
  raw: string;
  format?: string;
  // CCCD fields
  idCard?: string;
  oldIdCard?: string;
  fullName?: string;
  dobISO?: string;
  gender?: string;
  address?: string;
  issueDateISO?: string;
  issuePlace?: string;
  // GPKD / E-Invoice shared fields
  taxId?: string;
  customerName?: string;
  // E-Invoice fields
  invoiceNo?: string;
  invoiceSeries?: string;
  invoiceDateISO?: string;
  totalAmount?: number;
  // Serial / fallback
  serialCandidate?: string;
  summaryLines: string[];
}

function parseCompactVnDateToISO(raw: string): string {
  const clean = String(raw || '').trim();
  if (!clean) return '';

  // DDMMYYYY (standard CCCD QR format)
  const ddmmyyyy = clean.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    const d = Number(dd);
    const m = Number(mm);
    const y = Number(yyyy);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  // YYYYMMDD
  const yyyymmdd = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (yyyymmdd) {
    const [, yyyy, mm, dd] = yyyymmdd;
    const d = Number(dd);
    const m = Number(mm);
    const y = Number(yyyy);
    if (y >= 1900 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${yyyy}-${mm}-${dd}`;
    }
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const vnSlash = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (vnSlash) {
    const dd = vnSlash[1].padStart(2, '0');
    const mm = vnSlash[2].padStart(2, '0');
    const yyyy = vnSlash[3];
    return `${yyyy}-${mm}-${dd}`;
  }

  // YYYY-MM-DD
  const iso = clean.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    return `${iso[1]}-${iso[2]}-${iso[3]}`;
  }

  return '';
}

function parsePositiveAmount(raw: string): number | undefined {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^\d.,]/g, '');
  if (!cleaned) return undefined;
  // Remove thousand separators if present
  const digits = cleaned.replace(/[.,](?=\d{3}(?:\D|$))/g, '').replace(',', '.');
  const num = Number(digits);
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.round(num);
}

/**
 * Parse Vietnamese QR payloads without calling any AI API:
 * 1. CCCD gắn chip: soCCCD|soCMND|hoTen|ddMMyyyy|gioiTinh|diaChiThuongTru|ngayCapDDMMYYYY
 * 2. Hóa đơn điện tử (VNPT / MISA / Viettel / TT78): pipe-delimited, JSON, or URL query params
 * 3. Giấy phép kinh doanh / Mã số thuế (10 or 13 digits)
 * 4. Serial / Barcode / Text fallback
 */
export function parseVnQrPayload(rawInput: string, format?: string): ParsedQrResult {
  const raw = String(rawInput || '').trim();
  const parts = raw.split('|').map((p) => p.trim());

  // 1. Vietnam Chip-Based CCCD QR Code (always 6-7 pipe fields, field 0 = 12 digits)
  if (parts.length >= 6 && /^\d{12}$/.test(parts[0])) {
    const idCard = parts[0];
    const oldIdCard = parts[1] || undefined;
    const fullName = parts[2] || undefined;
    const dobISO = parseCompactVnDateToISO(parts[3] || '');
    const gender = parts[4] || undefined;
    const address = parts[5] || undefined;
    const issueDateISO = parseCompactVnDateToISO(parts[6] || '');
    const issuePlace = 'Cục Cảnh sát QLHC về TTXH';

    const summaryLines: string[] = [];
    if (fullName) summaryLines.push(`Họ tên: ${fullName}`);
    summaryLines.push(`Số CCCD: ${idCard}`);
    if (dobISO) summaryLines.push(`Ngày sinh: ${dobISO.split('-').reverse().join('/')}`);
    if (issueDateISO) summaryLines.push(`Ngày cấp: ${issueDateISO.split('-').reverse().join('/')}`);
    if (address) summaryLines.push(`Địa chỉ: ${address}`);

    return {
      kind: 'CCCD',
      kindLabel: 'CCCD gắn chip Việt Nam',
      raw,
      format,
      idCard,
      oldIdCard,
      fullName,
      dobISO: dobISO || undefined,
      gender,
      address,
      issueDateISO: issueDateISO || undefined,
      issuePlace,
      summaryLines,
    };
  }

  // 2A. E-Invoice JSON payload
  if (raw.startsWith('{') && raw.endsWith('}')) {
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      const str = (keys: string[]) => {
        for (const k of keys) {
          const foundKey = Object.keys(obj).find((ok) => ok.toLowerCase() === k.toLowerCase());
          if (foundKey && obj[foundKey] !== undefined && obj[foundKey] !== null) {
            const v = String(obj[foundKey]).trim();
            if (v) return v;
          }
        }
        return '';
      };

      const invoiceNo = str(['sohd', 'shdon', 'invoiceno', 'invno', 'sohoadon', 'number']);
      const invoiceSeries = str(['kyhieu', 'khhdon', 'serial', 'pattern', 'series']);
      const invoiceDateISO = parseCompactVnDateToISO(
        str(['ngaylap', 'tdlap', 'invoicedate', 'date', 'issuedate'])
      );
      const taxId = str(['mstmua', 'buyertaxcode', 'mst', 'taxcode', 'taxid']);
      const customerName = str(['tennguoimua', 'buyername', 'customername', 'tenkh']);
      const totalAmount = parsePositiveAmount(
        str(['tongtien', 'tgtttbso', 'totalamount', 'amount', 'total'])
      );

      if (invoiceNo || invoiceDateISO || totalAmount) {
        const summaryLines: string[] = [];
        if (invoiceNo) summaryLines.push(`Số hóa đơn: ${invoiceNo}`);
        if (invoiceDateISO) {
          summaryLines.push(`Ngày lập: ${invoiceDateISO.split('-').reverse().join('/')}`);
        }
        if (taxId) summaryLines.push(`MST: ${taxId}`);
        if (totalAmount) summaryLines.push(`Tổng tiền: ${totalAmount.toLocaleString('vi-VN')} đ`);
        if (customerName) summaryLines.push(`Khách hàng: ${customerName}`);

        return {
          kind: 'EINVOICE',
          kindLabel: 'Hóa đơn điện tử (QR)',
          raw,
          format,
          invoiceNo: invoiceNo || undefined,
          invoiceSeries: invoiceSeries || undefined,
          invoiceDateISO: invoiceDateISO || undefined,
          taxId: taxId || undefined,
          customerName: customerName || undefined,
          totalAmount,
          summaryLines,
        };
      }
    } catch {
      // ignore invalid JSON
    }
  }

  // 2B. E-Invoice URL with query params (VNPT Invoice / MISA / Viettel / Tax Portal)
  if (/^https?:\/\//i.test(raw)) {
    try {
      const u = new URL(raw);
      const getParam = (keys: string[]) => {
        for (const k of keys) {
          for (const [pk, pv] of u.searchParams.entries()) {
            if (pk.toLowerCase() === k.toLowerCase() && pv.trim()) return pv.trim();
          }
        }
        return '';
      };

      const invoiceNo = getParam([
        'sohd',
        'shdon',
        'invno',
        'invoiceno',
        'so_hd',
        'no',
        'number',
      ]);
      const invoiceDateISO = parseCompactVnDateToISO(
        getParam(['ngay', 'ngayhd', 'tdlap', 'date', 'invoicedate'])
      );
      const taxIdParam = getParam([
        'mstmua',
        'buyertaxcode',
        'mst',
        'taxcode',
        'taxid',
        'tin',
        'nbmst',
      ]);
      const totalAmount = parsePositiveAmount(
        getParam(['tongtien', 'amount', 'total', 'tgtttbso'])
      );

      if (invoiceNo || (invoiceDateISO && totalAmount)) {
        const summaryLines: string[] = [];
        if (invoiceNo) summaryLines.push(`Số hóa đơn: ${invoiceNo}`);
        if (invoiceDateISO) {
          summaryLines.push(`Ngày lập: ${invoiceDateISO.split('-').reverse().join('/')}`);
        }
        if (taxIdParam) summaryLines.push(`MST: ${taxIdParam}`);
        if (totalAmount) summaryLines.push(`Tổng tiền: ${totalAmount.toLocaleString('vi-VN')} đ`);

        return {
          kind: 'EINVOICE',
          kindLabel: 'Hóa đơn điện tử (QR)',
          raw,
          format,
          invoiceNo: invoiceNo || undefined,
          invoiceDateISO: invoiceDateISO || undefined,
          taxId: taxIdParam || undefined,
          totalAmount,
          summaryLines,
        };
      }

      // Check if URL is a GPKD / business registration link containing an MST
      const urlTaxMatch =
        taxIdParam.match(/^\d{10}(?:-\d{3})?$/)?.[0] ||
        raw.match(/(?:mst|taxcode|tin|enterprise|dn|id)[=/:_-](\d{10}(?:-\d{3})?)/i)?.[1] ||
        raw.match(/\b(\d{10}(?:-\d{3})?)\b/)?.[1];

      if (urlTaxMatch) {
        return {
          kind: 'GPKD_MST',
          kindLabel: 'Giấy phép kinh doanh / MST',
          raw,
          format,
          taxId: urlTaxMatch,
          summaryLines: [
            `Mã số thuế: ${urlTaxMatch}`,
            'Sẽ tự động tra cứu tên công ty, địa chỉ & người đại diện.',
          ],
        };
      }
    } catch {
      // ignore invalid URL
    }
  }

  // 2C. Pipe-delimited E-Invoice QR (e.g. VNPT / TT78 pipe formats)
  if (parts.length >= 4) {
    let foundDateISO = '';
    let foundInvoiceNo = '';
    let foundAmount: number | undefined;
    const taxCandidates: string[] = [];

    for (const p of parts) {
      if (/^\d{10}(?:-\d{3})?$/.test(p)) {
        taxCandidates.push(p);
        continue;
      }
      const maybeDate = parseCompactVnDateToISO(p);
      if (maybeDate && !foundDateISO) {
        foundDateISO = maybeDate;
        continue;
      }
      if (/^\d{5,8}$/.test(p) && !foundInvoiceNo) {
        foundInvoiceNo = p;
        continue;
      }
      if (/^\d{4,12}(?:[.,]\d{1,2})?$/.test(p) && Number(p.replace(',', '.')) >= 10000) {
        const amt = parsePositiveAmount(p);
        if (amt && (!foundAmount || amt > foundAmount)) foundAmount = amt;
      }
    }

    if (foundInvoiceNo || (foundDateISO && (taxCandidates.length > 0 || foundAmount))) {
      // If 2 MSTs exist in pipe QR, first is usually seller (VNPT), second is buyer
      const buyerTax = taxCandidates.length >= 2 ? taxCandidates[1] : taxCandidates[0];
      const summaryLines: string[] = [];
      if (foundInvoiceNo) summaryLines.push(`Số hóa đơn: ${foundInvoiceNo}`);
      if (foundDateISO) {
        summaryLines.push(`Ngày lập: ${foundDateISO.split('-').reverse().join('/')}`);
      }
      if (buyerTax) summaryLines.push(`MST: ${buyerTax}`);
      if (foundAmount) summaryLines.push(`Tổng tiền: ${foundAmount.toLocaleString('vi-VN')} đ`);

      return {
        kind: 'EINVOICE',
        kindLabel: 'Hóa đơn điện tử (QR)',
        raw,
        format,
        invoiceNo: foundInvoiceNo || undefined,
        invoiceDateISO: foundDateISO || undefined,
        taxId: buyerTax || undefined,
        totalAmount: foundAmount,
        summaryLines,
      };
    }
  }

  // 3. Plain GPKD / MST text (10 or 13 digits, optionally prefixed by MST / Mã số thuế / ĐKKD)
  const explicitMst = raw.match(
    /(?:m[aã]\s*s[oố]\s*thu[eế]|mst|đkkd|m[aã]\s*s[oố]\s*dn)\s*[:#-]?\s*(\d{10}(?:-\d{3})?)/i
  );
  const standaloneMst =
    explicitMst?.[1] ||
    (/^\d{10}(?:-\d{3})?$/.test(raw) ? raw : undefined) ||
    raw.match(/\b(\d{10}(?:-\d{3})?)\b/)?.[1];

  if (standaloneMst && !/^\d{12}$/.test(raw)) {
    return {
      kind: 'GPKD_MST',
      kindLabel: 'Giấy phép kinh doanh / MST',
      raw,
      format,
      taxId: standaloneMst,
      summaryLines: [
        `Mã số thuế: ${standaloneMst}`,
        'Sẽ tự động tra cứu thông tin doanh nghiệp.',
      ],
    };
  }

  // 4. Fallback: USB Token Serial / Barcode / Generic QR Text
  return {
    kind: 'SERIAL_OR_TEXT',
    kindLabel: format && format !== 'qr_code' ? `Mã vạch (${format})` : 'Mã QR / Serial thiết bị',
    raw,
    format,
    serialCandidate: raw.length <= 80 ? raw : raw.slice(0, 80),
    summaryLines: [`Nội dung đọc được: ${raw.slice(0, 120)}`],
  };
}

interface BarcodeDetectorLike {
  detect: (
    source: HTMLCanvasElement | HTMLVideoElement | ImageBitmap
  ) => Promise<Array<{ rawValue?: string; format?: string }>>;
}

let cachedDetector: BarcodeDetectorLike | null | undefined;

function getNativeBarcodeDetector(): BarcodeDetectorLike | null {
  if (cachedDetector !== undefined) return cachedDetector;
  try {
    const win = window as unknown as {
      BarcodeDetector?: new (opts?: { formats?: string[] }) => BarcodeDetectorLike;
    };
    if (typeof win.BarcodeDetector === 'function') {
      cachedDetector = new win.BarcodeDetector({
        formats: [
          'qr_code',
          'code_128',
          'code_39',
          'ean_13',
          'ean_8',
          'data_matrix',
        ],
      });
      return cachedDetector;
    }
  } catch {
    // Fallback to jsQR
  }
  cachedDetector = null;
  return null;
}

export async function decodeQrFromCanvas(
  canvas: HTMLCanvasElement
): Promise<{ raw: string; format: string } | null> {
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return null;

  // 1. Try native BarcodeDetector first (hardware-accelerated + supports 1D barcodes too)
  const detector = getNativeBarcodeDetector();
  if (detector) {
    try {
      const results = await detector.detect(canvas);
      const first = results.find((r) => r.rawValue && r.rawValue.trim().length > 0);
      if (first?.rawValue) {
        return { raw: first.rawValue.trim(), format: first.format || 'qr_code' };
      }
    } catch {
      // Fall through to jsQR
    }
  }

  // 2. Pure-JS jsQR fallback (works reliably on iOS Safari, Firefox, Chrome, etc.)
  try {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
      inversionAttempts: 'attemptBoth',
    });
    if (decoded?.data && decoded.data.trim()) {
      return { raw: decoded.data.trim(), format: 'qr_code' };
    }
  } catch {
    // ignore
  }

  return null;
}

/**
 * Decode QR from a photo file (e.g., photo of CCCD, e-Invoice, or GPKD received via Zalo).
 * Tries full image + downscaled image + upper-right quadrant crop (where CCCD QR code sits).
 */
export async function decodeQrFromImageFile(
  file: File
): Promise<{ raw: string; format: string } | null> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc file ảnh.'));
      el.src = url;
    });

    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    if (!w || !h) return null;

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    // Attempt 1: Downscaled full image (fast, ideal for normal photos)
    const maxDim = 1400;
    const scale = Math.min(1, maxDim / Math.max(w, h));
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const res1 = await decodeQrFromCanvas(canvas);
    if (res1) return res1;

    // Attempt 2: Upper-right crop (Vietnamese CCCD QR sits in top-right corner)
    const cropW = Math.round(w * 0.55);
    const cropH = Math.round(h * 0.55);
    canvas.width = Math.min(1000, cropW);
    canvas.height = Math.min(1000, cropH);
    ctx.drawImage(img, w - cropW, 0, cropW, cropH, 0, 0, canvas.width, canvas.height);
    const res2 = await decodeQrFromCanvas(canvas);
    if (res2) return res2;

    // Attempt 3: Upper-left crop (some e-invoices place QR in top-left)
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, cropW, cropH, 0, 0, canvas.width, canvas.height);
    const res3 = await decodeQrFromCanvas(canvas);
    if (res3) return res3;

    // Attempt 4: Native full resolution if originally larger than 1400px
    if (scale < 1) {
      const fullScale = Math.min(1, 2400 / Math.max(w, h));
      canvas.width = Math.round(w * fullScale);
      canvas.height = Math.round(h * fullScale);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const res4 = await decodeQrFromCanvas(canvas);
      if (res4) return res4;
    }

    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}
