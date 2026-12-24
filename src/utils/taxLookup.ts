import { normalizeEnterpriseTaxInput } from './formatters';
export { normalizeEnterpriseTaxInput };

export interface TaxLookupResult {
  found: boolean;
  taxId: string;
  customerName: string;
  shortName?: string;
  internationalName?: string;
  address: string;
  representativeName?: string;
  businessLicenseNo?: string;
  phone?: string;
  status?: string;
  source?: string;
  sourceUrl?: string;
}

const taxLookupCache = new Map<string, TaxLookupResult>();
const inFlightTaxLookup = new Map<string, Promise<TaxLookupResult>>();

async function fetchJsonWithTimeout(
  url: string,
  body: Record<string, unknown>,
  timeoutMs = 16000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err: unknown) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error('Kết nối tra cứu MST mất quá nhiều thời gian. Vui lòng thử bấm tra cứu lại.');
    }
    throw new Error('Không thể kết nối máy chủ tra cứu MST. Vui lòng kiểm tra mạng và thử lại.');
  } finally {
    window.clearTimeout(timer);
  }
}

export function isEnterpriseTaxIdFormat(rawTaxId: string): boolean {
  const normalized = normalizeEnterpriseTaxInput(rawTaxId);
  return /^\d{10}(?:-\d{3})?$/.test(normalized);
}

export async function lookupEnterpriseByTaxId(rawTaxId: string): Promise<TaxLookupResult> {
  const normalized = normalizeEnterpriseTaxInput(rawTaxId);
  const digitsOnly = normalized.replace(/-/g, '');
  if (!isEnterpriseTaxIdFormat(normalized)) {
    if (/^\d{12}$/.test(digitsOnly)) {
      throw new Error(
        'Số có 12 chữ số là CCCD cá nhân. Tra cứu online chỉ hỗ trợ Mã số thuế doanh nghiệp (10 số hoặc 13 số dạng xxxxxxxxxx-xxx).'
      );
    }
    throw new Error(
      'Mã số thuế không hợp lệ. Vui lòng nhập đúng 10 chữ số (hoặc 13 số cho chi nhánh).'
    );
  }

  const cached = taxLookupCache.get(normalized);
  if (cached) {
    return cached;
  }

  const existing = inFlightTaxLookup.get(normalized);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<TaxLookupResult> => {
    const resp = await fetchJsonWithTimeout('/api/tax-lookup', { taxId: normalized }, 16000);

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
      phone: String(payload.phone || '').trim(),
      status: String(payload.status || '').trim(),
      source: String(payload.source || '').trim(),
      sourceUrl: String(payload.sourceUrl || '').trim(),
    };

    taxLookupCache.set(normalized, result);
    return result;
  })();

  inFlightTaxLookup.set(normalized, promise);
  try {
    return await promise;
  } finally {
    inFlightTaxLookup.delete(normalized);
  }
}

export interface EnterpriseSearchCandidate {
  taxId: string;
  customerName: string;
  address: string;
  representativeName: string;
  representativeTitle: string;
  businessLicenseNo: string;
  phone: string;
  status: string;
  confidence: 'HIGH' | 'MEDIUM';
}

export interface EnterpriseSearchCitation {
  url: string;
  title: string;
}

export interface EnterpriseSearchLookupResult {
  found: boolean;
  searchedQuery: string;
  primary: EnterpriseSearchCandidate | null;
  candidates: EnterpriseSearchCandidate[];
  citations: EnterpriseSearchCitation[];
}

const enterpriseSearchCache = new Map<string, EnterpriseSearchLookupResult>();
const inFlightEnterpriseSearch = new Map<string, Promise<EnterpriseSearchLookupResult>>();

