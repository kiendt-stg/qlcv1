export interface TaxLookupResult {
  found: boolean;
  taxId: string;
  customerName: string;
  shortName?: string;
  internationalName?: string;
  address: string;
  representativeName?: string;
  businessLicenseNo?: string;
  status?: string;
  source?: string;
  sourceUrl?: string;
}

const taxLookupCache = new Map<string, TaxLookupResult>();

export function normalizeEnterpriseTaxInput(rawTaxId: string): string {
  const stripped = String(rawTaxId || '')
    .trim()
    .replace(/^mst[:\s]*/i, '')
    .replace(/\s+/g, '');
  if (/^\d{13}$/.test(stripped)) {
    return `${stripped.slice(0, 10)}-${stripped.slice(10)}`;
  }
  return stripped;
}

export function isEnterpriseTaxIdFormat(rawTaxId: string): boolean {
  const normalized = normalizeEnterpriseTaxInput(rawTaxId);
  return /^\d{10}(?:-\d{3})?$/.test(normalized);
}

export async function lookupEnterpriseByTaxId(rawTaxId: string): Promise<TaxLookupResult> {
  const normalized = normalizeEnterpriseTaxInput(rawTaxId);
  const cached = taxLookupCache.get(normalized);
  if (cached) {
    return cached;
  }

  const resp = await fetch('/api/tax-lookup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ taxId: normalized }),
  });

  const payload = (await resp.json().catch(() => ({}))) as Partial<TaxLookupResult> & {
    error?: string;
  };

  if (!resp.ok || !payload.found || !payload.customerName) {
    throw new Error(
      payload.error ||
        `Không tìm thấy doanh nghiệp mang MST ${normalized || rawTaxId} trên hệ thống thuế.`
    );
  }

  const result: TaxLookupResult = {
    found: true,
    taxId: String(payload.taxId || normalized).trim(),
    customerName: String(payload.customerName || '').trim(),
    shortName: String(payload.shortName || '').trim(),
    internationalName: String(payload.internationalName || '').trim(),
    address: String(payload.address || '').trim(),
    representativeName: String(payload.representativeName || '').trim(),
    businessLicenseNo: String(payload.businessLicenseNo || normalized).trim(),
    status: String(payload.status || '').trim(),
    source: String(payload.source || '').trim(),
    sourceUrl: String(payload.sourceUrl || '').trim(),
  };

  taxLookupCache.set(normalized, result);
  return result;
}
