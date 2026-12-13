import { QuoteTemplateMeta, getQuotePackages } from './quoteStore';

export interface ParsedZaloMessageData {
  taxId: string;
  customerName: string;
  customerAddress: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdCard: string;
  phone: string;
  email: string;
  handoverContactName: string;
  handoverContactPhone: string;
  serviceName: string;
  services: string[];
  registrationType: 'NEW' | 'RENEW';
  packageName: string;
  matchedQuotePackageName: string;
  cycleMonths: number;
  serviceQty: number;
  feePreTax: number;
  equipmentFee: number;
  equipmentQty: number;
  note: string;
  summaryNote: string;
}

export async function parseZaloMessageWithAi(params: {
  messageText?: string;
  dataUrl?: string;
  mimeType?: string;
  availableServices: string[];
  quotes: QuoteTemplateMeta[];
}): Promise<ParsedZaloMessageData> {
  const quotePackagesSummary = params.quotes.flatMap((q) => {
    const pkgs = getQuotePackages(q);
    return pkgs.map((pkg) => ({
      quoteName: q.name,
      serviceName:
        pkg.serviceName && pkg.serviceName !== 'ALL'
          ? pkg.serviceName
          : q.serviceName !== 'ALL'
            ? q.serviceName
            : '',
      packageName: pkg.packageName,
      cycleMonths: pkg.cycleMonths || 0,
      feePreTax: pkg.feePreTax || 0,
      equipmentFee: pkg.equipmentFee || 0,
      equipmentQty: pkg.equipmentQty || 0,
    }));
  });

  let resp: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      resp = await fetch('/api/ai/zalo-parse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messageText: params.messageText || '',
          dataUrl: params.dataUrl || '',
          mimeType: params.mimeType || '',
          availableServices: params.availableServices,
          quotePackagesSummary: quotePackagesSummary.slice(0, 80),
        }),
      });
      if ((resp.status === 502 || resp.status === 503 || resp.status === 504) && attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      break;
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 800));
        continue;
      }
      throw new Error('Không thể kết nối máy chủ AI để phân tích tin nhắn Zalo.');
    }
  }

  if (!resp) {
    throw new Error('Không thể kết nối máy chủ AI để phân tích tin nhắn Zalo.');
  }

  const contentType = resp.headers.get('content-type') || '';
  const body = contentType.includes('application/json')
    ? ((await resp.json().catch(() => ({}))) as Partial<ParsedZaloMessageData> & {
        error?: string;
      })
    : {};

  if (!resp.ok) {
    throw new Error(body.error || 'Không thể phân tích tin nhắn Zalo bằng AI.');
  }

  return {
    taxId: String(body.taxId || '').trim(),
    customerName: String(body.customerName || '').trim(),
    customerAddress: String(body.customerAddress || '').trim(),
    representativeName: String(body.representativeName || '').trim(),
    representativeTitle: String(body.representativeTitle || '').trim(),
    representativeIdCard: String(body.representativeIdCard || '').trim(),
    phone: String(body.phone || '').trim(),
    email: String(body.email || '').trim(),
    handoverContactName: String(body.handoverContactName || '').trim(),
    handoverContactPhone: String(body.handoverContactPhone || '').trim(),
    serviceName: String(body.serviceName || '').trim(),
    services: Array.isArray(body.services)
      ? body.services.map((s) => String(s || '').trim()).filter(Boolean)
      : [],
    registrationType: body.registrationType === 'RENEW' ? 'RENEW' : 'NEW',
    packageName: String(body.packageName || '').trim(),
    matchedQuotePackageName: String(body.matchedQuotePackageName || '').trim(),
    cycleMonths: Math.max(0, Math.round(Number(body.cycleMonths) || 0)),
    serviceQty: Math.max(1, Math.round(Number(body.serviceQty) || 1)),
    feePreTax: Math.max(0, Math.round(Number(body.feePreTax) || 0)),
    equipmentFee: Math.max(0, Math.round(Number(body.equipmentFee) || 0)),
    equipmentQty: Math.max(0, Math.round(Number(body.equipmentQty) || 0)),
    note: String(body.note || '').trim(),
    summaryNote: String(body.summaryNote || '').trim(),
  };
}