export async function lookupEnterpriseWithSearchGrounding(params: {
  query?: string;
  taxId?: string;
}): Promise<EnterpriseSearchLookupResult> {
  const cleanQuery = String(params.query || '').trim();
  const rawTaxId = String(params.taxId || '').trim();
  const cleanTaxId = rawTaxId ? normalizeEnterpriseTaxInput(rawTaxId) : '';
  if (!cleanQuery && !cleanTaxId) {
    throw new Error('Vui lòng nhập Tên công ty hoặc Mã số thuế để tra cứu.');
  }

  const cacheKey = `${cleanTaxId.toLowerCase()}::${cleanQuery.toLowerCase().replace(/\s+/g, ' ')}`;
  const cached = enterpriseSearchCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const existing = inFlightEnterpriseSearch.get(cacheKey);
  if (existing) {
    return existing;
  }

  const promise = (async (): Promise<EnterpriseSearchLookupResult> => {
    const resp = await fetchJsonWithTimeout(
      '/api/ai/enterprise-lookup',
      {
        query: cleanQuery || undefined,
        taxId: cleanTaxId || undefined,
      },
      18000
    );

    const payload = (await resp.json().catch(() => ({}))) as Partial<EnterpriseSearchLookupResult> & {
      error?: string;
    };

    if (!resp.ok) {
      throw new Error(
        payload.error || 'Không thể tra cứu thông tin doanh nghiệp lúc này.'
      );
    }

    const candidates: EnterpriseSearchCandidate[] = Array.isArray(payload.candidates)
      ? payload.candidates
          .filter((c): c is EnterpriseSearchCandidate => Boolean(c && (c.customerName || c.taxId)))
          .map((c) => ({
            taxId: String(c.taxId || '').trim(),
            customerName: String(c.customerName || '').trim(),
            address: String(c.address || '').trim(),
            representativeName: String(c.representativeName || '').trim(),
            representativeTitle: String(c.representativeTitle || '').trim(),
            businessLicenseNo: String(c.businessLicenseNo || c.taxId || '').trim(),
            phone: String(c.phone || '').trim(),
            status: String(c.status || '').trim(),
            confidence: c.confidence === 'MEDIUM' ? 'MEDIUM' : 'HIGH',
          }))
      : [];

    const citations: EnterpriseSearchCitation[] = Array.isArray(payload.citations)
      ? payload.citations
          .filter((c): c is EnterpriseSearchCitation => Boolean(c && c.url))
          .map((c) => ({
            url: String(c.url).trim(),
            title: String(c.title || c.url).trim(),
          }))
      : [];

    const result: EnterpriseSearchLookupResult = {
      found: Boolean(payload.found && candidates.length > 0),
      searchedQuery: String(payload.searchedQuery || cleanQuery || cleanTaxId).trim(),
      primary: candidates[0] || null,
      candidates,
      citations,
    };

    if (result.found) {
      enterpriseSearchCache.set(cacheKey, result);
    }

    return result;
  })();

  inFlightEnterpriseSearch.set(cacheKey, promise);
  try {
    return await promise;
  } finally {
    inFlightEnterpriseSearch.delete(cacheKey);
  }
}

export type TaxMatchVerdict =
  | 'MATCH'
  | 'NAME_DIFFERENT'
  | 'MISMATCH'
  | 'TAX_INACTIVE'
  | 'NOT_FOUND'
  | 'SKIPPED';

export interface TaxMatchCheckResult {
  verdict: TaxMatchVerdict;
  taxId: string;
  currentName: string;
  officialName: string;
  officialAddress: string;
  officialStatus: string;
  source: string;
  reason: string;
}

const ABBR_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\bcty\b/g, 'cong ty'],
  [/\btnhh\b/g, 'trach nhiem huu han'],
  [/\bm\.?t\.?v\.?\b/g, 'mot thanh vien'],
  [/\bmtv\b/g, 'mot thanh vien'],
  [/\bc\.?p\.?\b/g, 'co phan'],
  [/\bcp\b/g, 'co phan'],
  [/\bdntn\b/g, 'doanh nghiep tu nhan'],
  [/\bhkd\b/g, 'ho kinh doanh'],
  [/\btm\b/g, 'thuong mai'],
  [/\bdv\b/g, 'dich vu'],
  [/\bsx\b/g, 'san xuat'],
  [/\bxd\b/g, 'xay dung'],
  [/\bcn\b/g, 'chi nhanh'],
  [/\bubnd\b/g, 'uy ban nhan dan'],
  [/\bttyt\b/g, 'trung tam y te'],
  [/\bthpt\b/g, 'trung hoc pho thong'],
  [/\bthcs\b/g, 'trung hoc co so'],
  [/\bmns\b/g, 'mam non'],
];

