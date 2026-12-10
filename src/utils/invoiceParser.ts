import { prepareFileForOcr } from './ocr';
import { parseVNDateInputToISO } from './formatters';

export interface ParsedEInvoiceData {
  sourceType: 'xml' | 'pdf' | 'image';
  invoiceNo: string;
  invoiceDate: string; // YYYY-MM-DD
  serialNo?: string;
  customerName: string;
  taxId: string;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  feePreTax: number;
  totalAfterTax?: number;
  serviceDescription?: string;
  customerCode?: string;
  fileName?: string;
}

function getElementsByLocalName(root: Document | Element, tagName: string): Element[] {
  if (typeof root.getElementsByTagNameNS === 'function') {
    const byNs = root.getElementsByTagNameNS('*', tagName);
    if (byNs && byNs.length > 0) {
      return Array.from(byNs);
    }
  }
  const byTag = root.getElementsByTagName(tagName);
  return byTag ? Array.from(byTag) : [];
}

function firstTagText(root: Document | Element | null | undefined, tagNames: string[]): string {
  if (!root) return '';
  for (const tag of tagNames) {
    const els = getElementsByLocalName(root, tag);
    for (const el of els) {
      const txt = (el.textContent || '').trim();
      if (txt) return txt;
    }
  }
  return '';
}

function parseInvoiceNumber(raw: string): number {
  const cleaned = String(raw || '').trim().replace(/\s+/g, '');
  if (!cleaned) return 0;

  // Case 1: Standard XML numeric like "1200000" or "1200000.00"
  if (/^-?\d+(\.\d+)?$/.test(cleaned)) {
    const val = Number(cleaned);
    return Number.isFinite(val) ? val : 0;
  }

  // Case 2: Multiple dot thousands separators like "1.200.000" or "1.200.000,00"
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/\./g, '').replace(',', '.');
    const val = Number(normalized);
    return Number.isFinite(val) ? val : 0;
  }

  // Case 3: Comma thousands separators like "1,200,000" or "1,200,000.00"
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    const normalized = cleaned.replace(/,/g, '');
    const val = Number(normalized);
    return Number.isFinite(val) ? val : 0;
  }

  // Case 4: Comma decimal like "1200000,50"
  if (/^-?\d+,\d{1,4}$/.test(cleaned)) {
    const normalized = cleaned.replace(',', '.');
    const val = Number(normalized);
    return Number.isFinite(val) ? val : 0;
  }

  const fallback = Number(cleaned.replace(/[^\d.-]/g, ''));
  return Number.isFinite(fallback) ? fallback : 0;
}

export function normalizeEInvoiceDateToISO(raw: string): string {
  const txt = String(raw || '').trim();
  if (!txt) return '';

  // ISO datetime or YYYY-MM-DD (e.g. 2026-12-05T00:00:00 or 2026-12-05)
  const isoPrefix = txt.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoPrefix) {
    const y = Number(isoPrefix[1]);
    const m = Number(isoPrefix[2]);
    const d = Number(isoPrefix[3]);
    if (y >= 1990 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Vietnamese text date: "Ngày 05 tháng 12 năm 2026"
  const vnWords = txt.match(/ngày\s*(\d{1,2})\s*tháng\s*(\d{1,2})\s*năm\s*(\d{4})/i);
  if (vnWords) {
    const candidate = `${vnWords[1].padStart(2, '0')}/${vnWords[2].padStart(2, '0')}/${vnWords[3]}`;
    return parseVNDateInputToISO(candidate) || '';
  }

  // dd/mm/yyyy or dd-mm-yyyy (optionally followed by time)
  const dmY = txt.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dmY) {
    const candidate = `${dmY[1].padStart(2, '0')}/${dmY[2].padStart(2, '0')}/${dmY[3]}`;
    return parseVNDateInputToISO(candidate) || '';
  }

  return parseVNDateInputToISO(txt) || '';
}

