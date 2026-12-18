import { DEFAULT_UNIT_HEADER, DELETED_USER_TTL_MS } from '../constants';
import {
  ContractRecord,
  CustomerDirectoryItem,
  RecordMetrics,
  RenewalInfo,
  SavedCustomerEntry,
  UserProfile,
} from '../types';

export function normalizeUnitHeader(rawVal?: string | null): string {
  const clean = String(rawVal ?? '').trim();
  if (
    !clean ||
    clean === 'TẬP ĐOÀN BƯU CHÍNH VIỄN THÔNG VIỆT NAM — VNPT' ||
    clean === 'TẬP ĐOÀN BƯU CHÍNH VIỄN THÔNG VIỆT NAM - VNPT'
  ) {
    return DEFAULT_UNIT_HEADER;
  }
  return clean;
}

export function normalizePhoneVN(rawVal?: string | null): string {
  const cleaned = String(rawVal ?? '').replace(/[\s.\-()]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+84')) {
    return `0${cleaned.slice(3)}`;
  }
  if (cleaned.startsWith('84') && cleaned.length >= 11) {
    return `0${cleaned.slice(2)}`;
  }
  return cleaned;
}

export function isValidPhoneVN(rawVal?: string | null): boolean {
  const normalized = normalizePhoneVN(rawVal);
  return /^0\d{9,10}$/.test(normalized);
}

export function toE164VN(rawVal?: string | null): string {
  const normalized = normalizePhoneVN(rawVal);
  if (!normalized.startsWith('0')) return normalized;
  return `+84${normalized.slice(1)}`;
}

export function maskPhoneNumber(rawVal?: string | null): string {
  const normalized = normalizePhoneVN(rawVal);
  if (normalized.length < 7) return normalized;
  return `${normalized.slice(0, 4)}***${normalized.slice(-3)}`;
}

export function generateRandomNumericPassword(length = 8): string {
  const digits: string[] = [];
  const limit = 250; // largest multiple of 10 <= 256 to eliminate modulo bias
  const buf = new Uint8Array(16);
  while (digits.length < length) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && digits.length < length; i += 1) {
      if (buf[i] < limit) {
        digits.push(String(buf[i] % 10));
      }
    }
  }
  return digits.join('');
}

export function createDefaultProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    employeeCode: '',
    jobTitle: '',
    workplace: '',
    approverTitle: 'Xác nhận của Quản lý / Kế toán',
    approverJobTitle: '',
    approverName: '',
    ...overrides,
    phoneNumber: normalizePhoneVN(overrides.phoneNumber),
    unitHeader: normalizeUnitHeader(overrides.unitHeader),
    preparerSignatureDataUrl: String(overrides.preparerSignatureDataUrl || '').trim(),
    preparerSignatureSigned: Boolean(overrides.preparerSignatureSigned),
  };
}

export function formatVND(amount: number | string | undefined | null): string {
  const num = Math.round(Number(amount) || 0);
  return num.toLocaleString('vi-VN') + ' ₫';
}

export function parseVnIntegerInput(
  rawVal: string | number | undefined | null,
  fallback = 1,
  min = 1
): number {
  if (typeof rawVal === 'number') {
    return Number.isFinite(rawVal) ? Math.max(min, Math.round(rawVal)) : fallback;
  }
  const str = String(rawVal ?? '').trim();
  if (!str) return fallback;
  const digitsOnly = str.replace(/[\s.,_]/g, '');
  if (!/^-?\d+$/.test(digitsOnly)) return fallback;
  const parsed = Number(digitsOnly);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.round(parsed));
}

export function formatQtyVN(qty: number | string | undefined | null): string {
  return parseVnIntegerInput(qty, 0, 0).toLocaleString('vi-VN');
}

export function parseTargetMoneyInput(raw: string): number | null {
  const trimmed = String(raw || '').trim().toLowerCase();
  if (!trimmed) return null;

  // Support shorthand like "50tr", "50.5 tr", "50,5m", "1.2ty", "1tỷ"
  const compact = trimmed.replace(/\s+/g, '');
  const trMatch = compact.match(/^(\d+(?:[.,]\d+)?)(?:tr|trieu|triệu|m)$/);
  if (trMatch) {
    const val = parseFloat(trMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000_000);
  }
  const tyMatch = compact.match(/^(\d+(?:[.,]\d+)?)(?:ty|tỷ|b)$/);
  if (tyMatch) {
    const val = parseFloat(tyMatch[1].replace(',', '.'));
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1_000_000_000);
  }

  const digits = compact.replace(/[^\d]/g, '');
  if (!digits) return null;
  const num = Number(digits);
  return Number.isFinite(num) && num > 0 ? Math.round(num) : null;
}

