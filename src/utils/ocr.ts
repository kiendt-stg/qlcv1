export type OcrDocumentKind = 'DKKD' | 'CCCD' | 'INVOICE' | 'UNC' | 'OTHER';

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
 * (max 1600px, JPEG 0.86) without affecting the compact Firestore attachment copy.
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

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể tải ảnh để nhận diện chữ.'));
      el.src = objectUrl;
    });

    const maxDim = 1600;
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    return canvas.toDataURL('image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractCustomerFromDataUrl(
  dataUrl: string,
  mimeType?: string
): Promise<ExtractedCustomerInfo> {
  let response: Response;
  try {
    response = await fetch('/api/ocr/customer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dataUrl, mimeType }),
    });
  } catch {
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

  return {
    docType,
    customerName: String(payload.customerName || '').trim(),
    taxId: String(payload.taxId || '').trim(),
    address: String(payload.address || '').trim() || undefined,
    representativeName: String(payload.representativeName || '').trim() || undefined,
    representativeTitle: String(payload.representativeTitle || '').trim() || undefined,
    representativeIdCard: String(payload.representativeIdCard || '').trim() || undefined,
    representativeIdDate: String(payload.representativeIdDate || '').trim() || undefined,
    representativeIdPlace: String(payload.representativeIdPlace || '').trim() || undefined,
    businessLicenseNo: String(payload.businessLicenseNo || '').trim() || undefined,
    customerBankAccount: String(payload.customerBankAccount || '').trim() || undefined,
    customerBankName: String(payload.customerBankName || '').trim() || undefined,
    phone: String(payload.phone || '').trim() || undefined,
    email: String(payload.email || '').trim() || undefined,
    invoiceNo: String(payload.invoiceNo || '').trim() || undefined,
    invoiceDate: String(payload.invoiceDate || '').trim() || undefined,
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
