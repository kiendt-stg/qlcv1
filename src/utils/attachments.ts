import { ContractAttachment, ContractRecord } from '../types';

export const MAX_ATTACHMENTS_PER_RECORD = 4;
export const TARGET_IMAGE_MAX_BYTES = 58 * 1024; // ~58 KB per compressed image to keep Firestore doc well below 1 MiB
export const ACCOUNT_SYNC_SOFT_LIMIT_BYTES = 720 * 1024;

export function sanitizeExternalUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function formatBytesCompact(bytes?: number): string {
  const val = Number(bytes) || 0;
  if (val <= 0) return 'Link';
  if (val < 1024) return `${val} B`;
  if (val < 1024 * 1024) return `${Math.round(val / 1024)} KB`;
  return `${(val / (1024 * 1024)).toFixed(1)} MB`;
}

export function estimateRecordsPayloadBytes(records: ContractRecord[]): number {
  try {
    return new Blob([JSON.stringify(records)]).size;
  } catch {
    return JSON.stringify(records).length;
  }
}

function dataUrlByteLength(dataUrl: string): number {
  const idx = dataUrl.indexOf(',');
  if (idx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(idx + 1);
  return Math.floor((base64.length * 3) / 4);
}

type DecodedImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
};

async function decodeImageRespectingOrientation(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const imageUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh.'));
      el.src = imageUrl;
    });
    return {
      source: img,
      width: img.width,
      height: img.height,
      cleanup: () => URL.revokeObjectURL(imageUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(imageUrl);
    throw err;
  }
}

export async function compressImageToAttachment(
  file: File,
  category: ContractAttachment['category'] = 'UNC'
): Promise<ContractAttachment> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Chỉ hỗ trợ tệp hình ảnh (JPG, PNG, WebP...).');
  }

  const decoded = await decodeImageRespectingOrientation(file);
  try {
    const maxDims = [960, 760, 600];
    const qualities = [0.78, 0.60, 0.45];
    const mimeTypes = ['image/webp', 'image/jpeg'];

    let bestDataUrl = '';
    let bestBytes = Infinity;

    for (const maxDim of maxDims) {
      const scale = Math.min(1, maxDim / Math.max(decoded.width, decoded.height));
      const width = Math.max(1, Math.round(decoded.width * scale));
      const height = Math.max(1, Math.round(decoded.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(decoded.source, 0, 0, width, height);

      for (const mime of mimeTypes) {
        let webpSupported = true;
        for (const q of qualities) {
          if (mime === 'image/webp' && !webpSupported) break;
          const dataUrl = canvas.toDataURL(mime, q);
          if (mime === 'image/webp' && !dataUrl.startsWith('data:image/webp')) {
            webpSupported = false;
            continue;
          }
          const sizeBytes = dataUrlByteLength(dataUrl);
          if (sizeBytes < bestBytes) {
            bestBytes = sizeBytes;
            bestDataUrl = dataUrl;
          }
          if (sizeBytes <= TARGET_IMAGE_MAX_BYTES) {
            return {
              id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              kind: 'image',
              name: file.name || 'ChungTu.jpg',
              url: dataUrl,
              category,
              sizeBytes,
              addedAt: new Date().toISOString(),
            };
          }
        }
      }
    }

    if (!bestDataUrl) {
      throw new Error('Không thể nén ảnh.');
    }

    return {
      id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      kind: 'image',
      name: file.name || 'ChungTu.jpg',
      url: bestDataUrl,
      category,
      sizeBytes: bestBytes,
      addedAt: new Date().toISOString(),
    };
  } finally {
    decoded.cleanup();
  }
}

export const MAX_RAW_FILE_BYTES = 140 * 1024; // Keep non-image proof files lightweight for Cloud sync

export async function fileToAttachment(
  file: File,
  category: ContractAttachment['category'] = 'UNC'
): Promise<ContractAttachment> {
  if (file.type.startsWith('image/')) {
    return compressImageToAttachment(file, category);
  }

  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error(
      `File "${file.name}" (${formatBytesCompact(file.size)}) vượt quá 140 KB. Vui lòng chụp ảnh hoặc dùng "Gắn Link" Google Drive.`
    );
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc tệp đính kèm.'));
    reader.readAsDataURL(file);
  });

  return {
    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'file',
    name: file.name || 'ChungTu',
    url: dataUrl,
    mimeType: file.type || 'application/octet-stream',
    category,
    sizeBytes: file.size,
    addedAt: new Date().toISOString(),
  };
}
