export type OcrDocumentKind = 'DKKD' | 'CCCD' | 'INVOICE' | 'UNC' | 'OTHER';
export type OcrSideHint = 'CCCD_FRONT' | 'CCCD_BACK' | 'GPKD_PAGE1' | 'GPKD_PAGE2' | 'AUTO';

export interface CustomerOcrCandidate {
  label: string;
  customerName: string;
  taxId: string;
  address?: string;
  representativeName?: string;
  representativeTitle?: string;
  phone?: string;
}

export interface ExtractedCustomerInfo {
  docType?: OcrDocumentKind;
  customerName: string;
  taxId: string;
  address?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  businessLicenseNo?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  phone?: string;
  email?: string;
  invoiceNo?: string;
  invoiceDate?: string;
  feePreTax?: number;
  serviceDescription?: string;
  customerCode?: string;
  candidates?: CustomerOcrCandidate[];
}

export const OCR_DOC_TYPE_LABELS: Record<OcrDocumentKind, string> = {
  DKKD: 'Giấy ĐKKD / Hộ KD',
  CCCD: 'CCCD / CMND',
  INVOICE: 'Hóa đơn giấy / GTGT',
  UNC: 'Ủy nhiệm chi / CK',
  OTHER: 'Chứng từ khác',
};

/**
 * Generates a sharper, OCR-friendly data URL from a freshly selected image File
 * (max 1800px, EXIF orientation preserved, JPEG 0.88) without affecting the compact Firestore attachment copy.
 */
export async function prepareFileForOcr(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Không thể đọc tệp để quét thông tin.'));
      reader.readAsDataURL(file);
    });
  }

  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  let cleanup = () => {};

  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      cleanup = () => bitmap.close();
    } catch {
      source = null;
    }
  }

  if (!source) {
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Không thể tải ảnh để nhận diện chữ.'));
        el.src = objectUrl;
      });
      source = img;
      width = img.width;
      height = img.height;
      cleanup = () => URL.revokeObjectURL(objectUrl);
    } catch (err) {
      URL.revokeObjectURL(objectUrl);
      throw err;
    }
  }

  try {
    const maxDim = 1800;
    const scale = Math.min(1, maxDim / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    try {
      ctx.filter = 'contrast(1.08) brightness(1.02)';
    } catch {
      // Ignore if canvas filter unsupported
    }
    ctx.drawImage(source, 0, 0, targetW, targetH);

    return canvas.toDataURL('image/jpeg', 0.88);
  } finally {
    cleanup();
  }
}

function normalizeOcrIdPlace(raw: string): string | undefined {
  const clean = String(raw || '').trim();
  if (!clean) return undefined;
  const lower = clean.toLowerCase();
  if (lower.includes('csqlhc') || lower.includes('quản lý hành chính về trật tự xã hội')) {
    return 'Cục CSQLHC về TTXH';
  }
  if (lower === 'bộ công an' || lower === 'bo cong an') {
    return 'Bộ Công an';
  }
  if (lower.includes('đkql cư trú') || lower.includes('dlqg về dân cư')) {
    return 'Cục Cảnh sát ĐKQL cư trú và DLQG về dân cư';
  }
  return clean;
}

function normalizeOcrDateISO(raw: string): string | undefined {
  const clean = String(raw || '').trim();
  if (!clean) return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) return clean;
  const vnMatch = /^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4})$/.exec(clean);
  if (vnMatch) {
    return `${vnMatch[3]}-${vnMatch[2].padStart(2, '0')}-${vnMatch[1].padStart(2, '0')}`;
  }
  return clean;
}

export async function extractCustomerFromDataUrl(
  dataUrl: string,
  mimeType?: string,
  sideHint?: OcrSideHint
): Promise<ExtractedCustomerInfo> {
  let response: Response | null = null;
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await fetch('/api/ocr/customer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl,
          mimeType,
          ...(sideHint && sideHint !== 'AUTO' ? { sideHint } : {}),
        }),
      });
      if (
        (response.status === 502 || response.status === 503 || response.status === 504) &&
        attempt < maxAttempts - 1
      ) {
        await new Promise((r) => setTimeout(r, 1000));
        continue;
      }
      break;
    } catch {
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => setTimeout(r, 900));
        continue;
      }
      throw new Error('Không thể kết nối máy chủ nhận diện ảnh.');
    }
  }
  if (!response) {
    throw new Error('Không thể kết nối máy chủ nhận diện ảnh.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Tính năng tự động đọc ảnh cần chạy qua máy chủ ứng dụng (không khả dụng ở bản tĩnh ngoại tuyến).'
    );
  }

  const payload = (await response.json()) as Partial<ExtractedCustomerInfo> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(payload.error || 'Không thể đọc thông tin từ ảnh / giấy tờ.');
  }

  const validKinds = new Set<OcrDocumentKind>(['DKKD', 'CCCD', 'INVOICE', 'UNC', 'OTHER']);
  const docType = validKinds.has(payload.docType as OcrDocumentKind)
    ? (payload.docType as OcrDocumentKind)
    : 'OTHER';

  const normalizeDigitsId = (raw: unknown) => {
    const text = String(raw || '').trim();
    if (!text) return '';
    const compact = text.replace(/\s+/g, '');
    return /^[0-9-]+$/.test(compact) ? compact : text;
  };

  return {
    docType,
    customerName: String(payload.customerName || '').trim(),
    taxId: normalizeDigitsId(payload.taxId),
    address: String(payload.address || '').trim() || undefined,
    representativeName: String(payload.representativeName || '').trim() || undefined,
    representativeTitle: String(payload.representativeTitle || '').trim() || undefined,
    representativeIdCard: normalizeDigitsId(payload.representativeIdCard) || undefined,
    representativeIdDate: normalizeOcrDateISO(String(payload.representativeIdDate || '')),
    representativeIdPlace: normalizeOcrIdPlace(String(payload.representativeIdPlace || '')),
    businessLicenseNo: String(payload.businessLicenseNo || '').trim() || undefined,
    customerBankAccount: String(payload.customerBankAccount || '').trim() || undefined,
    customerBankName: String(payload.customerBankName || '').trim() || undefined,
    phone: String(payload.phone || '').trim() || undefined,
    email: String(payload.email || '').trim() || undefined,
    invoiceNo: String(payload.invoiceNo || '').trim() || undefined,
    invoiceDate: normalizeOcrDateISO(String(payload.invoiceDate || '')),
    feePreTax: Number(payload.feePreTax) > 0 ? Math.round(Number(payload.feePreTax)) : undefined,
    serviceDescription: String(payload.serviceDescription || '').trim() || undefined,
    customerCode: String(payload.customerCode || '').trim() || undefined,
    candidates: Array.isArray(payload.candidates)
      ? payload.candidates
          .map((c) => ({
            label: String(c?.label || 'Khách hàng').trim(),
            customerName: String(c?.customerName || '').trim(),
            taxId: String(c?.taxId || '').trim(),
            address: String(c?.address || '').trim() || undefined,
            representativeName: String(c?.representativeName || '').trim() || undefined,
            representativeTitle: String(c?.representativeTitle || '').trim() || undefined,
            phone: String(c?.phone || '').trim() || undefined,
          }))
          .filter((c) => c.customerName || c.taxId)
      : [],
  };
}

export async function copyTextValue(text: string): Promise<boolean> {
  const clean = text.trim();
  if (!clean) return false;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(clean);
      return true;
    }
  } catch {
    // Fallback below
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = clean;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