export function parseVnptInvoiceXml(xmlText: string, fileName?: string): ParsedEInvoiceData {
  const cleanXml = String(xmlText || '').replace(/^\uFEFF/, '').trim();
  if (!cleanXml) {
    throw new Error('File XML trống, không có dữ liệu hóa đơn.');
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(cleanXml, 'text/xml');
  const parseErr = doc.getElementsByTagName('parsererror');
  if (parseErr && parseErr.length > 0) {
    throw new Error('File XML hóa đơn không hợp lệ hoặc bị lỗi cấu trúc.');
  }

  // TT78/ND123 sections
  const ttChung = getElementsByLocalName(doc, 'TTChung')[0] || null;
  const nMua = getElementsByLocalName(doc, 'NMua')[0] || null;
  const tToan = getElementsByLocalName(doc, 'TToan')[0] || getElementsByLocalName(doc, 'TTToan')[0] || null;

  // Legacy VNPT-Invoice XML section
  const invData = getElementsByLocalName(doc, 'InvoiceData')[0] || doc;

  // 1. Invoice No & Serial & Date
  const invoiceNoRaw =
    firstTagText(ttChung || invData, ['SHDon', 'InvoiceNo', 'SoHoaDon']) ||
    firstTagText(doc, ['SHDon', 'InvoiceNo']);
  const invoiceNo = invoiceNoRaw.replace(/^số[:\s]*/i, '').trim();

  const serialPrefix = firstTagText(ttChung || invData, ['KHMSHDon', 'Pattern']);
  const serialCode = firstTagText(ttChung || invData, ['KHHDon', 'SerialNo']);
  const serialNo = [serialPrefix, serialCode].filter(Boolean).join('');

  const rawDate =
    firstTagText(ttChung || invData, ['NLap', 'ArisingDate', 'IssueDate', 'NgayLap']) ||
    firstTagText(doc, ['NLap', 'ArisingDate']);
  const invoiceDate = normalizeEInvoiceDateToISO(rawDate);

  // 2. Buyer / Customer Info (prioritize <NMua> so Seller <NBan> VNPT info is never picked)
  let customerName = '';
  let taxId = '';
  let customerCode = '';
  let customerAddress = '';
  let customerPhone = '';
  let customerEmail = '';

  if (nMua) {
    const unitName = firstTagText(nMua, ['Ten', 'TenDonVi']);
    const personName = firstTagText(nMua, ['HVTNMHang', 'HoTenNguoiMua']);
    customerName = unitName || personName;
    taxId = firstTagText(nMua, ['MST', 'CCCDan', 'CMND']);
    customerCode = firstTagText(nMua, ['MKHang', 'MaKhachHang']);
    customerAddress = firstTagText(nMua, ['DChi', 'DiaChi']);
    customerPhone = firstTagText(nMua, ['SDThoai', 'DienThoai']);
    customerEmail = firstTagText(nMua, ['DCTDTu', 'Email']);
  } else {
    customerName =
      firstTagText(invData, ['CusName', 'Buyer', 'BuyerName']) ||
      firstTagText(doc, ['CusName', 'Buyer']);
    customerCode = firstTagText(invData, ['CusCode', 'PaymentCode']) || '';
    const explicitTax = firstTagText(invData, ['CusTaxCode', 'BuyerTaxCode']);
    taxId = explicitTax;
    customerAddress = firstTagText(invData, ['CusAddress', 'BuyerAddress']);
    customerPhone = firstTagText(invData, ['CusPhone', 'BuyerPhone']);
    customerEmail = firstTagText(invData, ['CusEmail', 'BuyerEmail']);
  }

  // Clean MST formatting
  taxId = taxId.replace(/^mst[:\s]*/i, '').trim();

  // 3. Line items description & fallback pre-tax sum
  const lineItems = [
    ...getElementsByLocalName(doc, 'HHDVu'),
    ...getElementsByLocalName(doc, 'Product'),
  ];

  const lineNames: string[] = [];
  let lineItemsPreTaxSum = 0;

  for (const item of lineItems) {
    const name = firstTagText(item, ['THHDVu', 'ProdName', 'TenHangHoa']);
    // Exclude purely informational note rows (TChat === '4') when summing names if normal items exist
    const tchat = firstTagText(item, ['TChat']);
    if (name && tchat !== '4') {
      lineNames.push(name);
    }
    const lineAmountRaw = firstTagText(item, ['ThTien', 'Amount', 'Total']);
    if (lineAmountRaw && tchat !== '3') {
      // TChat 3 is discount; subtract discount if marked, otherwise add
      lineItemsPreTaxSum += parseInvoiceNumber(lineAmountRaw);
    }
  }

  const serviceDescription = lineNames.slice(0, 3).join('; ');

  // 4. Totals (Pre-tax & Post-tax)
  const rawPreTax =
    firstTagText(tToan || invData, ['TgTCThue', 'Total', 'TotalPreTax', 'CongTienHang']) ||
    firstTagText(doc, ['TgTCThue']);
  let feePreTax = parseInvoiceNumber(rawPreTax);

  if (feePreTax <= 0) {
    // Fallback to tax-rate summary <THTTLTSuat>/<LTSuat>/<ThTien>
    const ltsList = getElementsByLocalName(doc, 'LTSuat');
    let ltsSum = 0;
    for (const lts of ltsList) {
      const thTien = firstTagText(lts, ['ThTien']);
      if (thTien) ltsSum += parseInvoiceNumber(thTien);
    }
    if (ltsSum > 0) {
      feePreTax = ltsSum;
    } else if (lineItemsPreTaxSum > 0) {
      feePreTax = lineItemsPreTaxSum;
    }
  }

  const rawAfterTax =
    firstTagText(tToan || invData, ['TgTTTBSo', 'Amount', 'TotalAmount']) ||
    firstTagText(doc, ['TgTTTBSo']);
  const totalAfterTax = parseInvoiceNumber(rawAfterTax);

  if (!invoiceNo && !invoiceDate && !customerName && feePreTax <= 0) {
    throw new Error(
      'Không tìm thấy dữ liệu hóa đơn điện tử chuẩn (TT78 / VNPT-Invoice) trong file XML này.'
    );
  }

  return {
    sourceType: 'xml',
    invoiceNo,
    invoiceDate,
    serialNo: serialNo || undefined,
    customerName: customerName.trim(),
    taxId,
    customerAddress: customerAddress.trim() || undefined,
    customerPhone: customerPhone.trim() || undefined,
    customerEmail: customerEmail.trim() || undefined,
    feePreTax: Math.max(0, Math.round(feePreTax)),
    totalAfterTax: totalAfterTax > 0 ? Math.round(totalAfterTax) : undefined,
    serviceDescription: serviceDescription || undefined,
    customerCode: customerCode || undefined,
    fileName,
  };
}

export async function parseEInvoiceFile(file: File): Promise<ParsedEInvoiceData> {
  const lowerName = file.name.toLowerCase();
  const isXml =
    lowerName.endsWith('.xml') ||
    file.type === 'text/xml' ||
    file.type === 'application/xml';

  if (isXml) {
    const xmlText = await file.text();
    return parseVnptInvoiceXml(xmlText, file.name);
  }

  const isPdf = lowerName.endsWith('.pdf') || file.type === 'application/pdf';
  const isImage = file.type.startsWith('image/');

  if (!isPdf && !isImage) {
    throw new Error(
      'Định dạng tệp chưa hỗ trợ. Vui lòng chọn hóa đơn điện tử file .XML hoặc .PDF (hoặc ảnh hóa đơn).'
    );
  }

  if (isPdf && file.size > 10 * 1024 * 1024) {
    throw new Error('File PDF hóa đơn quá lớn (tối đa 10MB).');
  }

  const dataUrl = await prepareFileForOcr(file);
  if (!dataUrl) {
    throw new Error('Không thể đọc nội dung tệp hóa đơn.');
  }

  let response: Response | null = null;
  const maxAttempts = 2;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      response = await fetch('/api/ocr/invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl,
          mimeType: file.type || (isPdf ? 'application/pdf' : 'image/jpeg'),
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
      throw new Error('Không thể kết nối máy chủ để đọc hóa đơn PDF.');
    }
  }
  if (!response) {
    throw new Error('Không thể kết nối máy chủ để đọc hóa đơn PDF.');
  }

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error(
      'Tính năng đọc hóa đơn PDF cần chạy qua máy chủ ứng dụng. Với file .XML, hệ thống vẫn đọc trực tiếp 100%.'
    );
  }

  const payload = (await response.json()) as Partial<ParsedEInvoiceData> & { error?: string };
  if (!response.ok) {
    throw new Error(payload.error || 'Không thể trích xuất thông tin từ hóa đơn PDF.');
  }

  const invoiceNo = String(payload.invoiceNo || '').trim();
  const invoiceDate = normalizeEInvoiceDateToISO(String(payload.invoiceDate || ''));
  const customerName = String(payload.customerName || '').trim();
  const taxId = String(payload.taxId || '').trim();
  const feePreTax = Math.max(0, Math.round(Number(payload.feePreTax) || 0));
  const totalAfterTax = Math.max(0, Math.round(Number(payload.totalAfterTax) || 0));

  if (!invoiceNo && !invoiceDate && !customerName && feePreTax <= 0) {
    throw new Error(
      'Không nhận diện được thông tin hóa đơn từ tệp PDF/ảnh này. Vui lòng thử file XML hoặc PDF bản gốc rõ nét.'
    );
  }

  return {
    sourceType: isPdf ? 'pdf' : 'image',
    invoiceNo,
    invoiceDate,
    serialNo: String(payload.serialNo || '').trim() || undefined,
    customerName,
    taxId,
    customerAddress: String(payload.customerAddress || '').trim() || undefined,
    customerPhone: String(payload.customerPhone || '').trim() || undefined,
    customerEmail: String(payload.customerEmail || '').trim() || undefined,
    feePreTax,
    totalAfterTax: totalAfterTax > 0 ? totalAfterTax : undefined,
    serviceDescription: String(payload.serviceDescription || '').trim() || undefined,
    customerCode: String(payload.customerCode || '').trim() || undefined,
    fileName: file.name,
  };
}