export function formatCompactMoney(amount: number): string {
  const n = Math.abs(Math.round(amount || 0));
  if (n >= 1_000_000_000) {
    const v = (n / 1_000_000_000).toFixed(n % 1_000_000_000 === 0 ? 0 : 1);
    return `${v.replace('.', ',')}tỷ`;
  }
  if (n >= 1_000_000) {
    const v = (n / 1_000_000).toFixed(n >= 10_000_000 || n % 1_000_000 === 0 ? 0 : 1);
    return `${v.replace('.', ',')}tr`;
  }
  if (n >= 1_000) {
    return `${Math.round(n / 1_000)}k`;
  }
  return String(n);
}

export function getTodayISODate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateVN(isoDate?: string | null): string {
  if (!isoDate) return '';
  const parts = String(isoDate).split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function parseVNDateInputToISO(inputStr?: string | null): string | null {
  const raw = String(inputStr || '').trim();
  if (!raw) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const digitsOnly = raw.replace(/\D/g, '');
  let day = 0;
  let month = 0;
  let year = 0;

  if (digitsOnly.length === 8 && !raw.includes('/') && !raw.includes('-')) {
    day = parseInt(digitsOnly.slice(0, 2), 10);
    month = parseInt(digitsOnly.slice(2, 4), 10);
    year = parseInt(digitsOnly.slice(4, 8), 10);
  } else {
    const m = raw.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (!m) return null;
    day = parseInt(m[1], 10);
    month = parseInt(m[2], 10);
    year = parseInt(m[3], 10);
  }

  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dObj = new Date(Date.UTC(year, month - 1, day));
  if (
    dObj.getUTCFullYear() !== year ||
    dObj.getUTCMonth() !== month - 1 ||
    dObj.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getContractDateSortKey(record?: Partial<ContractRecord> | null): string {
  const raw = String((record && record.contractDate) || '').trim();
  if (!raw) return '9999-99-99';

  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${String(isoMatch[2]).padStart(2, '0')}-${String(isoMatch[3]).padStart(2, '0')}`;
  }

  const vnMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (vnMatch) {
    return `${vnMatch[3]}-${String(vnMatch[2]).padStart(2, '0')}-${String(vnMatch[1]).padStart(2, '0')}`;
  }

  return raw.toLowerCase();
}

export function compareRecordsByContractDateAsc(a: ContractRecord, b: ContractRecord): number {
  const keyA = getContractDateSortKey(a);
  const keyB = getContractDateSortKey(b);
  const dateCmp = keyA.localeCompare(keyB, 'vi', { numeric: true, sensitivity: 'base' });
  if (dateCmp !== 0) return dateCmp;

  const codeA = String(a?.paymentCode || '').trim();
  const codeB = String(b?.paymentCode || '').trim();
  const codeCmp = codeA.localeCompare(codeB, 'vi', { numeric: true, sensitivity: 'base' });
  if (codeCmp !== 0) return codeCmp;

  const nameA = String(a?.customerName || '').trim();
  const nameB = String(b?.customerName || '').trim();
  const nameCmp = nameA.localeCompare(nameB, 'vi', { numeric: true, sensitivity: 'base' });
  if (nameCmp !== 0) return nameCmp;

  const idA = String(a?.id || '').trim();
  const idB = String(b?.id || '').trim();
  return idA.localeCompare(idB, 'vi', { numeric: true, sensitivity: 'base' });
}

export function compareRecordsByContractDateDesc(a: ContractRecord, b: ContractRecord): number {
  const keyA = getContractDateSortKey(a);
  const keyB = getContractDateSortKey(b);
  const isMissingA = keyA === '9999-99-99';
  const isMissingB = keyB === '9999-99-99';
  if (isMissingA !== isMissingB) return isMissingA ? 1 : -1;

  const dateCmp = keyB.localeCompare(keyA, 'vi', { numeric: true, sensitivity: 'base' });
  if (dateCmp !== 0) return dateCmp;

  const codeA = String(a?.paymentCode || '').trim();
  const codeB = String(b?.paymentCode || '').trim();
  const codeCmp = codeB.localeCompare(codeA, 'vi', { numeric: true, sensitivity: 'base' });
  if (codeCmp !== 0) return codeCmp;

  const nameA = String(a?.customerName || '').trim();
  const nameB = String(b?.customerName || '').trim();
  const nameCmp = nameB.localeCompare(nameA, 'vi', { numeric: true, sensitivity: 'base' });
  if (nameCmp !== 0) return nameCmp;

  const idA = String(a?.id || '').trim();
  const idB = String(b?.id || '').trim();
  return idB.localeCompare(idA, 'vi', { numeric: true, sensitivity: 'base' });
}

export function getYearMonth(isoDate?: string | null): string {
  const key = getContractDateSortKey({ contractDate: isoDate || '' });
  if (!key || key === '9999-99-99' || key.length < 7) return '';
  return key.slice(0, 7);
}

export function formatPeriodLabel(ym?: string | null): string {
  if (!ym || ym === 'ALL') return 'Tất cả các kỳ';
  const [y, m] = ym.split('-');
  return `${m}/${y}`;
}

export function parseRecordServices(rec?: Partial<ContractRecord> | null): string[] {
  if (!rec) return [];
  if (Array.isArray(rec.services) && rec.services.length) {
    return rec.services.map((s) => String(s).trim()).filter(Boolean);
  }
  if (rec.service) {
    return String(rec.service)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function computeRenewalInfo(rec: Partial<ContractRecord>): RenewalInfo {
  const cycle = Number(rec.cycleMonths) || 0;
  if (!rec.contractDate || cycle <= 0) {
    return { hasCycle: false, expiryISO: '', expiryVN: 'Không thời hạn', daysLeft: null, status: 'NONE' };
  }
  const parts = String(rec.contractDate).split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return { hasCycle: false, expiryISO: '', expiryVN: '—', daysLeft: null, status: 'NONE' };
  }
  const start = new Date(parts[0], parts[1] - 1, parts[2]);
  const expiry = new Date(start.getFullYear(), start.getMonth() + cycle, start.getDate());
  const expiryISO = `${expiry.getFullYear()}-${String(expiry.getMonth() + 1).padStart(2, '0')}-${String(
    expiry.getDate()
  ).padStart(2, '0')}`;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = Math.round((expiry.getTime() - today.getTime()) / 86400000);
  let status: RenewalInfo['status'] = 'ACTIVE';
  if (daysLeft < 0) status = 'EXPIRED';
  else if (daysLeft <= 60) status = 'EXPIRING_60';
  return {
    hasCycle: true,
    expiryISO,
    expiryVN: formatDateVN(expiryISO),
    daysLeft,
    status,
  };
}

export function numberToVietnameseCurrencyWords(amount: number): string {
  const num = Math.round(Number(amount) || 0);
  if (num === 0) return 'Không đồng chẵn./.';
  const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  const units = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

  function readTriple(triple: number, showZeroHundred: boolean): string {
    const h = Math.floor(triple / 100);
    const t = Math.floor((triple % 100) / 10);
    const u = triple % 10;
    let res = '';
    if (h > 0 || showZeroHundred) {
      res += digits[h] + ' trăm ';
    }
    if (t === 0 && u > 0 && (h > 0 || showZeroHundred)) {
      res += 'lẻ ';
    } else if (t === 1) {
      res += 'mười ';
    } else if (t > 1) {
      res += digits[t] + ' mươi ';
    }
    if (u > 0) {
      if (u === 1 && t > 1) res += 'mốt';
      else if (u === 5 && t >= 1) res += 'lăm';
      else if (u === 4 && t > 1) res += 'tư';
      else res += digits[u];
    }
    return res.trim();
  }

  let temp = num;
  const groups: number[] = [];
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (groups[i] > 0) {
      const showZero = i < groups.length - 1;
      parts.push(`${readTriple(groups[i], showZero)} ${units[i]}`.trim());
    }
  }
  const sentence = parts.join(' ').replace(/\s+/g, ' ').trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1) + ' đồng chẵn./.';
}

export const DEFAULT_TAX_RATE_PCT = 8;

export function resolveTaxRatePct(
  raw: number | string | null | undefined,
  fallback = DEFAULT_TAX_RATE_PCT
): number {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw === 'string') {
    const cleaned = raw.trim().replace('%', '').replace(',', '.');
    if (!cleaned) return fallback;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.round(Math.min(100, Math.max(0, parsed)) * 100) / 100;
  }
  if (!Number.isFinite(raw)) return fallback;
  return Math.round(Math.min(100, Math.max(0, raw)) * 100) / 100;
}

export function computeTaxRatePctFromAmount(
  taxAmount: number,
  feePreTax: number,
  fallback = DEFAULT_TAX_RATE_PCT
): number {
  if (!Number.isFinite(feePreTax) || feePreTax <= 0) return fallback;
  const pct = (Math.max(0, taxAmount) / feePreTax) * 100;
  return Math.round(Math.min(100, Math.max(0, pct)) * 100) / 100;
}

export function computeRecordMetrics(rec: ContractRecord, selectedPeriod: string): RecordMetrics {
  const unitFeePreTax = Number(rec.feePreTax) || 0;
  const serviceQty = parseVnIntegerInput(rec.serviceQty, 1, 1);
  const feePreTax = Math.round(unitFeePreTax * serviceQty);
  const taxRatePct = resolveTaxRatePct(rec.taxRatePct, DEFAULT_TAX_RATE_PCT);
  const taxMultiplier = 1 + taxRatePct / 100;
  const equipFeePreTax = Number(rec.equipmentFee) || 0;
  const equipQty = Number(rec.equipmentQty) || 0;

  const isManualTaxAmount =
    rec.serviceTaxOverride !== undefined &&
    rec.serviceTaxOverride !== null &&
    String(rec.serviceTaxOverride).trim() !== '' &&
    Number.isFinite(Number(rec.serviceTaxOverride)) &&
    Number(rec.serviceTaxOverride) >= 0;
  const rawServiceAfterTax = Math.round(feePreTax * taxMultiplier);
  const serviceTaxAmount = isManualTaxAmount
    ? Math.max(0, Math.round(Number(rec.serviceTaxOverride)))
    : rawServiceAfterTax - feePreTax;
  const serviceAfterTax = feePreTax + serviceTaxAmount;
  const equipAfterTax = Math.round(equipFeePreTax * taxMultiplier);
  const feeAfterTax = serviceAfterTax + equipAfterTax;

  const hasInvoiceDate = Boolean(rec.invoiceDate && rec.invoiceDate.trim());
  const isPaid = Boolean(rec.paymentDate && rec.paymentDate.trim());

  const contractMonth = getYearMonth(rec.contractDate);
  const invoiceMonth = getYearMonth(rec.invoiceDate);
  const paymentMonth = getYearMonth(rec.paymentDate);

  const unitSalaryPct = hasInvoiceDate ? Number(rec.unitSalaryPct) || 0 : 0;
  const commissionPct = isPaid ? Number(rec.commissionPct) || 0 : 0;

  const rawUnitSalary = hasInvoiceDate ? Math.round(feePreTax * (unitSalaryPct / 100)) : 0;
  const rawCommission = isPaid ? Math.round(feePreTax * (commissionPct / 100)) : 0;

  let unitSalaryAmount = rawUnitSalary;
  let commissionAmount = rawCommission;
  let periodRole: RecordMetrics['periodRole'] = 'ALL';

  if (selectedPeriod && selectedPeriod !== 'ALL') {
    if (hasInvoiceDate && invoiceMonth === selectedPeriod) {
      unitSalaryAmount = rawUnitSalary;
      commissionAmount = isPaid && paymentMonth === selectedPeriod ? rawCommission : 0;
      periodRole = 'CURRENT_MONTH_CONTRACT';
    } else if (isPaid && paymentMonth === selectedPeriod) {
      unitSalaryAmount = 0;
      commissionAmount = rawCommission;
      periodRole = 'PRIOR_MONTH_PAID_NOW';
    } else {
      unitSalaryAmount = 0;
      commissionAmount = 0;
      periodRole = 'OUTSIDE';
    }
  }

  let rowClass = 'row-unbilled-unpaid';
  let cardClass = 'card-unbilled-unpaid';
  let statusLabel = 'Chưa xuất HĐ';

  if (!hasInvoiceDate && !isPaid) {
    rowClass = 'row-unbilled-unpaid';
    cardClass = 'card-unbilled-unpaid';
    statusLabel = 'Chưa xuất HĐ';
  } else if (!hasInvoiceDate && isPaid) {
    rowClass = 'row-unbilled-paid';
    cardClass = 'card-unbilled-paid';
    statusLabel = 'Chưa xuất HĐ • Đã TT';
  } else if (hasInvoiceDate && !isPaid) {
    rowClass = 'row-billed-unpaid';
    cardClass = 'card-billed-unpaid';
    statusLabel = 'Đã xuất HĐ • Chưa TT';
  } else {
    rowClass = 'row-billed-paid';
    cardClass = 'card-billed-paid';
    statusLabel = 'Đã xuất HĐ • Đã TT';
  }

  return {
    unitFeePreTax,
    serviceQty,
    feePreTax,
    taxRatePct,
    serviceTaxAmount,
    isManualTaxAmount,
    equipFeePreTax,
    equipQty,
    serviceAfterTax,
    equipAfterTax,
    feeAfterTax,
    hasInvoiceDate,
    isPaid,
    contractMonth,
    invoiceMonth,
    paymentMonth,
    unitSalaryPct,
    commissionPct,
    unitSalaryAmount,
    commissionAmount,
    netIncomeAmount: unitSalaryAmount + commissionAmount,
    periodRole,
    rowClass,
    cardClass,
    statusLabel,
  };
}

export function isPeriodLocked(
  ym: string | undefined | null,
  lockedPeriods: Record<string, boolean>
): boolean {
  return Boolean(ym && lockedPeriods && lockedPeriods[ym]);
}

export function isRecordLocked(
  rec: ContractRecord | null | undefined,
  lockedPeriods: Record<string, boolean>
): boolean {
  if (!rec) return false;
  const cMonth = getYearMonth(rec.contractDate);
  const iMonth = getYearMonth(rec.invoiceDate);
  const pMonth = getYearMonth(rec.paymentDate);
  return (
    isPeriodLocked(cMonth, lockedPeriods) ||
    isPeriodLocked(iMonth, lockedPeriods) ||
    isPeriodLocked(pMonth, lockedPeriods)
  );
}

export function buildCustomerDirectory(
  records: ContractRecord[],
  savedCustomers: SavedCustomerEntry[] = []
): CustomerDirectoryItem[] {
  const map = new Map<string, CustomerDirectoryItem>();

  savedCustomers.forEach((sc) => {
    const taxId = String(sc.taxId || '').trim();
    const customerName = String(sc.customerName || '').trim();
    if (!taxId && !customerName) return;

    const key = taxId ? `tax:${taxId.toLowerCase()}` : `name:${customerName.toLowerCase()}`;
    const existing = map.get(key);
    const scAttachments = Array.isArray(sc.attachments) ? sc.attachments : [];
    const lastDate = (sc.updatedAt || sc.createdAt || '').slice(0, 10);

    if (!existing) {
      map.set(key, {
        id: sc.id,
        taxId,
        customerName,
        customerAddress: sc.customerAddress?.trim() || undefined,
        representativeName: sc.representativeName?.trim() || undefined,
        representativeTitle: sc.representativeTitle?.trim() || undefined,
        representativeIdCard: sc.representativeIdCard?.trim() || undefined,
        representativeIdDate: sc.representativeIdDate?.trim() || undefined,
        representativeIdPlace: sc.representativeIdPlace?.trim() || undefined,
        customerPhone: sc.customerPhone?.trim() || undefined,
        customerEmail: sc.customerEmail?.trim() || undefined,
        customerWebsite: sc.customerWebsite?.trim() || undefined,
        customerBankAccount: sc.customerBankAccount?.trim() || undefined,
        customerBankName: sc.customerBankName?.trim() || undefined,
        businessLicenseNo: sc.businessLicenseNo?.trim() || undefined,
        authorizationDoc: sc.authorizationDoc?.trim() || undefined,
        customerCategory: sc.customerCategory || undefined,
        handoverContactName: sc.handoverContactName?.trim() || undefined,
        handoverContactTitle: sc.handoverContactTitle?.trim() || undefined,
        handoverContactIdCard: sc.handoverContactIdCard?.trim() || undefined,
        handoverContactIdDate: sc.handoverContactIdDate?.trim() || undefined,
        handoverContactPhone: sc.handoverContactPhone?.trim() || undefined,
        handoverContactEmail: sc.handoverContactEmail?.trim() || undefined,
        note: sc.note?.trim() || undefined,
        contractCount: 0,
        lastDate,
        lastServices: [],
        savedAttachments: scAttachments,
        fromSavedDirectory: true,
      });
    } else {
      if (sc.id && !existing.id) existing.id = sc.id;
      if (taxId && !existing.taxId) existing.taxId = taxId;
      if (customerName && !existing.customerName) existing.customerName = customerName;
      if (sc.customerAddress?.trim() && !existing.customerAddress) {
        existing.customerAddress = sc.customerAddress.trim();
      }
      if (sc.representativeName?.trim() && !existing.representativeName) {
        existing.representativeName = sc.representativeName.trim();
      }
      if (sc.representativeTitle?.trim() && !existing.representativeTitle) {
        existing.representativeTitle = sc.representativeTitle.trim();
      }
      if (sc.representativeIdCard?.trim() && !existing.representativeIdCard) {
        existing.representativeIdCard = sc.representativeIdCard.trim();
      }
      if (sc.representativeIdDate?.trim() && !existing.representativeIdDate) {
        existing.representativeIdDate = sc.representativeIdDate.trim();
      }
      if (sc.representativeIdPlace?.trim() && !existing.representativeIdPlace) {
        existing.representativeIdPlace = sc.representativeIdPlace.trim();
      }
      if (sc.customerPhone?.trim() && !existing.customerPhone) {
        existing.customerPhone = sc.customerPhone.trim();
      }
      if (sc.customerEmail?.trim() && !existing.customerEmail) {
        existing.customerEmail = sc.customerEmail.trim();
      }
      if (sc.customerWebsite?.trim() && !existing.customerWebsite) {
        existing.customerWebsite = sc.customerWebsite.trim();
      }
      if (sc.customerBankAccount?.trim() && !existing.customerBankAccount) {
        existing.customerBankAccount = sc.customerBankAccount.trim();
      }
      if (sc.customerBankName?.trim() && !existing.customerBankName) {
        existing.customerBankName = sc.customerBankName.trim();
      }
      if (sc.businessLicenseNo?.trim() && !existing.businessLicenseNo) {
        existing.businessLicenseNo = sc.businessLicenseNo.trim();
      }
      if (sc.authorizationDoc?.trim() && !existing.authorizationDoc) {
        existing.authorizationDoc = sc.authorizationDoc.trim();
      }
      if (sc.customerCategory && !existing.customerCategory) {
        existing.customerCategory = sc.customerCategory;
      }
      if (sc.handoverContactName?.trim() && !existing.handoverContactName) {
        existing.handoverContactName = sc.handoverContactName.trim();
      }
      if (sc.handoverContactTitle?.trim() && !existing.handoverContactTitle) {
        existing.handoverContactTitle = sc.handoverContactTitle.trim();
      }
      if (sc.handoverContactIdCard?.trim() && !existing.handoverContactIdCard) {
        existing.handoverContactIdCard = sc.handoverContactIdCard.trim();
      }
      if (sc.handoverContactIdDate?.trim() && !existing.handoverContactIdDate) {
        existing.handoverContactIdDate = sc.handoverContactIdDate.trim();
      }
      if (sc.handoverContactPhone?.trim() && !existing.handoverContactPhone) {
        existing.handoverContactPhone = sc.handoverContactPhone.trim();
      }
      if (sc.handoverContactEmail?.trim() && !existing.handoverContactEmail) {
        existing.handoverContactEmail = sc.handoverContactEmail.trim();
      }
      if (sc.note?.trim() && !existing.note) {
        existing.note = sc.note.trim();
      }
      if (scAttachments.length > 0) {
        const merged = [...(existing.savedAttachments || [])];
        scAttachments.forEach((att) => {
          if (!merged.some((m) => m.id === att.id)) merged.push(att);
        });
        existing.savedAttachments = merged;
      }
      existing.fromSavedDirectory = true;
    }
  });

  records.forEach((r) => {
    const taxId = String(r.taxId || '').trim();
    const customerName = String(r.customerName || '').trim();
    if (!taxId && !customerName) return;

    const key = taxId ? `tax:${taxId.toLowerCase()}` : `name:${customerName.toLowerCase()}`;
    const existing = map.get(key);
    const svcs = parseRecordServices(r);

    if (!existing) {
      map.set(key, {
        taxId,
        customerName,
        customerAddress: r.customerAddress?.trim() || undefined,
        representativeName: r.representativeName?.trim() || undefined,
        representativeTitle: r.representativeTitle?.trim() || undefined,
        representativeIdCard: r.representativeIdCard?.trim() || undefined,
        representativeIdDate: r.representativeIdDate?.trim() || undefined,
        representativeIdPlace: r.representativeIdPlace?.trim() || undefined,
        customerPhone: r.customerPhone?.trim() || undefined,
        customerEmail: r.customerEmail?.trim() || undefined,
        customerWebsite: r.customerWebsite?.trim() || undefined,
        customerBankAccount: r.customerBankAccount?.trim() || undefined,
        customerBankName: r.customerBankName?.trim() || undefined,
        businessLicenseNo: r.businessLicenseNo?.trim() || undefined,
        authorizationDoc: r.authorizationDoc?.trim() || undefined,
        customerCategory: r.customerCategory || undefined,
        handoverContactName: r.handoverContactName?.trim() || undefined,
        handoverContactTitle: r.handoverContactTitle?.trim() || undefined,
        handoverContactIdCard: r.handoverContactIdCard?.trim() || undefined,
        handoverContactIdDate: r.handoverContactIdDate?.trim() || undefined,
        handoverContactPhone: r.handoverContactPhone?.trim() || undefined,
        handoverContactEmail: r.handoverContactEmail?.trim() || undefined,
        contractCount: 1,
        lastDate: r.contractDate || '',
        lastServices: svcs,
      });
    } else {
      existing.contractCount += 1;
      if (taxId && !existing.taxId) existing.taxId = taxId;
      if (customerName && (!existing.customerName || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerName = customerName;
      }
      if (r.customerAddress?.trim() && (!existing.customerAddress || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerAddress = r.customerAddress.trim();
      }
      if (r.representativeName?.trim() && (!existing.representativeName || (r.contractDate || '') >= existing.lastDate)) {
        existing.representativeName = r.representativeName.trim();
      }
      if (r.representativeTitle?.trim() && (!existing.representativeTitle || (r.contractDate || '') >= existing.lastDate)) {
        existing.representativeTitle = r.representativeTitle.trim();
      }
      if (r.representativeIdCard?.trim() && (!existing.representativeIdCard || (r.contractDate || '') >= existing.lastDate)) {
        existing.representativeIdCard = r.representativeIdCard.trim();
      }
      if (r.representativeIdDate?.trim() && (!existing.representativeIdDate || (r.contractDate || '') >= existing.lastDate)) {
        existing.representativeIdDate = r.representativeIdDate.trim();
      }
      if (r.representativeIdPlace?.trim() && (!existing.representativeIdPlace || (r.contractDate || '') >= existing.lastDate)) {
        existing.representativeIdPlace = r.representativeIdPlace.trim();
      }
      if (r.customerPhone?.trim() && (!existing.customerPhone || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerPhone = r.customerPhone.trim();
      }
      if (r.customerEmail?.trim() && (!existing.customerEmail || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerEmail = r.customerEmail.trim();
      }
      if (r.customerWebsite?.trim() && (!existing.customerWebsite || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerWebsite = r.customerWebsite.trim();
      }
      if (r.customerBankAccount?.trim() && (!existing.customerBankAccount || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerBankAccount = r.customerBankAccount.trim();
      }
      if (r.customerBankName?.trim() && (!existing.customerBankName || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerBankName = r.customerBankName.trim();
      }
      if (r.businessLicenseNo?.trim() && (!existing.businessLicenseNo || (r.contractDate || '') >= existing.lastDate)) {
        existing.businessLicenseNo = r.businessLicenseNo.trim();
      }
      if (r.authorizationDoc?.trim() && (!existing.authorizationDoc || (r.contractDate || '') >= existing.lastDate)) {
        existing.authorizationDoc = r.authorizationDoc.trim();
      }
      if (r.customerCategory && (!existing.customerCategory || (r.contractDate || '') >= existing.lastDate)) {
        existing.customerCategory = r.customerCategory;
      }
      if (r.handoverContactName?.trim() && (!existing.handoverContactName || (r.contractDate || '') >= existing.lastDate)) {
        existing.handoverContactName = r.handoverContactName.trim();
      }
      if (r.handoverContactTitle?.trim() && (!existing.handoverContactTitle || (r.contractDate || '') >= existing.lastDate)) {
        existing.handoverContactTitle = r.handoverContactTitle.trim();
      }
      if (r.handoverContactIdCard?.trim() && (!existing.handoverContactIdCard || (r.contractDate || '') >= existing.lastDate)) {
        existing.handoverContactIdCard = r.handoverContactIdCard.trim();
      }
      if (r.handoverContactIdDate?.trim() && (!existing.handoverContactIdDate || (r.contractDate || '') >= existing.lastDate)) {
        existing.handoverContactIdDate = r.handoverContactIdDate.trim();
      }
      if (r.handoverContactPhone?.trim() && (!existing.handoverContactPhone || (r.contractDate || '') >= existing.lastDate)) {
        existing.handoverContactPhone = r.handoverContactPhone.trim();
      }
      if (r.handoverContactEmail?.trim() && (!existing.handoverContactEmail || (r.contractDate || '') >= existing.lastDate)) {
        existing.handoverContactEmail = r.handoverContactEmail.trim();
      }
      if ((r.contractDate || '') >= existing.lastDate) {
        existing.lastDate = r.contractDate || '';
        existing.lastServices = svcs;
      }
    }
  });
  return Array.from(map.values()).sort((a, b) => (b.lastDate || '').localeCompare(a.lastDate || ''));
}

export function formatOnlineDuration(sessionStartedAt?: string): string {
  if (!sessionStartedAt) return '';
  const startMs = new Date(sessionStartedAt).getTime();
  if (Number.isNaN(startMs)) return '';
  const diffMins = Math.max(1, Math.floor((Date.now() - startMs) / 60000));
  if (diffMins < 60) return `${diffMins} phút`;
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return `${hrs}g ${mins}p`;
}

export function formatRemainingRestoreTime(deletedAt?: string | null): string {
  if (!deletedAt) return '—';
  const remMs = DELETED_USER_TTL_MS - (Date.now() - new Date(deletedAt).getTime());
  if (remMs <= 0) return 'Sắp xóa';
  const hrs = Math.floor(remMs / 3600000);
  const mins = Math.floor((remMs % 3600000) / 60000);
  return `Còn ${hrs}g ${mins}p`;
}

export function formatDateTimeVN(isoStr?: string | null): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return String(isoStr);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

export function buildDefaultServiceContractCode(primaryService?: string): string {
  const raw = String(primaryService || '').trim();
  if (!raw) return 'VNPT';
  const low = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');

  if (low.includes('smartca')) return 'VNPT SMARTCA';
  if (low.includes('vnpt-ca') || low.includes('vnpt ca') || low.includes('chu ky so')) {
    return 'VNPT CA';
  }
  if (low.includes('bien lai')) return 'BLDT';
  if (low.includes('hoc ba')) return 'HBDT';
  if (low.includes('econtract') || low.includes('hop dong dien tu')) return 'ECONTRACT';
  if (low.includes('invoice') || low.includes('hoa don')) return 'VNPT HDDT';
  if (low.includes('bhxh') || low.includes('bao hiem xa hoi')) return 'VNPT BHXH';
  if (low.includes('hkd') || low.includes('ho kinh doanh')) return 'VNPT HKD';
  if (low.includes('vnedu')) return 'VNEDU';
  if (low.includes('vneid')) return 'VNPT VNEID';
  if (low.includes('pos')) return 'VNPT POS';
  if (low.includes('his') || low.includes('y te')) return 'VNPT HIS';
  if (low.includes('fibervnn') || low.includes('internet') || low.includes('truyen so lieu')) {
    return 'FIBERVNN';
  }
  if (low.includes('cloud') || low.includes('vps') || low.includes('hosting')) {
    return 'VNPT CLOUD';
  }

  // Strip parenthetical hints if main title already has multiple words
  const primaryPart = raw.replace(/\([^)]*\)/g, ' ').trim() || raw;
  const clean = primaryPart
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();

  if (!clean) return 'VNPT';
  const words = clean.split(' ').filter(Boolean);
  const meaningfulWords = words.filter(
    (w, idx) =>
      !(idx === 0 && w === 'VNPT' && words.length >= 3) &&
      w !== 'DICH' &&
      w !== 'VU' &&
      w !== 'PHAN' &&
      w !== 'MEM'
  );
  const targetWords = meaningfulWords.length > 0 ? meaningfulWords : words;
  const joined = targetWords.join(' ');

  // If the service name is long (> 12 chars or >= 3 words), compress to initials (e.g. BIEN LAI DIEN TU -> BLDT)
  if (joined.length > 12 || targetWords.length >= 3) {
    const initials = targetWords
      .map((w) => w[0])
      .join('')
      .slice(0, 8);
    if (initials.length >= 2) return initials;
  }

  return joined.slice(0, 14) || 'VNPT';
}

function normalizeServiceToken(svc: string): string {
  return String(svc || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/\s+/g, ' ');
}

export function suggestNextContractNumber(
  selectedServices: string[],
  docDateISO: string,
  allRecords: ContractRecord[],
  generatedContracts: Array<{ serviceName?: string; contractNumber?: string }> = []
): string {
  const dateMatch = String(docDateISO || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const now = new Date();
  const yy = dateMatch ? dateMatch[1].slice(-2) : String(now.getFullYear()).slice(-2);
  const mm = dateMatch ? dateMatch[2] : String(now.getMonth() + 1).padStart(2, '0');
  const dd = dateMatch ? dateMatch[3] : String(now.getDate()).padStart(2, '0');
  const yymmdd = `${yy}${mm}${dd}`;

  const cleanSelected = selectedServices.map((s) => s.trim()).filter(Boolean);
  const targetTokens = new Set(cleanSelected.map(normalizeServiceToken));

  const candidates: Array<{ services: string[]; contractNumber: string }> = [];
  allRecords.forEach((rec) => {
    const num = String(rec.contractNumber || '').trim();
    if (!num) return;
    candidates.push({ services: parseRecordServices(rec), contractNumber: num });
  });
  generatedContracts.forEach((gc) => {
    const num = String(gc.contractNumber || '').trim();
    if (!num) return;
    const svcs = String(gc.serviceName || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    candidates.push({ services: svcs, contractNumber: num });
  });

  const matchingCandidates =
    targetTokens.size === 0
      ? candidates
      : candidates.filter((cand) =>
          cand.services.some((s) => targetTokens.has(normalizeServiceToken(s)))
        );

  let maxSeq = 0;
  let chosenSep = '-';
  let chosenWidth = 2;
  let chosenSuffix = '';
  let foundPattern = false;

  for (const item of matchingCandidates) {
    const raw = item.contractNumber;
    const fullMatch = raw.match(/^(\d{6})([-_/])(\d+)([A-Za-z]*)(\/.*)$/);
    if (fullMatch) {
      const seqNum = parseInt(fullMatch[3], 10);
      if (Number.isFinite(seqNum) && seqNum >= maxSeq) {
        maxSeq = seqNum;
        chosenSep = fullMatch[2] || '-';
        chosenWidth = Math.max(2, fullMatch[3].length);
        chosenSuffix = fullMatch[5];
        foundPattern = true;
      }
      continue;
    }

    const partialMatch = raw.match(/^(\d{4,6})([-_/])(\d+)(.*)$/);
    if (partialMatch) {
      const seqNum = parseInt(partialMatch[3], 10);
      if (Number.isFinite(seqNum) && seqNum >= maxSeq) {
        maxSeq = seqNum;
        chosenSep = partialMatch[2] || '-';
        chosenWidth = Math.max(2, partialMatch[3].length);
        chosenSuffix = partialMatch[4] || '';
        foundPattern = true;
      }
      continue;
    }

    const seqOnlyMatch = raw.match(/^(\d+)([A-Za-z]*)(\/.*)$/);
    if (seqOnlyMatch) {
      const seqNum = parseInt(seqOnlyMatch[1], 10);
      if (Number.isFinite(seqNum) && seqNum >= maxSeq) {
        maxSeq = seqNum;
        chosenSep = '-';
        chosenWidth = Math.max(2, seqOnlyMatch[1].length);
        chosenSuffix = seqOnlyMatch[3];
        foundPattern = true;
      }
    }
  }

  if (foundPattern) {
    const nextSeq = String(maxSeq + 1).padStart(chosenWidth, '0');
    let finalSuffix = chosenSuffix;
    const hdTailMatch = finalSuffix.match(/^(\/.*\/\s*HD\s+)(.+)$/i);
    if (hdTailMatch) {
      const tail = hdTailMatch[2].trim();
      const tailWords = tail.split(/\s+/).filter(Boolean);
      if (tail.length > 14 && tailWords.length >= 3) {
        finalSuffix = `${hdTailMatch[1]}${buildDefaultServiceContractCode(cleanSelected[0] || tail)}`;
      }
    }
    return `${yymmdd}${chosenSep}${nextSeq}${finalSuffix}`;
  }

  const serviceCode = buildDefaultServiceContractCode(cleanSelected[0]);
  return `${yymmdd}-01/VNPT VNP-CTO-NNM/HD ${serviceCode}`;
}
