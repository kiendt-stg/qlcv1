const MAX_SIG_WIDTH = 420;
const MAX_SIG_HEIGHT = 160;
const TRIM_PADDING = 8;

function trimAndNormalizeCanvas(sourceCanvas: HTMLCanvasElement): string {
  const ctx = sourceCanvas.getContext('2d');
  if (!ctx) return '';

  const { width, height } = sourceCanvas;
  if (!width || !height) return '';

  const imageData = ctx.getImageData(0, 0, width, height);
  const { data } = imageData;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const alpha = data[(y * width + x) * 4 + 3];
      if (alpha > 12) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return '';
  }

  const cropX = Math.max(0, minX - TRIM_PADDING);
  const cropY = Math.max(0, minY - TRIM_PADDING);
  const cropW = Math.min(width - cropX, maxX - minX + 1 + TRIM_PADDING * 2);
  const cropH = Math.min(height - cropY, maxY - minY + 1 + TRIM_PADDING * 2);

  const scale = Math.min(1, MAX_SIG_WIDTH / cropW, MAX_SIG_HEIGHT / cropH);
  const outW = Math.max(1, Math.round(cropW * scale));
  const outH = Math.max(1, Math.round(cropH * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return '';

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, outW, outH);

  return outCanvas.toDataURL('image/png');
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Không thể đọc file ảnh chữ ký.'));
    };
    img.src = objectUrl;
  });
}

export async function processSignatureImageFile(
  file: File,
  options: { removeLightBg?: boolean } = {}
): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chọn tệp hình ảnh (PNG, JPG, WEBP).');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('Ảnh chữ ký quá lớn (tối đa 10MB).');
  }

  const removeLightBg = options.removeLightBg !== false;
  const img = await loadImageFromFile(file);
  const rawW = Math.max(1, img.naturalWidth || img.width || 1);
  const rawH = Math.max(1, img.naturalHeight || img.height || 1);

  // Work at a reasonable resolution for crisp background removal & trimming
  const workScale = Math.min(1, 900 / rawW, 450 / rawH);
  const workW = Math.max(1, Math.round(rawW * workScale));
  const workH = Math.max(1, Math.round(rawH * workScale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = workW;
  workCanvas.height = workH;
  const ctx = workCanvas.getContext('2d');
  if (!ctx) throw new Error('Trình duyệt không hỗ trợ xử lý ảnh.');

  ctx.clearRect(0, 0, workW, workH);
  ctx.drawImage(img, 0, 0, workW, workH);

  if (removeLightBg) {
    const imgData = ctx.getImageData(0, 0, workW, workH);
    const d = imgData.data;

    // Detect whether image already has meaningful transparency
    let transparentPixels = 0;
    const totalPixels = workW * workH;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] < 230) transparentPixels += 1;
    }
    const alreadyTransparent = transparentPixels / Math.max(1, totalPixels) > 0.08;

    if (!alreadyTransparent) {
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const g = d[i + 1];
        const b = d[i + 2];
        const a = d[i + 3];
        if (a === 0) continue;

        const maxCh = Math.max(r, g, b);
        const minCh = Math.min(r, g, b);
        const spread = maxCh - minCh;
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;

        if (luma > 218 && spread < 36) {
          d[i + 3] = 0;
        } else if (luma > 185 && spread < 28) {
          const fade = Math.max(0, Math.min(1, (218 - luma) / 33));
          d[i + 3] = Math.round(a * fade);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
  }

  const trimmed = trimAndNormalizeCanvas(workCanvas);
  if (!trimmed) {
    throw new Error('Không tìm thấy nét chữ ký trong ảnh. Hãy thử tắt chế độ tách nền trắng hoặc chọn ảnh rõ hơn.');
  }
  return trimmed;
}

export function exportTrimmedSignatureCanvas(canvas: HTMLCanvasElement): string {
  return trimAndNormalizeCanvas(canvas);
}