export function normalizeCompanyNameVN(name: string): string {
  let s = String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[.,;:"'()[\]{}\-–—/&+]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  for (const [pattern, replacement] of ABBR_REPLACEMENTS) {
    s = s.replace(pattern, replacement);
  }
  return s.replace(/\s+/g, ' ').trim();
}

function isTaxInactiveStatus(status?: string): boolean {
  const s = String(status || '').toLowerCase();
  return (
    s.includes('ngừng') ||
    s.includes('tạm') ||
    s.includes('đóng mst') ||
    s.includes('chấm dứt') ||
    s.includes('giải thể')
  );
}

function quickCompareNames(currentName: string, officialName: string, shortName?: string): boolean {
  const curNorm = normalizeCompanyNameVN(currentName);
  const offNorm = normalizeCompanyNameVN(officialName);
  if (!curNorm || !offNorm) return false;
  if (curNorm === offNorm) return true;
  if (shortName && normalizeCompanyNameVN(shortName) === curNorm) return true;
  return false;
}

const singleMatchCache = new Map<string, TaxMatchCheckResult>();

async function callAiTaxCrossCheck(
  items: Array<{
    key: string;
    taxId: string;
    currentName: string;
    officialName: string;
    officialStatus?: string;
  }>
): Promise<
  Array<{
    key: string;
    verdict: 'MATCH' | 'NAME_DIFFERENT' | 'MISMATCH';
    reason: string;
    suggestedName: string;
  }>