export function matchVnptServicesFromDescription(
  description: string | undefined,
  availableServices: string[]
): string[] {
  const desc = String(description || '').toLowerCase();
  if (!desc || availableServices.length === 0) return [];

  const rules: Array<{ patterns: RegExp[]; targetKeywords: string[] }> = [
    {
      patterns: [/vnpt[\s-]*ca\b/i, /chữ ký số/i, /chu ky so/i, /\btoken\b/i, /chứng thư số/i],
      targetKeywords: ['vnpt-ca', 'chữ ký số'],
    },
    {
      patterns: [/smart[\s-]*ca/i, /ký số từ xa/i],
      targetKeywords: ['smartca', 'ký số từ xa'],
    },
    {
      patterns: [/invoice/i, /hóa đơn điện tử/i, /hoa don dien tu/i, /\bhddt\b/i, /hđđt/i],
      targetKeywords: ['invoice', 'hóa đơn điện tử'],
    },
    {
      patterns: [/bhxh/i, /bảo hiểm xã hội/i, /\bivan\b/i],
      targetKeywords: ['bhxh', 'bảo hiểm xã hội'],
    },
    {
      patterns: [/econtract/i, /hợp đồng điện tử/i],
      targetKeywords: ['econtract', 'hợp đồng điện tử'],
    },
    {
      patterns: [/\bhkd\b/i, /hộ kinh doanh/i, /kê khai thuế/i],
      targetKeywords: ['hkd', 'hộ kinh doanh'],
    },
    {
      patterns: [/\bhis\b/i, /y tế/i, /bệnh viện/i, /phòng khám/i],
      targetKeywords: ['his', 'y tế'],
    },
    {
      patterns: [/\bedu\b/i, /giáo dục/i, /trường học/i, /học bạ/i],
      targetKeywords: ['edu', 'giáo dục'],
    },
    {
      patterns: [/fiber/i, /internet/i, /cáp quang/i, /truyền số liệu/i, /megawan/i],
      targetKeywords: ['fibervnn', 'internet'],
    },
    {
      patterns: [/cloud/i, /\bvps\b/i, /hosting/i, /máy chủ/i],
      targetKeywords: ['cloud', 'vps'],
    },
  ];

  const matched = new Set<string>();
  for (const rule of rules) {
    if (rule.patterns.some((rx) => rx.test(desc))) {
      for (const svc of availableServices) {
        const lowerSvc = svc.toLowerCase();
        if (rule.targetKeywords.some((kw) => lowerSvc.includes(kw))) {
          matched.add(svc);
        }
      }
    }
  }

  return Array.from(matched);
}

export function inferCycleMonthsFromDescription(description?: string): number | null {
  const desc = String(description || '').toLowerCase();
  if (!desc) return null;

  const yearMatch = desc.match(/(\d{1,2})\s*(?:năm|nam)\b/i);
  if (yearMatch) {
    const yrs = Number(yearMatch[1]);
    if (yrs >= 1 && yrs <= 10) return yrs * 12;
  }

  const monthMatch = desc.match(/(\d{1,3})\s*(?:tháng|thang)\b/i);
  if (monthMatch) {
    const months = Number(monthMatch[1]);
    if (months >= 1 && months <= 120) return months;
  }

  return null;
}
