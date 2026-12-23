import { prepareFileForOcr } from './ocr';
import { QuotePackageItem, detectQuoteFileExt, guessQuoteMimeType } from './quoteStore';

export interface ParsedQuoteResult {
  quoteTitle: string;
  detectedServiceName: string;
  summaryNote: string;
  packages: QuotePackageItem[];
}

function arrayBufferToDataUrl(buffer: ArrayBuffer, mimeType: string): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:${mimeType};base64,${btoa(binary)}`;
}

function extractTextFromDocxXml(xmlString: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlString, 'application/xml');
  const body = doc.getElementsByTagName('w:body')[0] || doc.documentElement;
  if (!body) return '';

  const lines: string[] = [];

  const getParagraphText = (pEl: Element): string => {
    const texts: string[] = [];
    const nodes = pEl.getElementsByTagName('*');
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      if (node.tagName === 'w:t' || node.tagName === 'w:delText') {
        texts.push(node.textContent || '');
      } else if (node.tagName === 'w:tab') {
        texts.push(' ');
      } else if (node.tagName === 'w:br') {
        texts.push(' ');
      }
    }
    return texts.join('').replace(/\s+/g, ' ').trim();
  };

  const collectFromContainer = (container: Element) => {
    for (let i = 0; i < container.children.length; i++) {
      const child = container.children[i];
      if (child.tagName === 'w:p') {
        const t = getParagraphText(child);
        if (t) lines.push(t);
      } else if (child.tagName === 'w:tbl') {
        const rows = Array.from(child.children).filter((el) => el.tagName === 'w:tr');
        for (const rowEl of rows) {
          const cells = Array.from(rowEl.children).filter((el) => el.tagName === 'w:tc');
          const cellTexts = cells.map((cell) => {
            const ps = Array.from(cell.getElementsByTagName('w:p'));
            const pText = ps.map(getParagraphText).filter(Boolean).join(' / ');
            return pText.trim();
          });
          if (cellTexts.some(Boolean)) {
            lines.push(cellTexts.join(' | '));
          }
        }
      } else if (child.children.length > 0) {
        collectFromContainer(child);
      }
    }
  };

  collectFromContainer(body);

  return lines.join('\n').trim();
}

export async function extractTextFromDocxBuffer(buffer: ArrayBuffer): Promise<string> {
  const { default: PizZip } = await import('pizzip');
  const zip = new PizZip(buffer);
  const parts: string[] = [];

  const mainXml = zip.file('word/document.xml')?.asText();
  if (mainXml) {
    const extracted = extractTextFromDocxXml(mainXml);
    if (extracted) parts.push(extracted);
  }

  Object.keys(zip.files)
    .filter((name) => /^word\/header\d*\.xml$/i.test(name))
    .sort()
    .forEach((name) => {
      const hdrXml = zip.file(name)?.asText();
      if (!hdrXml) return;
      const t = hdrXml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) parts.unshift(t);
    });

  Object.keys(zip.files)
    .filter((name) => /^word\/footer\d*\.xml$/i.test(name))
    .sort()
    .forEach((name) => {
      const ftrXml = zip.file(name)?.asText();
      if (!ftrXml) return;
      const t = ftrXml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (t) parts.push(t);
    });

  return parts.join('\n').trim();
}

export async function extractTextFromExcelBuffer(buffer: ArrayBuffer): Promise<string> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array' });
  const sections: string[] = [];

  for (const sheetName of wb.SheetNames) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      defval: '',
      blankrows: false,
    });
    const rowLines: string[] = [];
    for (const row of rows) {
      if (!Array.isArray(row)) continue;
      const cells = row.map((cell) => String(cell ?? '').replace(/\s+/g, ' ').trim());
      while (cells.length > 0 && cells[cells.length - 1] === '') {
        cells.pop();
      }
      if (cells.some(Boolean)) {
        rowLines.push(cells.join(' | '));
      }
    }
    if (rowLines.length > 0) {
      sections.push(`[Sheet: ${sheetName}]\n${rowLines.join('\n')}`);
    }
  }

  return sections.join('\n\n').trim();
}

export function extractReadableTextFromLegacyDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];

  // 1. Extract UTF-16LE runs (used natively by Word 97-2003 for Vietnamese Unicode)
  let currentUtf16 = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    const isReadable =
      (code >= 0x0020 && code <= 0x007e) ||
      (code >= 0x00c0 && code <= 0x024f) ||
      (code >= 0x1e00 && code <= 0x1eff) ||
      code === 0x0009 ||
      code === 0x000a ||
      code === 0x000d ||
      code === 0x0007;
    if (isReadable) {
      currentUtf16 += code === 0x0007 ? ' | ' : code === 0x000d ? '\n' : String.fromCharCode(code);
    } else {
      const cleaned = currentUtf16.replace(/[ \t]+/g, ' ').trim();
      if (cleaned.length >= 6 && /[a-zA-Z0-9\u00C0-\u1EF9]/.test(cleaned)) {
        chunks.push(cleaned);
      }
      currentUtf16 = '';
    }
  }
  const tailUtf16 = currentUtf16.replace(/[ \t]+/g, ' ').trim();
  if (tailUtf16.length >= 6 && /[a-zA-Z0-9\u00C0-\u1EF9]/.test(tailUtf16)) {
    chunks.push(tailUtf16);
  }

  // 2. Fallback ASCII runs if document was mostly unaccented or Windows-1258
  if (chunks.join('').length < 80) {
    let currentAscii = '';
    for (let i = 0; i < bytes.length; i++) {
      const b = bytes[i];
      if ((b >= 0x20 && b <= 0x7e) || b === 0x09 || b === 0x0a || b === 0x0d) {
        currentAscii += b === 0x0d ? '\n' : String.fromCharCode(b);
      } else {
        const cleaned = currentAscii.replace(/\s+/g, ' ').trim();
        if (
          cleaned.length >= 8 &&
          /[a-zA-Z0-9]/.test(cleaned) &&
          !/^(Root Entry|WordDocument|SummaryInformation|Table|Data|Microsoft)/i.test(cleaned)
        ) {
          chunks.push(cleaned);
        }
        currentAscii = '';
      }
    }
  }

  const deduped = Array.from(new Set(chunks)).filter(
    (c) => !/^(Times New Roman|Arial|Calibri|Tahoma|Cambria|Normal|Heading|bjbj)/i.test(c)
  );
  return deduped.join('\n').trim();
}

export async function parseQuoteFileWithAI(input: {
  fileName: string;
  mimeType?: string;
  buffer: ArrayBuffer;
  availableServices: string[];
}): Promise<ParsedQuoteResult> {
  const cleanMime = guessQuoteMimeType(input.fileName, input.mimeType || '');
  const ext = detectQuoteFileExt(input.fileName, cleanMime);

  let extractedText = '';
  let dataUrl = '';

  if (ext === 'docx') {
    extractedText = await extractTextFromDocxBuffer(input.buffer);
    if (!extractedText) {
      throw new Error('File Word (.docx) không có nội dung văn bản hoặc bảng để đọc.');
    }
  } else if (ext === 'xlsx' || ext === 'xls') {
    extractedText = await extractTextFromExcelBuffer(input.buffer);
    if (!extractedText) {
      throw new Error('File Excel không có dữ liệu bảng giá để đọc.');
    }
  } else if (ext === 'doc') {
    extractedText = extractReadableTextFromLegacyDoc(input.buffer);
    if (extractedText.length < 25) {
      throw new Error(
        'File .doc định dạng cũ bị mã hóa/nén nên không trích xuất được chữ. Vui lòng lưu lại sang .docx hoặc .pdf để AI đọc chính xác.'
      );
    }
  } else if (ext === 'pdf') {
    dataUrl = arrayBufferToDataUrl(input.buffer, 'application/pdf');
  } else if (ext === 'image') {
    const file = new File([input.buffer], input.fileName, { type: cleanMime });
    dataUrl = await prepareFileForOcr(file);
  } else {
    throw new Error('Định dạng file báo giá chưa hỗ trợ tự động đọc gói cước.');
  }

  let response: Response | null = null;
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await fetch('/api/quote/parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: input.fileName,
          mimeType: cleanMime,
          ...(extractedText ? { extractedText } : { dataUrl }),
          availableServices: input.availableServices,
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
      throw new Error('Không thể kết nối máy chủ để đọc gói cước từ file báo giá.');
    }
  }

  if (!response) {
    throw new Error('Không thể kết nối máy chủ để đọc file báo giá.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('Chức năng AI đọc file báo giá cần chạy qua máy chủ ứng dụng.');
  }

  const payload = (await response.json()) as Partial<ParsedQuoteResult> & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || 'Không thể đọc danh sách gói cước từ file báo giá.');
  }

  const packages: QuotePackageItem[] = Array.isArray(payload.packages)
    ? payload.packages
        .map((p, idx) => ({
          id: String(p?.id || `pkg_${Date.now()}_${idx}`),
          packageName: String(p?.packageName || '').trim(),
          ...(String(p?.serviceName || '').trim()
            ? { serviceName: String(p?.serviceName || '').trim() }
            : {}),
          ...(Number(p?.cycleMonths) > 0
            ? { cycleMonths: Math.round(Number(p.cycleMonths)) }
            : {}),
          ...(Number(p?.feePreTax) > 0
            ? { feePreTax: Math.round(Number(p.feePreTax)) }
            : {}),
          ...(Number(p?.equipmentFee) > 0
            ? { equipmentFee: Math.round(Number(p.equipmentFee)) }
            : {}),
          ...(Number(p?.equipmentQty) > 0
            ? { equipmentQty: Math.round(Number(p.equipmentQty)) }
            : {}),
          ...(String(p?.note || '').trim() ? { note: String(p?.note || '').trim() } : {}),
        }))
        .filter((p) => p.packageName)
    : [];

  return {
    quoteTitle: String(payload.quoteTitle || '').trim(),
    detectedServiceName: String(payload.detectedServiceName || 'ALL').trim() || 'ALL',
    summaryNote: String(payload.summaryNote || '').trim(),
    packages,
  };
}