> {
  if (items.length === 0) return [];
  try {
    const resp = await fetch('/api/ai/tax-cross-check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
    if (!resp.ok) return [];
    const data = (await resp.json().catch(() => null)) as {
      results?: Array<{
        key: string;
        verdict: 'MATCH' | 'NAME_DIFFERENT' | 'MISMATCH';
        reason: string;
        suggestedName: string;
      }>;
    } | null;
    return Array.isArray(data?.results) ? data.results : [];
  } catch {
    return [];
  }
}

export async function verifySingleTaxMatch(
  rawTaxId: string,
  currentName: string
): Promise<TaxMatchCheckResult> {
  const normalizedTax = normalizeEnterpriseTaxInput(rawTaxId);
  const cleanCurrent = String(currentName || '').trim();

  if (!isEnterpriseTaxIdFormat(normalizedTax)) {
    return {
      verdict: 'SKIPPED',
      taxId: normalizedTax,
      currentName: cleanCurrent,
      officialName: '',
      officialAddress: '',
      officialStatus: '',
      source: '',
      reason: 'Không phải MST doanh nghiệp 10/13 số.',
    };
  }

  const cacheKey = `${normalizedTax}::${normalizeCompanyNameVN(cleanCurrent)}`;
  const cached = singleMatchCache.get(cacheKey);
  if (cached) return cached;

  let official: TaxLookupResult;
  try {
    official = await lookupEnterpriseByTaxId(normalizedTax);
  } catch (err: unknown) {
    const notFoundResult: TaxMatchCheckResult = {
      verdict: 'NOT_FOUND',
      taxId: normalizedTax,
      currentName: cleanCurrent,
      officialName: '',
      officialAddress: '',
      officialStatus: '',
      source: '',
      reason:
        err instanceof Error
          ? err.message
          : `Không tìm thấy MST ${normalizedTax} trên cổng thuế.`,
    };
    return notFoundResult;
  }

  const inactive = isTaxInactiveStatus(official.status);
  let verdict: TaxMatchVerdict = 'MATCH';
  let reason = 'Khớp chính xác tên doanh nghiệp trên trang thuế.';

  if (!cleanCurrent) {
    verdict = 'MISMATCH';
    reason = `Chưa có tên doanh nghiệp; MST thuộc về "${official.customerName}".`;
  } else if (!quickCompareNames(cleanCurrent, official.customerName, official.shortName)) {
    const aiResults = await callAiTaxCrossCheck([
      {
        key: 'single',
        taxId: normalizedTax,
        currentName: cleanCurrent,
        officialName: official.customerName,
        officialStatus: official.status,
      },
    ]);
    const aiHit = aiResults[0];
    if (aiHit) {
      verdict = aiHit.verdict;
      reason =
        aiHit.reason ||
        (verdict === 'MATCH'
          ? 'Khớp tên doanh nghiệp trên trang thuế.'
          : `Trang thuế ghi nhận "${official.customerName}".`);
    } else {
      // Fallback deterministic token overlap if AI endpoint unavailable
      const curTokens = new Set(normalizeCompanyNameVN(cleanCurrent).split(' ').filter(Boolean));
      const offTokens = new Set(
        normalizeCompanyNameVN(official.customerName).split(' ').filter(Boolean)
      );
      let common = 0;
      curTokens.forEach((t) => {
        if (offTokens.has(t)) common += 1;
      });
      const ratio =
        Math.max(curTokens.size, offTokens.size) > 0
          ? common / Math.max(curTokens.size, offTokens.size)
          : 0;
      if (ratio >= 0.72) {
        verdict = 'NAME_DIFFERENT';
        reason = `Tên hơi khác định dạng chuẩn trang thuế ("${official.customerName}").`;
      } else {
        verdict = 'MISMATCH';
        reason = `Không khớp tên doanh nghiệp: trang thuế ghi "${official.customerName}".`;
      }
    }
  }

  if (verdict === 'MATCH' && inactive) {
    verdict = 'TAX_INACTIVE';
    reason = `Tên khớp nhưng trạng thái MST đang "${official.status}".`;
  } else if (inactive && verdict !== 'MISMATCH') {
    reason = `${reason} (Trạng thái thuế: ${official.status})`;
  }

  const finalResult: TaxMatchCheckResult = {
    verdict,
    taxId: official.taxId || normalizedTax,
    currentName: cleanCurrent,
    officialName: official.customerName,
    officialAddress: official.address || '',
    officialStatus: official.status || '',
    source: official.source || 'Cổng thông tin ĐKDN / Tổng cục Thuế',
    reason,
  };

  singleMatchCache.set(cacheKey, finalResult);
  return finalResult;
}

export async function verifyTaxBatchWithAi(
  items: Array<{ key: string; taxId: string; currentName: string }>,
  onProgress?: (done: number, total: number) => void
): Promise<Map<string, TaxMatchCheckResult>> {
  const results = new Map<string, TaxMatchCheckResult>();
  const uniqueTaxes = Array.from(
    new Set(
      items
        .map((i) => normalizeEnterpriseTaxInput(i.taxId))
        .filter((t) => isEnterpriseTaxIdFormat(t))
    )
  );

  const officialByTax = new Map<string, TaxLookupResult | { error: string }>();
  let doneLookup = 0;
  const totalWork = uniqueTaxes.length;

  // Step 1: Concurrent lookups (batch of 3)
  for (let i = 0; i < uniqueTaxes.length; i += 3) {
    const chunk = uniqueTaxes.slice(i, i + 3);
    await Promise.all(
      chunk.map(async (tax) => {
        try {
          const info = await lookupEnterpriseByTaxId(tax);
          officialByTax.set(tax, info);
        } catch (err: unknown) {
          officialByTax.set(tax, {
            error:
              err instanceof Error
                ? err.message
                : `Không tìm thấy MST ${tax} trên trang thuế.`,
          });
        } finally {
          doneLookup += 1;
          onProgress?.(doneLookup, totalWork);
        }
      })
    );
  }

  // Step 2: Deterministic pass + queue borderline cases for Gemini semantic batch check
  const needAiItems: Array<{
    key: string;
    taxId: string;
    currentName: string;
    officialName: string;
    officialStatus?: string;
  }> = [];

  for (const item of items) {
    const normTax = normalizeEnterpriseTaxInput(item.taxId);
    if (!isEnterpriseTaxIdFormat(normTax)) {
      results.set(item.key, {
        verdict: 'SKIPPED',
        taxId: normTax,
        currentName: item.currentName,
        officialName: '',
        officialAddress: '',
        officialStatus: '',
        source: '',
        reason: 'Không phải MST doanh nghiệp 10/13 số.',
      });
      continue;
    }

    const lookedUp = officialByTax.get(normTax);
    if (!lookedUp || 'error' in lookedUp) {
      results.set(item.key, {
        verdict: 'NOT_FOUND',
        taxId: normTax,
        currentName: item.currentName,
        officialName: '',
        officialAddress: '',
        officialStatus: '',
        source: '',
        reason:
          (lookedUp && 'error' in lookedUp ? lookedUp.error : '') ||
          `Không tra cứu được MST ${normTax}.`,
      });
      continue;
    }

    const inactive = isTaxInactiveStatus(lookedUp.status);
    if (quickCompareNames(item.currentName, lookedUp.customerName, lookedUp.shortName)) {
      results.set(item.key, {
        verdict: inactive ? 'TAX_INACTIVE' : 'MATCH',
        taxId: lookedUp.taxId || normTax,
        currentName: item.currentName,
        officialName: lookedUp.customerName,
        officialAddress: lookedUp.address || '',
        officialStatus: lookedUp.status || '',
        source: lookedUp.source || 'Trang thuế / ĐKDN',
        reason: inactive
          ? `Tên khớp nhưng MST đang "${lookedUp.status}".`
          : 'Khớp chính xác tên doanh nghiệp trên trang thuế.',
      });
    } else if (!item.currentName.trim()) {
      results.set(item.key, {
        verdict: 'MISMATCH',
        taxId: lookedUp.taxId || normTax,
        currentName: '',
        officialName: lookedUp.customerName,
        officialAddress: lookedUp.address || '',
        officialStatus: lookedUp.status || '',
        source: lookedUp.source || 'Trang thuế / ĐKDN',
        reason: `Chưa nhập tên doanh nghiệp; MST thuộc "${lookedUp.customerName}".`,
      });
    } else {
      needAiItems.push({
        key: item.key,
        taxId: lookedUp.taxId || normTax,
        currentName: item.currentName.trim(),
        officialName: lookedUp.customerName,
        officialStatus: lookedUp.status,
      });
    }
  }

  // Step 3: Batch semantic AI verification (chunks of 25)
  for (let i = 0; i < needAiItems.length; i += 25) {
    const chunk = needAiItems.slice(i, i + 25);
    const aiResp = await callAiTaxCrossCheck(chunk);
    const aiByKey = new Map(aiResp.map((r) => [r.key, r]));

    for (const qItem of chunk) {
      const lookedUp = officialByTax.get(normalizeEnterpriseTaxInput(qItem.taxId));
      if (!lookedUp || 'error' in lookedUp) continue;
      const inactive = isTaxInactiveStatus(lookedUp.status);
      const hit = aiByKey.get(qItem.key);

      let verdict: TaxMatchVerdict;
      let reason: string;

      if (hit) {
        verdict =
          hit.verdict === 'MATCH' && inactive ? 'TAX_INACTIVE' : hit.verdict;
        reason = hit.reason;
      } else {
        verdict = 'MISMATCH';
        reason = `Tên đang lưu khác với trang thuế ("${lookedUp.customerName}").`;
      }

      if (inactive && verdict !== 'MISMATCH' && !reason.toLowerCase().includes('trạng thái')) {
        reason = `${reason} (Trạng thái: ${lookedUp.status})`;
      }

      results.set(qItem.key, {
        verdict,
        taxId: lookedUp.taxId || qItem.taxId,
        currentName: qItem.currentName,
        officialName: lookedUp.customerName,
        officialAddress: lookedUp.address || '',
        officialStatus: lookedUp.status || '',
        source: lookedUp.source || 'Trang thuế / ĐKDN',
        reason,
      });
    }
  }

  return results;
}

