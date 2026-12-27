import PizZip from 'pizzip';
import { ContractAttachment, ContractRecord, UserProfile } from '../types';
import { formatDateVN, getTodayISODate, parseRecordServices, parseVNDateInputToISO } from './formatters';
import { isVnptCaServicesList } from './tokenInventory';

export const ONEBSS_EXTENSION_VERSION = '4.0.0';
export const ONEBSS_CLIPBOARD_PREFIX = 'VNPT_ONEBSS_JSON::';
export const ONEBSS_DRAFT_CLIPBOARD_PREFIX = 'VNPT_ONEBSS_DRAFT_JSON::';

export interface OneBssDefaultsConfig {
  caHostUnit: string;
  requestType: string;
  marketingChannel: string;
  caKeyGenMode: string;
  paymentMethod: string;
  paymentCollectionType: string;
  nationality: string;
  ethnicity: string;
}

export const DEFAULT_ONEBSS_CONFIG: OneBssDefaultsConfig = {
  caHostUnit: 'VNPT-CTO',
  requestType: 'Đặt mới DVCNTT toàn trình',
  marketingChannel: 'Hoàn tất thủ tục',
  caKeyGenMode: 'Khách hàng tự sinh cặp khóa',
  paymentMethod: 'Tại địa chỉ thanh toán (Có thu phí)',
  paymentCollectionType: 'Tính trọn gói theo hóa đơn',
  nationality: 'Việt Nam',
  ethnicity: 'Dân tộc Kinh',
};

export interface OneBssExtensionContractPayload {
  recordId: string;
  sentAt: string;

  // --- Shared / F2 Thông tin khách hàng ---
  contractNumber: string;
  contractDate: string; // dd/mm/yyyy
  onebssCustomerCode: string;
  onebssTransactionCode: string;
  customerCategoryLabel: string;
  customerName: string;
  customerAddress: string;
  docTypeLabel: string;
  docNumber: string;
  representativeIdCard: string;
  representativeIdDate: string;
  representativeIdPlace: string;
  birthOrFoundDate: string;
  representativeName: string;
  representativeTitle: string;
  representativeAddress: string;
  customerPhone: string;
  customerEmail: string;
  customerBankName: string;
  customerBankAccount: string;
  taxId: string;
  marketingChannel: string;
  nationality: string;
  ethnicity: string;
  note: string;

  // --- F2 Thông tin thanh toán ---
  paymentCode: string;
  paymentName: string;
  paymentAddress: string;
  paymentMethod: string;
  paymentCollectionType: string;
  paymentAccountHolder: string;
  paymentPhone: string;
  paymentEmail: string;

  // --- F3 Thông tin thuê bao (Cột trái) ---
  onebssServiceGroup: string;
  onebssServiceType: string;
  requestType: string;
  service: string;
  packageName: string;
  cycleMonths: string;
  feePreTax: string;
  equipmentFee: string;
  subscriberName: string;
  subscriberAddress: string;

  // --- F3 Chi tiết VNPT CA / DVCNTT (Cột phải) ---
  subscriberCode: string;
  appendixCode: string;
  serviceSerial: string;
  caHostUnit: string;
  caCertType: string;
  contactPhone: string;
  contactEmail: string;
  serviceAccount: string;
  budgetCode: string;
  caWard: string;
  caProvince: string;
  caOrgUnit: string;
  caOrgName: string;
  caKeyGenMode: string;
}

export interface OneBssCapturedCodes {
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  paymentCode?: string;
  subscriberCode?: string;
  serviceSerial?: string;
  sourceUrl?: string;
  capturedAt?: string;
}

export interface OneBssCapturedProof {
  dataUrl: string;
  sizeBytes: number;
  width: number;
  height: number;
  fileName: string;
  trigger: 'save' | 'payment' | 'manual';
  capturedAt: string;
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  paymentCode?: string;
  subscriberCode?: string;
  taxId?: string;
  customerName?: string;
}

export interface OneBssPaymentSyncPayload {
  syncedAt: string;
  sourceUrl?: string;
  trigger: 'payment_click' | 'manual';
  totalMoney?: string;
  totalAmountNum?: number;
  invoiceNo?: string;
  paymentDate?: string; // dd/mm/yyyy or YYYY-MM-DD
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  paymentCode?: string;
  subscriberCode?: string;
  taxId?: string;
  customerName?: string;
  proof?: OneBssCapturedProof | null;
}

/**
 * Full F2 + F3 customer/subscriber/contract draft automatically recorded
 * by the Chrome/Edge Extension while the user enters data on OneBSS.
 */
export interface OneBssRecordedDraft {
  recordedAt: string;
  sourceUrl?: string;
  f2CapturedKeys?: string[];
  f3CapturedKeys?: string[];
  autoTriggeredBySave?: boolean;
  proof?: OneBssCapturedProof | null;

  // F2 Customer & Payment
  onebssTransactionCode?: string;
  contractNumber?: string;
  onebssCustomerCode?: string;
  contractDate?: string; // dd/mm/yyyy
  customerCategoryLabel?: string;
  customerName?: string;
  customerAddress?: string;
  docTypeLabel?: string;
  docNumber?: string;
  representativeIdDate?: string; // dd/mm/yyyy
  representativeIdPlace?: string;
  birthOrFoundDate?: string;
  representativeName?: string;
  representativeTitle?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerBankName?: string;
  customerBankAccount?: string;
  taxId?: string;
  paymentCode?: string;
  paymentName?: string;
  paymentAddress?: string;
  note?: string;
  totalMoney?: string;

  // F3 Subscriber & VNPT CA
  onebssServiceGroup?: string;
  onebssServiceType?: string;
  requestType?: string;
  cycleMonths?: string;
  subscriberName?: string;
  subscriberAddress?: string;
  subscriberCode?: string;
  appendixCode?: string;
  serviceSerial?: string;
  caHostUnit?: string;
  caCertType?: string;
  packageName?: string;
  contactPhone?: string;
  contactEmail?: string;
  serviceAccount?: string;
  caWard?: string;
  caProvince?: string;
  caOrgUnit?: string;
  caOrgName?: string;
}

export interface OneBssDraftPrefillPayload {
  displayName?: string;
  sourceBadge?: string;
  contractDate?: string;
  contractNumber?: string;
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  paymentCode?: string;
  subscriberCode?: string;
  taxId?: string;
  customerName?: string;
  customerAddress?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  registrationType?: 'NEW' | 'RENEW';
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  services?: string[];
  packageName?: string;
  cycleMonths?: number;
  feePreTax?: number;
  equipmentQty?: number;
  serviceSerial?: string;
  serviceAccount?: string;
  note?: string;
}

export function parseVietnameseAddressParts(address: string): {
  ward: string;
  province: string;
} {
  const clean = (address || '').trim();
  if (!clean) return { ward: '', province: '' };

  const segments = clean
    .split(/[,;\-–]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  let ward = '';
  let province = '';

  for (const seg of segments) {
    if (!ward && /^(?:phường|phuong|p\.|xã|xa|x\.|thị\s*trấn|thi\s*tran|tt\.)\s*/i.test(seg)) {
      ward = seg
        .replace(/^p\.\s*/i, 'Phường ')
        .replace(/^x\.\s*/i, 'Xã ')
        .replace(/^tt\.\s*/i, 'Thị trấn ');
    }
  }

  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const seg = segments[i];
    if (/^(?:việt\s*nam|viet\s*nam|vn)$/i.test(seg)) continue;
    if (/^(?:tỉnh|tinh|thành\s*phố|thanh\s*pho|tp\.?)\s+/i.test(seg)) {
      province = seg
        .replace(/^(?:tỉnh|tinh|thành\s*phố|thanh\s*pho|tp\.?)\s+/i, '')
        .trim()
        .toUpperCase();
      break;
    }
    if (!province) {
      province = seg.replace(/^(?:tp\.?)\s*/i, '').trim().toUpperCase();
    }
  }

  return { ward, province };
}

export function inferOneBssServiceMapping(services: string[]): {
  serviceGroup: string;
  serviceType: string;
} {
  const joined = services.join(' ').toLowerCase();
  if (/smart[\s-]*ca/.test(joined)) {
    return { serviceGroup: 'An toàn bảo mật thông tin', serviceType: 'VNPT SmartCA' };
  }
  if (/vnpt[\s-]*ca|chữ\s*ký\s*số|chu\s*ky\s*so/.test(joined)) {
    return { serviceGroup: 'An toàn bảo mật thông tin', serviceType: 'VNPT CA' };
  }
  if (/invoice|hóa\s*đơn|hoa\s*don/.test(joined)) {
    return { serviceGroup: 'Dịch vụ CNTT', serviceType: 'VNPT Invoice' };
  }
  if (/bhxh|bảo\s*hiểm|bao\s*hiem/.test(joined)) {
    return { serviceGroup: 'Dịch vụ CNTT', serviceType: 'VNPT BHXH' };
  }
  if (/econtract|hợp\s*đồng\s*điện\s*tử/.test(joined)) {
    return { serviceGroup: 'Dịch vụ CNTT', serviceType: 'VNPT eContract' };
  }
  if (/hkd|hộ\s*kinh\s*doanh/.test(joined)) {
    return { serviceGroup: 'Dịch vụ CNTT', serviceType: 'VNPT HKD' };
  }
  if (/his|y\s*tế/.test(joined)) {
    return { serviceGroup: 'Dịch vụ CNTT', serviceType: 'VNPT HIS' };
  }
  if (/edu|giáo\s*dục/.test(joined)) {
    return { serviceGroup: 'Dịch vụ CNTT', serviceType: 'VNPT Edu' };
  }
  if (/fiber|internet|truyền\s*số\s*liệu/.test(joined)) {
    return { serviceGroup: 'Băng rộng cố định', serviceType: 'FiberVNN' };
  }
  return {
    serviceGroup: 'Dịch vụ CNTT',
    serviceType: services[0] || '',
  };
}

/**
 * Reverse-maps OneBSS F3 Loại hình / Dịch vụ dropdown text back to this app's configured services catalog.
 */
export function resolveAppServicesFromOneBssDraft(
  draft: OneBssRecordedDraft,
  availableServices: string[]
): string[] {
  const rawType = (draft.onebssServiceType || '').trim().toLowerCase();
  const rawGroup = (draft.onebssServiceGroup || '').trim().toLowerCase();
  const combined = `${rawType} ${rawGroup} ${(draft.packageName || '').toLowerCase()}`.trim();

  const pickByRegex = (regex: RegExp) =>
    availableServices.find((s) => regex.test(s.toLowerCase()));

  if (/smart[\s-]*ca/.test(combined)) {
    const m = pickByRegex(/smart[\s-]*ca/);
    if (m) return [m];
  }
  if (/vnpt[\s-]*ca|chữ\s*ký\s*số|chu\s*ky\s*so|pki|token/.test(combined)) {
    const m = availableServices.find(
      (s) => !/smart[\s-]*ca/i.test(s) && /vnpt[\s-]*ca|chữ\s*ký\s*số/i.test(s)
    );
    if (m) return [m];
  }
  if (/invoice|hóa\s*đơn|hoa\s*don/.test(combined)) {
    const m = pickByRegex(/invoice|hóa\s*đơn/);
    if (m) return [m];
  }
  if (/bhxh|bảo\s*hiểm|bao\s*hiem/.test(combined)) {
    const m = pickByRegex(/bhxh|bảo\s*hiểm/);
    if (m) return [m];
  }
  if (/econtract|hợp\s*đồng\s*điện\s*tử/.test(combined)) {
    const m = pickByRegex(/econtract|hợp\s*đồng/);
    if (m) return [m];
  }
  if (/hkd|hộ\s*kinh\s*doanh/.test(combined)) {
    const m = pickByRegex(/hkd|hộ\s*kinh\s*doanh/);
    if (m) return [m];
  }
  if (/his|y\s*tế/.test(combined)) {
    const m = pickByRegex(/his|y\s*tế/);
    if (m) return [m];
  }
  if (/edu|giáo\s*dục/.test(combined)) {
    const m = pickByRegex(/edu|giáo\s*dục/);
    if (m) return [m];
  }
  if (/fiber|internet|ftth|truyền\s*số\s*liệu/.test(combined)) {
    const m = pickByRegex(/fiber|internet/);
    if (m) return [m];
  }
  if (/cloud|vps|hosting/.test(combined)) {
    const m = pickByRegex(/cloud|vps|hosting/);
    if (m) return [m];
  }

  if (draft.onebssServiceType?.trim()) {
    return [draft.onebssServiceType.trim()];
  }
  return availableServices.length > 0 ? [availableServices[0]] : [];
}

function parseMoneyString(raw?: string): number {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return 0;
  const n = Number(digits);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseCycleFromDraft(draft: OneBssRecordedDraft): number {
  const direct = Math.round(Number(String(draft.cycleMonths || '').replace(/[^\d]/g, '')));
  if (Number.isFinite(direct) && direct > 0) return direct;
  const pkg = (draft.packageName || '').toLowerCase();
  const yearMatch = pkg.match(/(\d+)\s*(?:năm|nam)/);
  if (yearMatch) return Number(yearMatch[1]) * 12;
  const monthMatch = pkg.match(/(\d+)\s*(?:tháng|thang)/);
  if (monthMatch) return Number(monthMatch[1]);
  return 12;
}

/**
 * Converts a recorded OneBSS F2+F3 draft into a complete RecordModal DraftConversionPrefill.
 */
export function convertOneBssRecordedDraftToPrefill(
  draft: OneBssRecordedDraft,
  availableServices: string[]
): OneBssDraftPrefillPayload {
  const matchedServices = resolveAppServicesFromOneBssDraft(draft, availableServices);
  const customerName = (
    draft.customerName ||
    draft.paymentName ||
    draft.subscriberName ||
    draft.caOrgName ||
    ''
  ).trim();

  const addressPartsFallback = [draft.caWard, draft.caProvince].filter(Boolean).join(', ');
  const customerAddress = (
    draft.customerAddress ||
    draft.paymentAddress ||
    draft.subscriberAddress ||
    addressPartsFallback
  ).trim();

  const contractDateISO =
    (draft.contractDate && parseVNDateInputToISO(draft.contractDate)) || getTodayISODate();
  const repIdDateISO =
    (draft.representativeIdDate && parseVNDateInputToISO(draft.representativeIdDate)) || '';

  const docTypeLower = (draft.docTypeLabel || '').toLowerCase();
  const docNum = (draft.docNumber || '').trim();
  const isBusinessDoc = /kinh\s*doanh|đkkd|dkkd|gpkd|doanh\s*nghiệp/i.test(docTypeLower);

  const certTypeLower = (draft.caCertType || '').toLowerCase();
  const catLower = (draft.customerCategoryLabel || '').toLowerCase();
  let customerCategory: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL' = 'ORG';
  if (/cá\s*nhân\s*thuộc\s*tổ\s*chức|ca\s*nhan\s*thuoc\s*to\s*chuc/.test(certTypeLower)) {
    customerCategory = 'INDIVIDUAL_IN_ORG';
  } else if (/cá\s*nhân|ca\s*nhan/.test(certTypeLower) || (/cá\s*nhân|ca\s*nhan/.test(catLower) && !/doanh\s*nghiệp|tổ\s*chức|hộ\s*kinh\s*doanh/.test(catLower))) {
    customerCategory = 'INDIVIDUAL';
  } else {
    customerCategory = 'ORG';
  }

  const reqLower = (draft.requestType || '').toLowerCase();
  const registrationType: 'NEW' | 'RENEW' = /gia\s*hạn|gia\s*han|nâng\s*cấp/.test(reqLower)
    ? 'RENEW'
    : 'NEW';

  const primaryPhone = (draft.customerPhone || draft.contactPhone || '').trim();
  const primaryEmail = (draft.customerEmail || draft.contactEmail || '').trim();
  const isVnptCa = isVnptCaServicesList(matchedServices);
  const equipmentQty = isVnptCa && registrationType === 'NEW' ? 1 : 0;
  const parsedTotalMoney = parseMoneyString(draft.totalMoney);

  return {
    displayName: customerName || draft.taxId || 'Hồ sơ OneBSS',
    sourceBadge: 'OneBSS (F2 + F3)',
    contractDate: contractDateISO,
    contractNumber: (draft.contractNumber || draft.appendixCode || '').trim(),
    onebssTransactionCode: (draft.onebssTransactionCode || '').trim(),
    onebssCustomerCode: (draft.onebssCustomerCode || '').trim(),
    paymentCode: (draft.paymentCode || '').trim(),
    subscriberCode: (draft.subscriberCode || '').trim(),
    taxId: (draft.taxId || '').trim(),
    customerName,
    customerAddress,
    representativeName: (draft.representativeName || '').trim(),
    representativeTitle: (draft.representativeTitle || '').trim(),
    representativeIdCard: isBusinessDoc ? '' : docNum,
    representativeIdDate: repIdDateISO,
    representativeIdPlace: (draft.representativeIdPlace || '').trim(),
    customerPhone: primaryPhone,
    customerEmail: primaryEmail,
    customerBankAccount: (draft.customerBankAccount || '').trim(),
    customerBankName: (draft.customerBankName || '').trim(),
    businessLicenseNo: isBusinessDoc ? docNum : '',
    customerCategory,
    registrationType,
    handoverContactPhone: (draft.contactPhone || primaryPhone).trim(),
    handoverContactEmail: (draft.contactEmail || primaryEmail).trim(),
    services: matchedServices,
    packageName: (draft.packageName || '').trim(),
    cycleMonths: parseCycleFromDraft(draft),
    feePreTax: parsedTotalMoney > 0 ? parsedTotalMoney : 0,
    equipmentQty,
    serviceSerial: (draft.serviceSerial || '').trim(),
    serviceAccount: (draft.serviceAccount || '').trim(),
    note: (draft.note || '').trim(),
  };
}

/**
 * Builds a ready-to-save ContractRecord directly from a recorded OneBSS F2+F3 draft
 * (for 1-click "Tạo việc & Xuất Hợp đồng Word (.docx) ngay").
 */
export function buildContractRecordFromOneBssDraft(
  draft: OneBssRecordedDraft,
  availableServices: string[],
  defaultDocStatus = 'Đủ hồ sơ'
): ContractRecord {
  const prefill = convertOneBssRecordedDraftToPrefill(draft, availableServices);
  const servicesList =
    prefill.services && prefill.services.length > 0
      ? prefill.services
      : availableServices.length > 0
        ? [availableServices[0]]
        : ['VNPT-CA (Chữ ký số)'];

  const proofAttachment = draft.proof ? convertOneBssProofToAttachment(draft.proof) : null;

  return {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    contractDate: prefill.contractDate || getTodayISODate(),
    docStatus: defaultDocStatus,
    paymentCode: prefill.paymentCode || '',
    subscriberCode: prefill.subscriberCode || '',
    services: servicesList,
    service: servicesList.join(', '),
    taxId: prefill.taxId || '',
    customerName: prefill.customerName || 'Khách hàng OneBSS',
    customerAddress: prefill.customerAddress || undefined,
    representativeName: prefill.representativeName || undefined,
    representativeTitle: prefill.representativeTitle || undefined,
    representativeIdCard: prefill.representativeIdCard || undefined,
    representativeIdDate: prefill.representativeIdDate || undefined,
    representativeIdPlace: prefill.representativeIdPlace || undefined,
    customerPhone: prefill.customerPhone || undefined,
    customerEmail: prefill.customerEmail || undefined,
    customerBankAccount: prefill.customerBankAccount || undefined,
    customerBankName: prefill.customerBankName || undefined,
    businessLicenseNo: prefill.businessLicenseNo || undefined,
    contractNumber: prefill.contractNumber || undefined,
    customerCategory: prefill.customerCategory || 'ORG',
    registrationType: prefill.registrationType || 'NEW',
    handoverContactPhone: prefill.handoverContactPhone || undefined,
    handoverContactEmail: prefill.handoverContactEmail || undefined,
    cycleMonths: prefill.cycleMonths ?? 12,
    serviceQty: 1,
    packageName: prefill.packageName || '',
    feePreTax: prefill.feePreTax || 0,
    equipmentFee: 0,
    equipmentQty: prefill.equipmentQty || 0,
    invoiceDate: '',
    invoiceNo: '',
    paymentDate: '',
    unitSalaryPct: 10,
    commissionPct: 0,
    note: prefill.note || 'Tạo tự động từ dữ liệu ghi nhớ OneBSS (F2 + F3)',
    serviceSerial: prefill.serviceSerial || undefined,
    serviceAccount: prefill.serviceAccount || undefined,
    onebssTransactionCode: prefill.onebssTransactionCode || undefined,
    onebssCustomerCode: prefill.onebssCustomerCode || undefined,
    ...(proofAttachment ? { attachments: [proofAttachment] } : {}),
    updatedAt: new Date().toISOString(),
  };
}

export function convertOneBssProofToAttachment(proof: OneBssCapturedProof): ContractAttachment {
  return {
    id: `att_onebss_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'image',
    name: proof.fileName || `OneBSS_${proof.trigger === 'payment' ? 'ThanhToan' : 'BangChung'}.jpg`,
    url: proof.dataUrl,
    category: proof.trigger === 'payment' ? 'UNC' : 'Hồ sơ / ĐKKD',
    sizeBytes: proof.sizeBytes,
    addedAt: proof.capturedAt || new Date().toISOString(),
  };
}

export function findBestMatchingRecordForOneBss(
  records: ContractRecord[],
  hints?: {
    onebssTransactionCode?: string;
    onebssCustomerCode?: string;
    paymentCode?: string;
    subscriberCode?: string;
    taxId?: string;
    customerName?: string;
  } | null
): ContractRecord | null {
  if (!hints || records.length === 0) return null;
  const normVal = (s?: string) => (s || '').trim().toLowerCase();
  const gd = normVal(hints.onebssTransactionCode);
  const tb = normVal(hints.subscriberCode);
  const tt = normVal(hints.paymentCode);
  const kh = normVal(hints.onebssCustomerCode);
  const mst = normVal(hints.taxId).replace(/[^0-9-]/g, '');
  const name = normVal(hints.customerName);

  const sorted = [...records].sort((a, b) =>
    (b.updatedAt || b.contractDate || '').localeCompare(a.updatedAt || a.contractDate || '')
  );

  if (gd) {
    const hit = sorted.find((r) => normVal(r.onebssTransactionCode) === gd);
    if (hit) return hit;
  }
  if (tb) {
    const hit = sorted.find((r) => normVal(r.subscriberCode) === tb);
    if (hit) return hit;
  }
  if (tt) {
    const hit = sorted.find((r) => normVal(r.paymentCode) === tt);
    if (hit) return hit;
  }
  if (kh) {
    const hit = sorted.find((r) => normVal(r.onebssCustomerCode) === kh);
    if (hit) return hit;
  }
  if (mst) {
    const hit = sorted.find((r) => normVal(r.taxId).replace(/[^0-9-]/g, '') === mst);
    if (hit) return hit;
  }
  if (name && name.length >= 4) {
    const hit = sorted.find(
      (r) => normVal(r.customerName) === name || normVal(r.customerName).includes(name)
    );
    if (hit) return hit;
  }
  return null;
}

export function parseOneBssDraftClipboardPacket(rawText: string): OneBssRecordedDraft | null {
  const txt = (rawText || '').trim();
  if (!txt.startsWith(ONEBSS_DRAFT_CLIPBOARD_PREFIX)) return null;
  try {
    const parsed = JSON.parse(txt.slice(ONEBSS_DRAFT_CLIPBOARD_PREFIX.length));
    if (parsed && typeof parsed === 'object') {
      return parsed as OneBssRecordedDraft;
    }
  } catch {
    return null;
  }
  return null;
}

export function inferCaHostUnitFromProfile(profile?: Partial<UserProfile>): string {
  const raw = `${profile?.unitHeader || ''} ${profile?.workplace || ''}`.toLowerCase();
  if (/sóc\s*trăng|soc\s*trang|ngã\s*năm|nga\s*nam|stg/.test(raw)) return 'VNPT-STG';
  if (/cần\s*thơ|can\s*tho|thốt\s*nốt|thot\s*not|cto/.test(raw)) return 'VNPT-CTO';
  if (/hậu\s*giang|hau\s*giang|hgg/.test(raw)) return 'VNPT-HGG';
  if (/an\s*giang|agg/.test(raw)) return 'VNPT-AGG';
  if (/kiên\s*giang|kien\s*giang|kgg/.test(raw)) return 'VNPT-KGG';
  if (/bạc\s*liêu|bac\s*lieu|blu/.test(raw)) return 'VNPT-BLU';
  if (/cà\s*mau|ca\s*mau|cmu/.test(raw)) return 'VNPT-CMU';
  if (/đồng\s*tháp|dong\s*thap|dtp/.test(raw)) return 'VNPT-DTP';
  if (/vĩnh\s*long|vinh\s*long|vlg/.test(raw)) return 'VNPT-VLG';
  if (/tiền\s*giang|tien\s*giang|tgg/.test(raw)) return 'VNPT-TGG';
  if (/bến\s*tre|ben\s*tre|bte/.test(raw)) return 'VNPT-BTE';
  if (/trà\s*vinh|tra\s*vinh|tvh/.test(raw)) return 'VNPT-TVH';
  if (/long\s*an|lan/.test(raw)) return 'VNPT-LAN';
  if (/hồ\s*chí\s*minh|hcm/.test(raw)) return 'VNPT-HCM';
  if (/hà\s*nội|ha\s*noi|hni/.test(raw)) return 'VNPT-HNI';
  return DEFAULT_ONEBSS_CONFIG.caHostUnit;
}

export function buildExtensionPayloadFromRecord(
  record: ContractRecord,
  extras?: {
    resolvedPhone?: string;
    resolvedOneBssCustomerCode?: string;
    userProfile?: Partial<UserProfile>;
    defaults?: Partial<OneBssDefaultsConfig>;
    overrides?: Partial<OneBssExtensionContractPayload>;
  }
): OneBssExtensionContractPayload {
  const servicesList = parseRecordServices(record);
  const { serviceGroup, serviceType } = inferOneBssServiceMapping(servicesList);
  const address = (record.customerAddress || '').trim();
  const { ward, province } = parseVietnameseAddressParts(address);
  const phone = (record.customerPhone || extras?.resolvedPhone || '').trim();
  const email = (record.customerEmail || '').trim();
  const contractDateVN = record.contractDate ? formatDateVN(record.contractDate) : '';
  const idDateVN = record.representativeIdDate ? formatDateVN(record.representativeIdDate) : '';
  const defaults: OneBssDefaultsConfig = {
    ...DEFAULT_ONEBSS_CONFIG,
    caHostUnit: inferCaHostUnitFromProfile(extras?.userProfile),
    ...(extras?.defaults || {}),
  };

  const isIndividual = record.customerCategory === 'INDIVIDUAL';
  const isIndividualInOrg = record.customerCategory === 'INDIVIDUAL_IN_ORG';
  const isHousehold = /hộ\s*kinh\s*doanh|\bhkd\b/i.test(record.customerName || '');

  const customerCategoryLabel = isIndividual
    ? 'Cá nhân'
    : isHousehold
      ? 'Hộ kinh doanh'
      : 'Doanh nghiệp tư nhân';

  const docTypeLabel = isIndividual
    ? 'Thẻ căn cước công dân'
    : record.businessLicenseNo?.trim()
      ? 'Giấy phép kinh doanh'
      : record.representativeIdCard?.trim()
        ? 'Thẻ căn cước công dân'
        : 'Giấy phép kinh doanh';

  const docNumber = isIndividual
    ? (record.representativeIdCard || record.taxId || '').trim()
    : (record.businessLicenseNo || record.representativeIdCard || record.taxId || '').trim();

  const caCertType = isIndividual
    ? 'Chứng thư số cá nhân'
    : isIndividualInOrg
      ? 'Chứng thư số cá nhân thuộc tổ chức'
      : 'Chứng thư số tổ chức';

  const base: OneBssExtensionContractPayload = {
    recordId: record.id,
    sentAt: new Date().toISOString(),

    contractNumber: (record.contractNumber || '').trim(),
    contractDate: contractDateVN,
    onebssCustomerCode: (
      record.onebssCustomerCode ||
      extras?.resolvedOneBssCustomerCode ||
      ''
    ).trim(),
    onebssTransactionCode: (record.onebssTransactionCode || '').trim(),
    customerCategoryLabel,
    customerName: (record.customerName || '').trim(),
    customerAddress: address,
    docTypeLabel,
    docNumber,
    representativeIdCard: (record.representativeIdCard || '').trim(),
    representativeIdDate: idDateVN,
    representativeIdPlace: (record.representativeIdPlace || '').trim(),
    birthOrFoundDate: '',
    representativeName: (record.representativeName || '').trim(),
    representativeTitle: (record.representativeTitle || '').trim(),
    representativeAddress: address,
    customerPhone: phone,
    customerEmail: email,
    customerBankName: (record.customerBankName || '').trim(),
    customerBankAccount: (record.customerBankAccount || '').trim(),
    taxId: (record.taxId || '').trim(),
    marketingChannel: defaults.marketingChannel,
    nationality: defaults.nationality,
    ethnicity: defaults.ethnicity,
    note: (record.note || '').trim(),

    paymentCode: (record.paymentCode || '').trim(),
    paymentName: (record.customerName || '').trim(),
    paymentAddress: address,
    paymentMethod: defaults.paymentMethod,
    paymentCollectionType: defaults.paymentCollectionType,
    paymentAccountHolder: (record.customerName || '').trim(),
    paymentPhone: phone,
    paymentEmail: email,

    onebssServiceGroup: serviceGroup,
    onebssServiceType: serviceType,
    requestType: record.registrationType === 'RENEW' ? 'Gia hạn' : defaults.requestType,
    service: servicesList.join(', '),
    packageName: (record.packageName || '').trim(),
    cycleMonths: record.cycleMonths ? String(record.cycleMonths) : '',
    feePreTax: record.feePreTax ? String(Math.round(record.feePreTax)) : '',
    equipmentFee:
      Number(record.equipmentFee) > 0 ? String(Math.round(Number(record.equipmentFee))) : '',
    subscriberName: (record.customerName || '').trim(),
    subscriberAddress: address,

    subscriberCode: (record.subscriberCode || '').trim(),
    appendixCode: (record.contractNumber || '').trim(),
    serviceSerial: (record.serviceSerial || '').trim(),
    caHostUnit: defaults.caHostUnit,
    caCertType,
    contactPhone: (record.handoverContactPhone || phone).trim(),
    contactEmail: (record.handoverContactEmail || email).trim(),
    serviceAccount: (record.serviceAccount || '').trim(),
    budgetCode: '',
    caWard: ward,
    caProvince: province,
    caOrgUnit: (record.handoverContactTitle || record.customerName || '').trim(),
    caOrgName: isIndividual ? '' : (record.customerName || '').trim(),
    caKeyGenMode: defaults.caKeyGenMode,
  };

  if (extras?.overrides) {
    return { ...base, ...extras.overrides };
  }
  return base;
}

export function serializeExtensionClipboardPacket(
  payload: OneBssExtensionContractPayload
): string {
  return `${ONEBSS_CLIPBOARD_PREFIX}${JSON.stringify(payload)}`;
}

export function pushContractToOneBssExtension(payload: OneBssExtensionContractPayload): void {
  if (typeof window === 'undefined') return;
  window.postMessage(
    {
      source: 'VNPT_APP_ONEBSS_BRIDGE',
      type: 'PUSH_CONTRACT',
      payload,
    },
    '*'
  );
}

export function pingOneBssExtension(): void {
  if (typeof window === 'undefined') return;
  window.postMessage(
    {
      source: 'VNPT_APP_ONEBSS_BRIDGE',
      type: 'PING',
    },
    '*'
  );
}

export function requestRecordedDraftFromOneBssExtension(): void {
  if (typeof window === 'undefined') return;
  window.postMessage(
    {
      source: 'VNPT_APP_ONEBSS_BRIDGE',
      type: 'PULL_RECORDED_DRAFT',
    },
    '*'
  );
}

export function requestPaymentSyncFromOneBssExtension(): void {
  if (typeof window === 'undefined') return;
  window.postMessage(
    {
      source: 'VNPT_APP_ONEBSS_BRIDGE',
      type: 'PULL_PAYMENT_SYNC',
    },
    '*'
  );
}

export function requestCapturedProofFromOneBssExtension(): void {
  if (typeof window === 'undefined') return;
  window.postMessage(
    {
      source: 'VNPT_APP_ONEBSS_BRIDGE',
      type: 'PULL_CAPTURED_PROOF',
    },
    '*'
  );
}

export function subscribeOneBssExtensionBridge(callbacks: {
  onPong?: (version: string) => void;
  onPushAck?: (recordId: string) => void;
  onCapturedCodes?: (codes: OneBssCapturedCodes) => void;
  onRecordedDraft?: (draft: OneBssRecordedDraft) => void;
  onPaymentSync?: (payment: OneBssPaymentSyncPayload) => void;
  onCapturedProof?: (proof: OneBssCapturedProof) => void;
}): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: MessageEvent) => {
    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== 'VNPT_EXT_ONEBSS_BRIDGE') {
      return;
    }
    if (data.type === 'PONG') {
      callbacks.onPong?.(String(data.version || ONEBSS_EXTENSION_VERSION));
    } else if (data.type === 'PUSH_ACK') {
      callbacks.onPushAck?.(String(data.recordId || ''));
    } else if (data.type === 'CAPTURED_CODES' && data.codes && typeof data.codes === 'object') {
      callbacks.onCapturedCodes?.(data.codes as OneBssCapturedCodes);
    } else if (data.type === 'RECORDED_DRAFT' && data.draft && typeof data.draft === 'object') {
      callbacks.onRecordedDraft?.(data.draft as OneBssRecordedDraft);
    } else if (data.type === 'PAYMENT_SYNC' && data.payment && typeof data.payment === 'object') {
      callbacks.onPaymentSync?.(data.payment as OneBssPaymentSyncPayload);
    } else if (data.type === 'CAPTURED_PROOF' && data.proof && typeof data.proof === 'object') {
      callbacks.onCapturedProof?.(data.proof as OneBssCapturedProof);
    }
  };
  window.addEventListener('message', handler);
  return () => window.removeEventListener('message', handler);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function renderExtensionIconPng(size: number): Uint8Array {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array();

  const radius = Math.round(size * 0.22);
  ctx.beginPath();
  ctx.moveTo(radius, 0);
  ctx.lineTo(size - radius, 0);
  ctx.quadraticCurveTo(size, 0, size, radius);
  ctx.lineTo(size, size - radius);
  ctx.quadraticCurveTo(size, size, size - radius, size);
  ctx.lineTo(radius, size);
  ctx.quadraticCurveTo(0, size, 0, size - radius);
  ctx.lineTo(0, radius);
  ctx.quadraticCurveTo(0, 0, radius, 0);
  ctx.closePath();

  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#005aab');
  grad.addColorStop(1, '#0284c7');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${Math.round(size * 0.44)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText('1B', size / 2, size * 0.54);

  ctx.beginPath();
  ctx.arc(size * 0.8, size * 0.22, Math.max(2, size * 0.11), 0, Math.PI * 2);
  ctx.fillStyle = '#34d399';
  ctx.fill();

  return dataUrlToBytes(canvas.toDataURL('image/png'));
}

function buildManifestJson(extraDomainPattern?: string): string {
  const hostPermissions = [
    'https://*.vnpt.vn/*',
    'http://*.vnpt.vn/*',
    'https://*.vnpt.com.vn/*',
    'http://*.vnpt.com.vn/*',
    'https://*.run.app/*',
    'http://localhost:*/*',
  ];
  const cleanExtra = (extraDomainPattern || '').trim();
  if (cleanExtra && /^https?:\/\//i.test(cleanExtra)) {
    const normalized = cleanExtra.endsWith('/*')
      ? cleanExtra
      : `${cleanExtra.replace(/\/+$/, '')}/*`;
    if (!hostPermissions.includes(normalized)) {
      hostPermissions.push(normalized);
    }
  }

  const manifest = {
    manifest_version: 3,
    name: 'VNPT OneBSS Auto-Fill & Recorder Pro',
    short_name: 'OneBSS Pro',
    version: ONEBSS_EXTENSION_VERSION,
    description:
      'Tự ghi nhớ F2 & F3, đồng bộ Thanh toán/Tổng tiền (E4), chụp bằng chứng nén siêu nhẹ <=58KB (E12), tra nhanh MST doanh nghiệp ngay trên OneBSS (E19) và điền 2 chiều.',
    permissions: ['storage', 'activeTab', 'tabs', 'scripting', 'clipboardRead'],
    host_permissions: [...hostPermissions, '<all_urls>'],
    icons: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_title: 'VNPT OneBSS Pro v4 (F2+F3 · Thanh toán · Bằng chứng nén nhẹ · Tra MST)',
      default_popup: 'popup.html',
      default_icon: {
        '16': 'icons/icon16.png',
        '48': 'icons/icon48.png',
        '128': 'icons/icon128.png',
      },
    },
    background: {
      service_worker: 'background.js',
    },
    content_scripts: [
      {
        matches: ['<all_urls>'],
        js: ['bridge.js'],
        run_at: 'document_idle',
      },
    ],
  };

  return JSON.stringify(manifest, null, 2);
}

const BACKGROUND_JS = `// VNPT OneBSS Pro v4 — Background Service Worker (MV3)
const STORAGE_KEY_CONTRACT = 'vnptOneBssActiveContract';
const STORAGE_KEY_CAPTURED = 'vnptOneBssCapturedCodes';
const STORAGE_KEY_CUSTOM_MAP = 'vnptOneBssCustomMap';
const STORAGE_KEY_RECORDED_DRAFT = 'vnptOneBssRecordedDraft';
const STORAGE_KEY_PAYMENT_SYNC = 'vnptOneBssLastPaymentSync';
const STORAGE_KEY_PROOF = 'vnptOneBssLastProof';
const STORAGE_KEY_APP_ORIGIN = 'vnptOneBssAppOrigin';

const TARGET_PROOF_MAX_BYTES = 56 * 1024; // <= 56 KB to keep browser & Firestore super lightweight!
const mstMemoryCache = new Map();

function refreshBadge() {
  chrome.storage.local.get([STORAGE_KEY_CONTRACT, STORAGE_KEY_RECORDED_DRAFT], (res) => {
    const draft = res[STORAGE_KEY_RECORDED_DRAFT];
    const f2Len = draft && Array.isArray(draft.f2CapturedKeys) ? draft.f2CapturedKeys.length : 0;
    const f3Len = draft && Array.isArray(draft.f3CapturedKeys) ? draft.f3CapturedKeys.length : 0;
    const totalRecorded = f2Len + f3Len;
    if (totalRecorded > 0) {
      chrome.action.setBadgeText({ text: String(totalRecorded) });
      chrome.action.setBadgeBackgroundColor({ color: '#0284c7' });
    } else if (res[STORAGE_KEY_CONTRACT]) {
      chrome.action.setBadgeText({ text: '1' });
      chrome.action.setBadgeBackgroundColor({ color: '#059669' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  });
}

chrome.runtime.onInstalled.addListener(() => {
  refreshBadge();
});

function broadcastToTabs(message, done) {
  chrome.tabs.query({}, (tabs) => {
    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    }
    if (done) done();
  });
}

async function blobToDataUrl(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
  }
  return 'data:' + (blob.type || 'image/jpeg') + ';base64,' + btoa(binary);
}

async function compressDataUrlToUltraLightProof(rawDataUrl) {
  const resp = await fetch(rawDataUrl);
  const srcBlob = await resp.blob();
  const bitmap = await createImageBitmap(srcBlob);
  try {
    const maxDims = [1024, 860, 720, 600];
    const mimeList = ['image/webp', 'image/jpeg'];
    const qualities = [0.68, 0.54, 0.42];

    let best = null;
    for (const maxW of maxDims) {
      const scale = Math.min(1, maxW / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);

      for (const mime of mimeList) {
        for (const q of qualities) {
          let outBlob = null;
          try {
            outBlob = await canvas.convertToBlob({ type: mime, quality: q });
          } catch {
            continue;
          }
          if (!outBlob) continue;
          if (!best || outBlob.size < best.sizeBytes) {
            best = { blob: outBlob, sizeBytes: outBlob.size, width: w, height: h };
          }
          if (outBlob.size <= TARGET_PROOF_MAX_BYTES) {
            const dataUrl = await blobToDataUrl(outBlob);
            return { dataUrl, sizeBytes: outBlob.size, width: w, height: h };
          }
        }
      }
    }

    if (best) {
      const dataUrl = await blobToDataUrl(best.blob);
      return { dataUrl, sizeBytes: best.sizeBytes, width: best.width, height: best.height };
    }
    return { dataUrl: rawDataUrl, sizeBytes: srcBlob.size, width: bitmap.width, height: bitmap.height };
  } finally {
    bitmap.close();
  }
}

async function captureCompressedProofForWindow(windowId, trigger, meta) {
  const rawDataUrl = await chrome.tabs.captureVisibleTab(windowId, {
    format: 'jpeg',
    quality: 80,
  });
  const compressed = await compressDataUrlToUltraLightProof(rawDataUrl);
  const now = new Date();
  const stamp =
    now.getFullYear() +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0') +
    '_' +
    String(now.getHours()).padStart(2, '0') +
    String(now.getMinutes()).padStart(2, '0');
  const tag = trigger === 'payment' ? 'ThanhToan' : trigger === 'save' ? 'GhiLai' : 'OneBSS';
  const codeSlug = String((meta && (meta.onebssTransactionCode || meta.taxId || meta.subscriberCode)) || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 20);
  const ext = compressed.dataUrl.startsWith('data:image/webp') ? 'webp' : 'jpg';
  return {
    dataUrl: compressed.dataUrl,
    sizeBytes: compressed.sizeBytes,
    width: compressed.width,
    height: compressed.height,
    fileName: 'OneBSS_' + tag + (codeSlug ? '_' + codeSlug : '') + '_' + stamp + '.' + ext,
    trigger: trigger || 'manual',
    capturedAt: now.toISOString(),
    onebssTransactionCode: (meta && meta.onebssTransactionCode) || '',
    onebssCustomerCode: (meta && meta.onebssCustomerCode) || '',
    paymentCode: (meta && meta.paymentCode) || '',
    subscriberCode: (meta && meta.subscriberCode) || '',
    taxId: (meta && meta.taxId) || '',
    customerName: (meta && meta.customerName) || '',
  };
}

async function lookupEnterpriseMst(rawTaxId) {
  const clean = String(rawTaxId || '').trim().replace(/\\s+/g, '');
  const normalized = /^\\d{13}$/.test(clean) ? clean.slice(0, 10) + '-' + clean.slice(10) : clean;
  if (!/^\\d{10}(?:-\\d{3})?$/.test(normalized)) {
    return {
      ok: false,
      error: 'MST doanh nghiệp cần đúng 10 chữ số (hoặc 13 số cho chi nhánh).',
    };
  }
  if (mstMemoryCache.has(normalized)) {
    return { ok: true, result: mstMemoryCache.get(normalized) };
  }

  // 1. Try VNPT App backend /api/tax-lookup first (includes representativeName & status)
  const stored = await chrome.storage.local.get([STORAGE_KEY_APP_ORIGIN]);
  const appOrigin = stored && stored[STORAGE_KEY_APP_ORIGIN];
  if (appOrigin && /^https?:\\/\\//.test(appOrigin)) {
    try {
      const resp = await fetch(appOrigin.replace(/\\/+$/, '') + '/api/tax-lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ taxId: normalized }),
        signal: AbortSignal.timeout(4200),
      });
      if (resp.ok) {
        const body = await resp.json().catch(() => null);
        if (body && body.found && body.customerName) {
          const result = {
            taxId: body.taxId || normalized,
            customerName: body.customerName || '',
            shortName: body.shortName || '',
            address: body.address || '',
            representativeName: body.representativeName || '',
            phone: body.phone || '',
            status: body.status || 'Đang hoạt động',
            source: body.source || 'VNPT App / Cổng Thuế',
          };
          mstMemoryCache.set(normalized, result);
          return { ok: true, result };
        }
      }
    } catch {
      // fall back to VietQR direct
    }
  }

  // 2. Direct VietQR Business API fallback (works even when App tab is closed!)
  try {
    const resp = await fetch('https://api.vietqr.io/v2/business/' + encodeURIComponent(normalized), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (resp.ok) {
      const body = await resp.json().catch(() => null);
      if (body && body.code === '00' && body.data && body.data.name) {
        const result = {
          taxId: body.data.id || normalized,
          customerName: String(body.data.name || '').trim(),
          shortName: String(body.data.shortName || '').trim(),
          address: String(body.data.address || '').trim(),
          representativeName: '',
          phone: '',
          status: String(body.data.status || 'Đang hoạt động').trim(),
          source: 'Cổng thông tin ĐKDN / VietQR',
        };
        mstMemoryCache.set(normalized, result);
        return { ok: true, result };
      }
    }
  } catch {
    // ignore
  }

  return {
    ok: false,
    error: 'Không tìm thấy doanh nghiệp mang MST ' + normalized + ' trên hệ thống thuế.',
  };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'REGISTER_APP_ORIGIN' && msg.origin) {
    chrome.storage.local.set({ [STORAGE_KEY_APP_ORIGIN]: msg.origin }, () => {
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'STORE_CONTRACT' && msg.payload) {
    chrome.storage.local.set({ [STORAGE_KEY_CONTRACT]: msg.payload }, () => {
      refreshBadge();
      sendResponse({ ok: true, recordId: msg.payload.recordId || '' });
    });
    return true;
  }

  if (msg.type === 'GET_CONTRACT') {
    chrome.storage.local.get(
      [
        STORAGE_KEY_CONTRACT,
        STORAGE_KEY_CAPTURED,
        STORAGE_KEY_CUSTOM_MAP,
        STORAGE_KEY_RECORDED_DRAFT,
        STORAGE_KEY_PAYMENT_SYNC,
        STORAGE_KEY_PROOF,
      ],
      (res) => {
        sendResponse({
          ok: true,
          payload: res[STORAGE_KEY_CONTRACT] || null,
          capturedCodes: res[STORAGE_KEY_CAPTURED] || null,
          customMap: res[STORAGE_KEY_CUSTOM_MAP] || {},
          recordedDraft: res[STORAGE_KEY_RECORDED_DRAFT] || null,
          paymentSync: res[STORAGE_KEY_PAYMENT_SYNC] || null,
          lastProof: res[STORAGE_KEY_PROOF] || null,
        });
      }
    );
    return true;
  }

  if (msg.type === 'CLEAR_CONTRACT') {
    chrome.storage.local.remove([STORAGE_KEY_CONTRACT], () => {
      refreshBadge();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'MERGE_RECORDED_DRAFT' && msg.partial) {
    chrome.storage.local.get([STORAGE_KEY_RECORDED_DRAFT], (res) => {
      const prev = res[STORAGE_KEY_RECORDED_DRAFT] || {};
      const partial = msg.partial || {};
      const merged = { ...prev };

      for (const [k, v] of Object.entries(partial)) {
        if (k === 'f2CapturedKeys' || k === 'f3CapturedKeys') continue;
        if (typeof v === 'string' && v.trim()) {
          merged[k] = v.trim();
        } else if (typeof v === 'boolean') {
          merged[k] = v;
        } else if (k === 'proof' && v && typeof v === 'object') {
          merged.proof = v;
        }
      }

      const prevF2 = Array.isArray(prev.f2CapturedKeys) ? prev.f2CapturedKeys : [];
      const addF2 = Array.isArray(partial.f2CapturedKeys) ? partial.f2CapturedKeys : [];
      merged.f2CapturedKeys = Array.from(new Set([...prevF2, ...addF2]));

      const prevF3 = Array.isArray(prev.f3CapturedKeys) ? prev.f3CapturedKeys : [];
      const addF3 = Array.isArray(partial.f3CapturedKeys) ? partial.f3CapturedKeys : [];
      merged.f3CapturedKeys = Array.from(new Set([...prevF3, ...addF3]));

      merged.recordedAt = new Date().toISOString();

      chrome.storage.local.set({ [STORAGE_KEY_RECORDED_DRAFT]: merged }, () => {
        refreshBadge();
        if (msg.broadcastToApp) {
          broadcastToTabs({ type: 'FORWARD_RECORDED_DRAFT', draft: merged }, () => {
            sendResponse({ ok: true, draft: merged });
          });
        } else {
          sendResponse({ ok: true, draft: merged });
        }
      });
    });
    return true;
  }

  if (msg.type === 'GET_RECORDED_DRAFT') {
    chrome.storage.local.get([STORAGE_KEY_RECORDED_DRAFT], (res) => {
      sendResponse({ ok: true, draft: res[STORAGE_KEY_RECORDED_DRAFT] || null });
    });
    return true;
  }

  if (msg.type === 'CLEAR_RECORDED_DRAFT') {
    chrome.storage.local.remove([STORAGE_KEY_RECORDED_DRAFT], () => {
      refreshBadge();
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'PUSH_RECORDED_DRAFT_TO_APP') {
    chrome.storage.local.get([STORAGE_KEY_RECORDED_DRAFT, STORAGE_KEY_PROOF], (res) => {
      const draft = msg.draft || res[STORAGE_KEY_RECORDED_DRAFT] || null;
      if (!draft) {
        sendResponse({ ok: false });
        return;
      }
      if (!draft.proof && res[STORAGE_KEY_PROOF]) {
        draft.proof = res[STORAGE_KEY_PROOF];
      }
      chrome.storage.local.set({ [STORAGE_KEY_RECORDED_DRAFT]: draft }, () => {
        broadcastToTabs({ type: 'FORWARD_RECORDED_DRAFT', draft }, () => {
          sendResponse({ ok: true, draft });
        });
      });
    });
    return true;
  }

  // E12: Capture visible OneBSS tab & compress down to <= 56 KB
  if (msg.type === 'CAPTURE_COMPRESSED_PROOF') {
    (async () => {
      try {
        let winId = sender && sender.tab ? sender.tab.windowId : undefined;
        if (winId === undefined) {
          const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
          winId = tabs[0] && tabs[0].windowId;
        }
        const proof = await captureCompressedProofForWindow(winId, msg.trigger || 'manual', msg.meta || {});
        const stored = await chrome.storage.local.get([STORAGE_KEY_RECORDED_DRAFT]);
        const updates = { [STORAGE_KEY_PROOF]: proof };
        if (stored && stored[STORAGE_KEY_RECORDED_DRAFT]) {
          updates[STORAGE_KEY_RECORDED_DRAFT] = {
            ...stored[STORAGE_KEY_RECORDED_DRAFT],
            proof,
          };
        }
        await chrome.storage.local.set(updates);
        if (msg.broadcastToApp !== false) {
          broadcastToTabs({ type: 'FORWARD_CAPTURED_PROOF', proof });
        }
        sendResponse({ ok: true, proof });
      } catch (err) {
        sendResponse({
          ok: false,
          error: (err && err.message) || 'Không chụp được màn hình tab hiện tại.',
        });
      }
    })();
    return true;
  }

  if (msg.type === 'GET_CAPTURED_PROOF') {
    chrome.storage.local.get([STORAGE_KEY_PROOF], (res) => {
      sendResponse({ ok: true, proof: res[STORAGE_KEY_PROOF] || null });
    });
    return true;
  }

  // E4: Sync Payment / Total Money / Invoice No + optional compressed proof to App
  if (msg.type === 'SYNC_ONEBSS_PAYMENT' && msg.payment) {
    (async () => {
      try {
        const stored = await chrome.storage.local.get([STORAGE_KEY_RECORDED_DRAFT]);
        const draft = stored[STORAGE_KEY_RECORDED_DRAFT] || {};
        const payment = {
          ...msg.payment,
          onebssTransactionCode: msg.payment.onebssTransactionCode || draft.onebssTransactionCode || '',
          onebssCustomerCode: msg.payment.onebssCustomerCode || draft.onebssCustomerCode || '',
          paymentCode: msg.payment.paymentCode || draft.paymentCode || '',
          subscriberCode: msg.payment.subscriberCode || draft.subscriberCode || '',
          taxId: msg.payment.taxId || draft.taxId || '',
          customerName: msg.payment.customerName || draft.customerName || draft.subscriberName || '',
          syncedAt: new Date().toISOString(),
        };

        if (msg.captureProof !== false) {
          try {
            let winId = sender && sender.tab ? sender.tab.windowId : undefined;
            if (winId === undefined) {
              const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
              winId = tabs[0] && tabs[0].windowId;
            }
            const proof = await captureCompressedProofForWindow(winId, 'payment', payment);
            payment.proof = proof;
            await chrome.storage.local.set({ [STORAGE_KEY_PROOF]: proof });
          } catch {
            // screenshot optional, proceed with payment sync
          }
        }

        await chrome.storage.local.set({ [STORAGE_KEY_PAYMENT_SYNC]: payment });
        broadcastToTabs({ type: 'FORWARD_PAYMENT_SYNC', payment }, () => {
          sendResponse({ ok: true, payment });
        });
      } catch (err) {
        sendResponse({ ok: false, error: (err && err.message) || 'Lỗi đồng bộ thanh toán.' });
      }
    })();
    return true;
  }

  if (msg.type === 'GET_PAYMENT_SYNC') {
    chrome.storage.local.get([STORAGE_KEY_PAYMENT_SYNC], (res) => {
      sendResponse({ ok: true, payment: res[STORAGE_KEY_PAYMENT_SYNC] || null });
    });
    return true;
  }

  // E19: Fast MST Enterprise Lookup
  if (msg.type === 'LOOKUP_MST') {
    lookupEnterpriseMst(msg.taxId).then(sendResponse);
    return true;
  }

  if (msg.type === 'CLEAR_CUSTOM_MAP') {
    chrome.storage.local.get([STORAGE_KEY_CUSTOM_MAP], (res) => {
      const map = res[STORAGE_KEY_CUSTOM_MAP] || {};
      if (msg.host) delete map[msg.host];
      else Object.keys(map).forEach((k) => delete map[k]);
      chrome.storage.local.set({ [STORAGE_KEY_CUSTOM_MAP]: map }, () => {
        sendResponse({ ok: true });
      });
    });
    return true;
  }

  if (msg.type === 'PUSH_CAPTURED_TO_APP' && msg.codes) {
    chrome.storage.local.set({ [STORAGE_KEY_CAPTURED]: msg.codes }, () => {
      broadcastToTabs({ type: 'FORWARD_CAPTURED_CODES', codes: msg.codes }, () => {
        sendResponse({ ok: true });
      });
    });
    return true;
  }
});
`;

const BRIDGE_JS = `// VNPT OneBSS Pro v4 — Live F2+F3 Recorder, Payment Sync (E4), Compressed Proof (E12) & MST Lookup (E19)
(() => {
  if (window.__VNPT_ONEBSS_BRIDGE_V4__) return;
  window.__VNPT_ONEBSS_BRIDGE_V4__ = true;

  const EXT_VERSION = '${ONEBSS_EXTENSION_VERSION}';
  const DRAFT_CLIPBOARD_PREFIX = '${ONEBSS_DRAFT_CLIPBOARD_PREFIX}';

  // 1. Listen for messages from our VNPT Web App
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== 'VNPT_APP_ONEBSS_BRIDGE') return;

    if (data.type === 'PING') {
      try {
        if (window.location && /^https?:/.test(window.location.origin)) {
          chrome.runtime.sendMessage({ type: 'REGISTER_APP_ORIGIN', origin: window.location.origin });
        }
      } catch {}
      window.postMessage(
        { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'PONG', version: EXT_VERSION },
        '*'
      );
      return;
    }

    if (data.type === 'PULL_RECORDED_DRAFT') {
      chrome.runtime.sendMessage({ type: 'GET_RECORDED_DRAFT' }, (res) => {
        if (res && res.draft) {
          window.postMessage(
            {
              source: 'VNPT_EXT_ONEBSS_BRIDGE',
              type: 'RECORDED_DRAFT',
              draft: res.draft,
            },
            '*'
          );
        }
      });
      return;
    }

    if (data.type === 'PULL_PAYMENT_SYNC') {
      chrome.runtime.sendMessage({ type: 'GET_PAYMENT_SYNC' }, (res) => {
        if (res && res.payment) {
          window.postMessage(
            {
              source: 'VNPT_EXT_ONEBSS_BRIDGE',
              type: 'PAYMENT_SYNC',
              payment: res.payment,
            },
            '*'
          );
        }
      });
      return;
    }

    if (data.type === 'PULL_CAPTURED_PROOF') {
      chrome.runtime.sendMessage({ type: 'GET_CAPTURED_PROOF' }, (res) => {
        if (res && res.proof) {
          window.postMessage(
            {
              source: 'VNPT_EXT_ONEBSS_BRIDGE',
              type: 'CAPTURED_PROOF',
              proof: res.proof,
            },
            '*'
          );
        }
      });
      return;
    }

    if (data.type === 'PUSH_CONTRACT' && data.payload) {
      chrome.runtime.sendMessage(
        { type: 'STORE_CONTRACT', payload: data.payload },
        (res) => {
          window.postMessage(
            {
              source: 'VNPT_EXT_ONEBSS_BRIDGE',
              type: 'PUSH_ACK',
              recordId: (res && res.recordId) || data.payload.recordId || '',
            },
            '*'
          );
        }
      );
    }
  });

  setTimeout(() => {
    window.postMessage(
      { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'PONG', version: EXT_VERSION },
      '*'
    );
  }, 400);

  // 2. Listen for messages from Extension Popup / Background
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'FORWARD_CAPTURED_CODES' && msg.codes) {
      window.postMessage(
        { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'CAPTURED_CODES', codes: msg.codes },
        '*'
      );
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'FORWARD_RECORDED_DRAFT' && msg.draft) {
      window.postMessage(
        { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'RECORDED_DRAFT', draft: msg.draft },
        '*'
      );
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'FORWARD_PAYMENT_SYNC' && msg.payment) {
      window.postMessage(
        { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'PAYMENT_SYNC', payment: msg.payment },
        '*'
      );
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'FORWARD_CAPTURED_PROOF' && msg.proof) {
      window.postMessage(
        { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'CAPTURED_PROOF', proof: msg.proof },
        '*'
      );
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'RUN_ONEBSS_AUTOFILL' && msg.payload) {
      runOneBssAutoFillAsync(msg.payload, msg.customMap || {}, msg.mode || 'auto').then(sendResponse);
      return true;
    }

    if (msg.type === 'SCRAPE_ONEBSS_DRAFT') {
      const partial = scrapeOneBssScreenToDraft();
      chrome.runtime.sendMessage(
        { type: 'MERGE_RECORDED_DRAFT', partial, broadcastToApp: Boolean(msg.pushToApp) },
        (res) => {
          updateFloatingBarCounter(res && res.draft);
          sendResponse({ ok: true, partial, draft: (res && res.draft) || partial });
        }
      );
      return true;
    }

    if (msg.type === 'SYNC_PAYMENT_NOW') {
      syncOneBssPaymentNow(msg.trigger || 'manual').then(sendResponse);
      return true;
    }

    if (msg.type === 'CAPTURE_PROOF_NOW') {
      captureCompressedProofClean(msg.trigger || 'manual').then(sendResponse);
      return true;
    }

    if (msg.type === 'GET_PAGE_MST') {
      sendResponse({ ok: true, taxId: getTaxIdFromOneBssPage() });
      return;
    }

    if (msg.type === 'FILL_FROM_MST_RESULT' && msg.result) {
      fillOneBssFromMstResult(msg.result).then(sendResponse);
      return true;
    }

    if (msg.type === 'DETECT_ONEBSS_TAB') {
      sendResponse({
        ok: true,
        activeTab: detectActiveOneBssTab(),
        isOneBss: isLikelyOneBssPage(),
      });
      return;
    }

    if (msg.type === 'CAPTURE_ONEBSS_CODES') {
      const codes = captureOneBssCodesFromPage();
      sendResponse({ ok: true, codes });
      return;
    }

    if (msg.type === 'START_FIELD_PICKER' && msg.fieldKey) {
      startInteractiveFieldPicker(msg.fieldKey, msg.fieldLabel || msg.fieldKey);
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'TOGGLE_FLOATING_BAR') {
      toggleOneBssFloatingBar(true);
      sendResponse({ ok: true });
      return;
    }
  });

  function norm(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\\u0300-\\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function isLikelyOneBssPage() {
    const h = (window.location.hostname || '').toLowerCase();
    if (h.includes('vnpt.vn') || h.includes('onebss')) return true;
    const txt = norm((document.title || '') + ' ' + ((document.body && document.body.innerText) || '').slice(0, 1400));
    return (
      txt.includes('khach hang f2') ||
      txt.includes('thue bao f3') ||
      txt.includes('lap dat moi') ||
      (txt.includes('thong tin khach hang') && txt.includes('thong tin thanh toan'))
    );
  }

  function isControlVisible(el, includeReadOnly) {
    if (!el) return false;
    if (!includeReadOnly && (el.disabled || el.readOnly)) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') return false;
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      if (['hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'reset'].includes(type)) {
        return false;
      }
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 12 && rect.height > 10;
  }

  function collectControls(root, includeReadOnly) {
    const out = [];
    const walk = (node) => {
      if (!node || !node.querySelectorAll) return;
      const list = node.querySelectorAll('input, textarea, select');
      for (const el of list) {
        if (isControlVisible(el, includeReadOnly)) out.push(el);
      }
      const all = node.querySelectorAll('*');
      for (const el of all) {
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(root || document);
    return out;
  }

  function readControlDisplayValue(el) {
    if (!el) return '';
    if (el.tagName === 'SELECT') {
      const opt = el.options && el.selectedIndex >= 0 ? el.options[el.selectedIndex] : null;
      const txt = (opt && opt.textContent ? opt.textContent : '').trim();
      if (!txt || /^ch[ọo]n\s/i.test(txt) || txt === '--' || txt === '---') return '';
      return txt;
    }
    return String(el.value || '').trim();
  }

  function getControlPrimaryLabel(el) {
    const cleanText = (s) => norm(String(s || '').replace(/\\*/g, ' '));

    if (el.id) {
      try {
        const lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (lbl && lbl.textContent && lbl.textContent.trim().length <= 65) {
          return cleanText(lbl.textContent);
        }
      } catch {}
    }

    const td = el.closest('td');
    if (td && td.previousElementSibling && td.previousElementSibling.textContent) {
      const prevTxt = td.previousElementSibling.textContent.trim();
      if (prevTxt && prevTxt.length <= 65) return cleanText(prevTxt);
    }

    const infoRow = el.closest('.info-row, .form-group, .el-form-item, .ant-form-item, .box-form-item');
    if (infoRow) {
      const keyEl = infoRow.querySelector(':scope > .key, :scope > label, :scope > .label, :scope > .el-form-item__label, :scope > .control-label');
      if (keyEl && !keyEl.contains(el) && keyEl.textContent) {
        const txt = keyEl.textContent.trim();
        if (txt && txt.length <= 65) return cleanText(txt);
      }
    }

    let box = el;
    for (let depth = 0; depth < 4 && box && box.parentElement; depth += 1) {
      let prev = box.previousElementSibling;
      while (prev) {
        const t = (prev.textContent || '').trim();
        if (t && t !== '...' && t !== '…' && t.length <= 65 && !prev.querySelector('input, select, textarea')) {
          return cleanText(t);
        }
        prev = prev.previousElementSibling;
      }
      box = box.parentElement;
    }

    const fallback = [
      el.getAttribute('aria-label'),
      el.placeholder,
      el.name,
      el.id,
      el.getAttribute('formcontrolname'),
    ]
      .filter(Boolean)
      .join(' ');
    return cleanText(fallback);
  }

  function getControlFullDescriptor(el) {
    const parts = [
      getControlPrimaryLabel(el),
      el.name,
      el.id,
      el.placeholder,
      el.getAttribute('aria-label'),
      el.getAttribute('formcontrolname'),
    ].filter(Boolean);
    return norm(parts.join(' '));
  }

  function detectActiveOneBssTab() {
    const controls = collectControls(document, true);
    let f2Hits = 0;
    let f3Hits = 0;
    for (const el of controls) {
      const lbl = getControlPrimaryLabel(el);
      if (
        lbl === 'ten khach hang' ||
        lbl === 'ten thanh toan' ||
        lbl === 'dia chi kh' ||
        lbl === 'dia chi tt' ||
        lbl === 'loai giay to'
      ) {
        f2Hits += 1;
      }
      if (
        lbl === 'ten thue bao' ||
        lbl === 'dia chi tb' ||
        lbl === 'ma thue bao' ||
        lbl === 'loai chung thu so' ||
        lbl === 'loai hinh' ||
        lbl === 'certificate serial number'
      ) {
        f3Hits += 1;
      }
    }
    if (f3Hits > f2Hits && f3Hits > 0) return 'f3';
    if (f2Hits > 0) return 'f2';
    const bodyTxt = norm((document.body && document.body.innerText) || '');
    if (bodyTxt.includes('loai chung thu so') || bodyTxt.includes('ma phu luc')) return 'f3';
    return 'f2';
  }

  function clickOneBssTab(targetMode) {
    const wanted = targetMode === 'f3' ? 'thue bao' : 'khach hang';
    const wantedKey = targetMode === 'f3' ? 'f3' : 'f2';
    const candidates = Array.from(
      document.querySelectorAll('a, button, li, [role="tab"], .nav-link, .el-tabs__item, .e-tab-text')
    );
    for (const el of candidates) {
      const txt = norm(el.textContent || '');
      if (!txt || txt.length > 36) continue;
      if ((txt.includes(wanted) && txt.includes(wantedKey)) || txt === wanted + ' ' + wantedKey) {
        el.click();
        return true;
      }
    }
    return false;
  }

  /**
   * Scrapes all visible F2 & F3 controls (including readonly/disabled codes & selected dropdown labels)
   * into a partial OneBssRecordedDraft object.
   */
  function scrapeOneBssScreenToDraft() {
    const controls = collectControls(document, true);
    const activeTab = detectActiveOneBssTab();
    const partial = {
      sourceUrl: window.location.href,
      f2CapturedKeys: [],
      f3CapturedKeys: [],
    };

    const setField = (tabGroup, key, val) => {
      const clean = String(val || '').trim();
      if (!clean) return;
      if (!partial[key]) {
        partial[key] = clean;
      }
      if (tabGroup === 'f2' && !partial.f2CapturedKeys.includes(key)) {
        partial.f2CapturedKeys.push(key);
      } else if (tabGroup === 'f3' && !partial.f3CapturedKeys.includes(key)) {
        partial.f3CapturedKeys.push(key);
      }
    };

    for (const el of controls) {
      const val = readControlDisplayValue(el);
      if (!val) continue;
      const lbl = getControlPrimaryLabel(el);
      if (!lbl) continue;

      // Top bar shared
      if (lbl === 'tong tien') {
        const digits = val.replace(/[^\\d]/g, '');
        if (digits && Number(digits) > 0) setField(activeTab, 'totalMoney', digits);
        continue;
      }

      // ======================== F2 CAPTURE ========================
      if (lbl === 'ma giao dich') {
        setField('f2', 'onebssTransactionCode', val);
      } else if (lbl === 'ma hop dong' || lbl === 'so hop dong') {
        setField('f2', 'contractNumber', val);
      } else if (lbl === 'ma khach hang') {
        setField('f2', 'onebssCustomerCode', val);
      } else if (lbl === 'ngay lap hd' || lbl === 'ngay yeu cau') {
        setField('f2', 'contractDate', val);
      } else if (lbl === 'loai khach hang') {
        setField('f2', 'customerCategoryLabel', val);
      } else if (lbl === 'ten khach hang') {
        setField('f2', 'customerName', val);
      } else if (lbl === 'dia chi kh' || lbl === 'dia chi khach hang') {
        setField('f2', 'customerAddress', val);
      } else if (lbl === 'loai giay to') {
        setField('f2', 'docTypeLabel', val);
      } else if (lbl === 'so giay to') {
        setField('f2', 'docNumber', val);
      } else if (lbl === 'ngay cap') {
        setField('f2', 'representativeIdDate', val);
      } else if (lbl === 'noi cap') {
        setField('f2', 'representativeIdPlace', val);
      } else if (lbl === 'ngay sinh tl') {
        setField('f2', 'birthOrFoundDate', val);
      } else if (lbl === 'nguoi dai dien') {
        setField('f2', 'representativeName', val);
      } else if (lbl === 'chuc vu') {
        setField('f2', 'representativeTitle', val);
      } else if (lbl === 'dien thoai' || lbl === 'so dien thoai') {
        setField('f2', 'customerPhone', val);
      } else if (lbl === 'email') {
        setField('f2', 'customerEmail', val);
      } else if (lbl === 'ngan hang') {
        setField('f2', 'customerBankName', val);
      } else if (lbl === 'tai khoan') {
        setField('f2', 'customerBankAccount', val);
      } else if (lbl === 'ma so thue') {
        setField('f2', 'taxId', val);
      } else if (lbl === 'ma thanh toan') {
        setField('f2', 'paymentCode', val);
      } else if (lbl === 'ten thanh toan') {
        setField('f2', 'paymentName', val);
      } else if (lbl === 'dia chi tt' || lbl === 'dia chi ct') {
        setField('f2', 'paymentAddress', val);
      }
      // ======================== F3 CAPTURE ========================
      else if (lbl === 'dich vu') {
        setField('f3', 'onebssServiceGroup', val);
      } else if (lbl === 'loai hinh') {
        setField('f3', 'onebssServiceType', val);
      } else if (lbl === 'kieu yeu cau') {
        setField('f3', 'requestType', val);
      } else if (lbl === 'thang ck' || lbl === 'so thang') {
        const num = Number(val.replace(/[^\\d]/g, ''));
        if (num > 0) setField('f3', 'cycleMonths', String(num));
      } else if (lbl === 'ten thue bao') {
        setField('f3', 'subscriberName', val);
      } else if (lbl === 'dia chi tb' || lbl === 'dia chi ld') {
        setField('f3', 'subscriberAddress', val);
      } else if (lbl === 'ma thue bao') {
        setField('f3', 'subscriberCode', val);
      } else if (lbl === 'ma phu luc') {
        setField('f3', 'appendixCode', val);
      } else if (lbl === 'ngay ky hd' || lbl === 'ngay bat dau') {
        setField('f3', 'contractDate', val);
      } else if (lbl.includes('certificate serial')) {
        setField('f3', 'serviceSerial', val);
      } else if (lbl === 'chu quan') {
        setField('f3', 'caHostUnit', val);
      } else if (lbl === 'loai chung thu so') {
        setField('f3', 'caCertType', val);
      } else if (lbl === 'goi cuoc') {
        setField('f3', 'packageName', val);
      } else if (lbl === 'sdt lien he' || lbl === 'dien thoai lien he') {
        setField('f3', 'contactPhone', val);
      } else if (lbl === 'email lien he') {
        setField('f3', 'contactEmail', val);
      } else if (lbl === 'user name' || lbl === 'username') {
        setField('f3', 'serviceAccount', val);
      } else if (lbl === 'mst') {
        setField('f3', 'taxId', val);
      } else if (lbl.includes('phuong xa')) {
        setField('f3', 'caWard', val);
      } else if (lbl.includes('tinh thanh pho')) {
        setField('f3', 'caProvince', val);
      } else if (lbl.startsWith('ou ') || lbl === 'ou') {
        setField('f3', 'caOrgUnit', val);
      } else if (lbl.startsWith('o ') || lbl.includes('ten to chuc')) {
        setField('f3', 'caOrgName', val);
      } else if (lbl === 'ghi chu') {
        setField(activeTab, 'note', val);
      }
    }

    return partial;
  }

  let recordDebounceTimer = null;
  function schedulePassiveRecord(pushToApp) {
    if (!isLikelyOneBssPage()) return;
    if (recordDebounceTimer) clearTimeout(recordDebounceTimer);
    recordDebounceTimer = setTimeout(() => {
      const partial = scrapeOneBssScreenToDraft();
      const count =
        (partial.f2CapturedKeys ? partial.f2CapturedKeys.length : 0) +
        (partial.f3CapturedKeys ? partial.f3CapturedKeys.length : 0);
      if (count === 0) return;
      if (pushToApp) partial.autoTriggeredBySave = true;
      chrome.runtime.sendMessage(
        { type: 'MERGE_RECORDED_DRAFT', partial, broadcastToApp: Boolean(pushToApp) },
        (res) => {
          updateFloatingBarCounter(res && res.draft);
          if (pushToApp && res && res.draft) {
            showFloatingToast(
              '✓ Đã tự ghi nhớ hồ sơ OneBSS (F2+F3) & gửi sang VNPT App để tạo việc / xuất HĐ!',
              false
            );
          }
        }
      );
    }, 450);
  }

  // Passive listeners: auto-record while user enters data on OneBSS F2 & F3!
  document.addEventListener('change', () => schedulePassiveRecord(false), true);
  document.addEventListener('blur', () => schedulePassiveRecord(false), true);
  document.addEventListener(
    'click',
    (e) => {
      if (!isLikelyOneBssPage()) return;
      const btn = e.target && e.target.closest ? e.target.closest('button, a, li, [role="tab"]') : null;
      if (!btn) return;
      const txt = norm(btn.textContent || '');
      // Snapshot right before switching between F2 and F3 tabs
      if (txt.includes('khach hang f2') || txt.includes('thue bao f3')) {
        const partial = scrapeOneBssScreenToDraft();
        const count = (partial.f2CapturedKeys || []).length + (partial.f3CapturedKeys || []).length;
        if (count > 0) {
          chrome.runtime.sendMessage({ type: 'MERGE_RECORDED_DRAFT', partial }, (res) => {
            updateFloatingBarCounter(res && res.draft);
          });
        }
      }
      // Auto-capture & push + ultra-light proof screenshot after user clicks OneBSS "Ghi lại" button!
      if (txt === 'ghi lai' || txt.includes('ghi lai')) {
        schedulePassiveRecord(false);
        setTimeout(() => {
          schedulePassiveRecord(true);
          captureCompressedProofClean('save', true);
        }, 1350);
      }
      // E4 + E12: Auto-sync Payment, Total Money & compressed proof when clicking "Thanh toán" / "Thu tiền"
      if (
        txt === 'thanh toan' ||
        txt === 'thu tien' ||
        txt.includes('xac nhan thanh toan') ||
        txt.includes('thanh toan phieu') ||
        txt.includes('lap phieu thu')
      ) {
        setTimeout(() => {
          syncOneBssPaymentNow('payment_click');
        }, 1250);
      }
    },
    true
  );

  function flashControl(el, color) {
    const prevOutline = el.style.outline;
    const prevBg = el.style.backgroundColor;
    el.style.outline = '2px solid ' + (color || '#059669');
    el.style.backgroundColor = color === '#0284c7' ? '#e0f2fe' : '#ecfdf5';
    setTimeout(() => {
      el.style.outline = prevOutline;
      el.style.backgroundColor = prevBg;
    }, 2400);
  }

  function setNativeInputValue(el, value) {
    const strVal = String(value ?? '');
    if (el.tagName === 'SELECT') {
      return setSelectValueSmart(el, strVal);
    }
    const proto =
      el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    el.focus();
    if (setter) {
      setter.call(el, strVal);
    } else {
      el.value = strVal;
    }
    el.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new Event('blur', { bubbles: true }));
    flashControl(el, '#059669');
    return true;
  }

  function setSelectValueSmart(selectEl, targetText) {
    const wanted = norm(targetText);
    if (!wanted) return false;
    const options = Array.from(selectEl.options || []);
    if (options.length === 0) return false;

    const wantedTokens = wanted.split(' ').filter((w) => w.length >= 2);
    let bestOpt = null;
    let bestScore = 0;

    for (const opt of options) {
      if (opt.disabled) continue;
      const optText = norm(opt.textContent || '');
      const optVal = norm(opt.value || '');
      if (!optText || optText.startsWith('chon ')) continue;

      let score = 0;
      if (optText === wanted || optVal === wanted) {
        score = 200;
      } else if (optText.includes(wanted)) {
        score = 130 + wanted.length;
      } else if (wanted.includes(optText) && optText.length >= 4) {
        score = 110 + optText.length;
      } else if (wantedTokens.length > 0) {
        let matchedTokens = 0;
        for (const tk of wantedTokens) {
          if (optText.includes(tk)) matchedTokens += 1;
        }
        const ratio = matchedTokens / wantedTokens.length;
        if (matchedTokens >= 2 || (wantedTokens.length === 1 && matchedTokens === 1)) {
          score = Math.round(ratio * 90) + matchedTokens * 5;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        bestOpt = opt;
      }
    }

    if (!bestOpt || bestScore < 45) return false;

    selectEl.focus();
    selectEl.value = bestOpt.value;
    bestOpt.selected = true;
    selectEl.dispatchEvent(new Event('input', { bubbles: true, cancelable: true }));
    selectEl.dispatchEvent(new Event('change', { bubbles: true, cancelable: true }));
    selectEl.dispatchEvent(new Event('blur', { bubbles: true }));
    flashControl(selectEl, '#0284c7');
    return true;
  }

  const ONEBSS_RULES = [
    // TAB F2
    { tab: 'f2', key: 'contractNumber', label: 'Mã hợp đồng', exact: ['ma hop dong', 'so hop dong', 'so hd'], contains: ['ma hop dong', 'so hop dong'], negative: ['kieu hop dong', 'hoa don', 'ngay'] },
    { tab: 'f2', key: 'contractDate', label: 'Ngày yêu cầu / Ngày lập HĐ', exact: ['ngay yeu cau', 'ngay lap hd', 'ngay lap hop dong'], contains: ['ngay yeu cau', 'ngay lap hd'], negative: ['cap', 'sinh', 'het han'], fillAll: true },
    { tab: 'f2', key: 'onebssCustomerCode', label: 'Mã khách hàng', exact: ['ma khach hang', 'ma kh'], contains: ['ma khach hang'], negative: ['ten', 'loai', 'dia chi'] },
    { tab: 'f2', key: 'customerCategoryLabel', label: 'Loại khách hàng', exact: ['loai khach hang', 'loai kh'], contains: ['loai khach hang'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'customerName', label: 'Tên khách hàng', exact: ['ten khach hang', 'ten kh'], contains: ['ten khach hang'], negative: ['dai dien', 'thanh toan', 'thue bao'] },
    { tab: 'f2', key: 'customerAddress', label: 'Địa chỉ KH / NĐD / Hộ khẩu', exact: ['dia chi kh', 'dia chi khach hang', 'dia chi ndd', 'dia chi nguoi dai dien', 'ho khau'], contains: ['dia chi kh', 'dia chi ndd'], negative: ['email', 'tt', 'ct', 'bc', 'tb', 'ld'], fillAll: true },
    { tab: 'f2', key: 'docTypeLabel', label: 'Loại giấy tờ', exact: ['loai giay to'], contains: ['loai giay to'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'docNumber', label: 'Số giấy tờ', exact: ['so giay to', 'so cccd', 'cccd', 'cmnd'], contains: ['so giay to', 'so cccd'], negative: ['ngay', 'noi', 'loai'] },
    { tab: 'f2', key: 'representativeIdDate', label: 'Ngày cấp', exact: ['ngay cap'], contains: ['ngay cap'], negative: ['hk', 'ho khau', 'het han'] },
    { tab: 'f2', key: 'representativeIdPlace', label: 'Nơi cấp', exact: ['noi cap'], contains: ['noi cap'], negative: ['hk', 'ho khau'] },
    { tab: 'f2', key: 'birthOrFoundDate', label: 'Ngày sinh/TL', exact: ['ngay sinh tl', 'ngay sinh', 'ngay thanh lap'], contains: ['ngay sinh tl'], negative: ['cap'] },
    { tab: 'f2', key: 'representativeName', label: 'Người đại diện', exact: ['nguoi dai dien', 'dai dien phap luat'], contains: ['nguoi dai dien'], negative: ['dia chi', 'chuc vu', 'sdt', 'dien thoai'] },
    { tab: 'f2', key: 'representativeTitle', label: 'Chức vụ', exact: ['chuc vu', 'chuc danh'], contains: ['chuc vu'], negative: [] },
    { tab: 'f2', key: 'customerPhone', label: 'Điện thoại (KH & TT)', exact: ['dien thoai', 'so dien thoai', 'sdt'], contains: ['dien thoai', 'so dien thoai'], negative: ['fax', 'lien he'], fillAll: true },
    { tab: 'f2', key: 'customerEmail', label: 'Email (KH & TT)', exact: ['email', 'thu dien tu'], contains: ['email'], negative: ['lien he'], fillAll: true },
    { tab: 'f2', key: 'customerBankAccount', label: 'Tài khoản ngân hàng', exact: ['tai khoan', 'so tai khoan'], contains: ['tai khoan'], negative: ['chu tk', 'nguoi'], fillAll: true },
    { tab: 'f2', key: 'customerBankName', label: 'Ngân hàng', exact: ['ngan hang'], contains: ['ngan hang'], negative: ['tai khoan'], controlType: 'select', fillAll: true },
    { tab: 'f2', key: 'taxId', label: 'Mã số thuế (KH & TT)', exact: ['ma so thue', 'mst'], contains: ['ma so thue'], negative: [], fillAll: true },
    { tab: 'f2', key: 'marketingChannel', label: 'HT tiếp thị', exact: ['ht tiep thi', 'hinh thuc tiep thi'], contains: ['ht tiep thi'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'nationality', label: 'Quốc tịch', exact: ['quoc tich'], contains: ['quoc tich'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'ethnicity', label: 'Dân tộc', exact: ['dan toc'], contains: ['dan toc'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'paymentCode', label: 'Mã thanh toán', exact: ['ma thanh toan', 'ma tt'], contains: ['ma thanh toan'], negative: ['hinh thuc', 'ten'] },
    { tab: 'f2', key: 'paymentName', label: 'Tên thanh toán', exact: ['ten thanh toan', 'ten tt'], contains: ['ten thanh toan'], negative: [] },
    { tab: 'f2', key: 'paymentAddress', label: 'Địa chỉ TT / CT / BC', exact: ['dia chi tt', 'dia chi ct', 'dia chi bc', 'dia chi thanh toan', 'dia chi chung tu'], contains: ['dia chi tt', 'dia chi ct', 'dia chi bc'], negative: ['email'], fillAll: true },
    { tab: 'f2', key: 'paymentAccountHolder', label: 'Chủ TK', exact: ['chu tk', 'chu tai khoan'], contains: ['chu tk', 'chu tai khoan'], negative: [] },
    { tab: 'f2', key: 'paymentMethod', label: 'Hình thức TT', exact: ['hinh thuc tt', 'hinh thuc thanh toan'], contains: ['hinh thuc tt'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'paymentCollectionType', label: 'Hình thức TC', exact: ['hinh thuc tc'], contains: ['hinh thuc tc'], negative: [], controlType: 'select' },
    { tab: 'f2', key: 'note', label: 'Ghi chú', exact: ['ghi chu'], contains: ['ghi chu'], negative: [], fillAll: true },

    // TAB F3
    { tab: 'f3', key: 'onebssServiceGroup', label: 'Dịch vụ', exact: ['dich vu'], contains: ['dich vu'], negative: ['khac', 'loai'], controlType: 'select', delayAfterMs: 350 },
    { tab: 'f3', key: 'onebssServiceType', label: 'Loại hình', exact: ['loai hinh'], contains: ['loai hinh'], negative: [], controlType: 'select', delayAfterMs: 350 },
    { tab: 'f3', key: 'requestType', label: 'Kiểu yêu cầu', exact: ['kieu yeu cau'], contains: ['kieu yeu cau'], negative: [], controlType: 'select' },
    { tab: 'f3', key: 'cycleMonths', label: 'Tháng CK / Số tháng', exact: ['thang ck', 'so thang'], contains: ['thang ck', 'so thang'], negative: [], fillAll: true },
    { tab: 'f3', key: 'subscriberName', label: 'Tên thuê bao', exact: ['ten thue bao', 'ten tb'], contains: ['ten thue bao'], negative: [] },
    { tab: 'f3', key: 'birthOrFoundDate', label: 'Ngày sinh', exact: ['ngay sinh'], contains: ['ngay sinh'], negative: ['cap'] },
    { tab: 'f3', key: 'subscriberAddress', label: 'Địa chỉ TB / Địa chỉ LĐ', exact: ['dia chi tb', 'dia chi ld', 'dia chi thue bao', 'dia chi lap dat'], contains: ['dia chi tb', 'dia chi ld', 'dia chi lap dat'], negative: ['email'], fillAll: true },
    { tab: 'f3', key: 'subscriberCode', label: 'Mã thuê bao', exact: ['ma thue bao', 'ma tb'], contains: ['ma thue bao'], negative: ['cu', 'old'] },
    { tab: 'f3', key: 'appendixCode', label: 'Mã phụ lục', exact: ['ma phu luc'], contains: ['ma phu luc'], negative: [] },
    { tab: 'f3', key: 'contractDate', label: 'Ngày ký HĐ / Ngày bắt đầu', exact: ['ngay ky hd', 'ngay bat dau', 'ngay ky hop dong'], contains: ['ngay ky hd', 'ngay bat dau'], negative: ['ket thuc', 'het han'], fillAll: true },
    { tab: 'f3', key: 'serviceSerial', label: 'Certificate Serial Number', exact: ['certificate serial number', 'serial number', 'so serial'], contains: ['certificate serial', 'serial'], negative: ['hoa don'] },
    { tab: 'f3', key: 'caHostUnit', label: 'Chủ quản', exact: ['chu quan'], contains: ['chu quan'], negative: [], controlType: 'select' },
    { tab: 'f3', key: 'caCertType', label: 'Loại chứng thư số', exact: ['loai chung thu so'], contains: ['loai chung thu so'], negative: [], controlType: 'select' },
    { tab: 'f3', key: 'packageName', label: 'Gói cước', exact: ['goi cuoc'], contains: ['goi cuoc'], negative: ['ky thuat'], controlType: 'select' },
    { tab: 'f3', key: 'contactPhone', label: 'SĐT liên hệ', exact: ['sdt lien he', 'so dien thoai lien he', 'dien thoai lien he'], contains: ['sdt lien he', 'dien thoai lien he'], negative: [] },
    { tab: 'f3', key: 'contactEmail', label: 'Email liên hệ', exact: ['email lien he'], contains: ['email lien he'], negative: [] },
    { tab: 'f3', key: 'serviceAccount', label: 'User name', exact: ['user name', 'username', 'ten dang nhap'], contains: ['user name', 'username'], negative: [] },
    { tab: 'f3', key: 'budgetCode', label: 'Mã ngân sách', exact: ['ma ngan sach'], contains: ['ma ngan sach'], negative: [] },
    { tab: 'f3', key: 'taxId', label: 'MST', exact: ['mst', 'ma so thue'], contains: ['mst'], negative: [] },
    { tab: 'f3', key: 'caWard', label: 'L (Phường/Xã)', exact: ['l phuong xa', 'phuong xa'], contains: ['l phuong xa', 'phuong xa'], negative: [] },
    { tab: 'f3', key: 'caProvince', label: 'ST (Tỉnh/Thành phố)', exact: ['st tinh thanh pho', 'tinh thanh pho'], contains: ['st tinh thanh pho', 'tinh thanh pho'], negative: [], controlType: 'select' },
    { tab: 'f3', key: 'caOrgUnit', label: 'OU (Đơn vị trực thuộc)', exact: ['ou don vi phong ban truc thuoc', 'ou'], contains: ['ou don vi', 'phong ban truc thuoc'], negative: [] },
    { tab: 'f3', key: 'caOrgName', label: 'O (Tên tổ chức)', exact: ['o ten to chuc'], contains: ['o ten to chuc', 'ten to chuc'], negative: [] },
    { tab: 'f3', key: 'caKeyGenMode', label: 'Hình thức sinh cặp khóa', exact: ['hinh thuc sinh cap khoa'], contains: ['sinh cap khoa'], negative: [], controlType: 'select' },
    { tab: 'f3', key: 'note', label: 'Ghi chú', exact: ['ghi chu'], contains: ['ghi chu'], negative: [] },
  ];

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  function showFloatingToast(text, isWarning) {
    const id = 'vnpt-onebss-autofill-toast';
    const existing = document.getElementById(id);
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.id = id;
    div.textContent = text;
    Object.assign(div.style, {
      position: 'fixed',
      bottom: '22px',
      right: '22px',
      zIndex: '2147483647',
      background: isWarning ? '#b45309' : '#005aab',
      color: '#ffffff',
      padding: '10px 14px',
      borderRadius: '10px',
      fontSize: '12.5px',
      fontWeight: '700',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      boxShadow: '0 10px 25px rgba(15, 23, 42, 0.28)',
      maxWidth: '420px',
      lineHeight: '1.4',
    });
    document.body.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, 4200);
  }

  async function runOneBssAutoFillAsync(payload, customMap, requestedMode) {
    if (requestedMode === 'f2' || requestedMode === 'f3') {
      const current = detectActiveOneBssTab();
      if (current !== requestedMode) {
        const switched = clickOneBssTab(requestedMode);
        if (switched) await sleep(380);
      }
    }

    const activeTab =
      requestedMode === 'f2' || requestedMode === 'f3'
        ? requestedMode
        : detectActiveOneBssTab();

    const filledSummary = [];
    const usedEls = new Set();

    const hostMap = (customMap && customMap[window.location.hostname]) || {};
    for (const [fieldKey, selector] of Object.entries(hostMap)) {
      const val = String(payload[fieldKey] || '').trim();
      if (!val || !selector) continue;
      try {
        const el = document.querySelector(selector);
        if (el && isControlVisible(el, false) && !usedEls.has(el)) {
          if (setNativeInputValue(el, val)) {
            usedEls.add(el);
            filledSummary.push(fieldKey);
          }
        }
      } catch {}
    }

    const rulesToRun = ONEBSS_RULES.filter((r) => r.tab === activeTab);
    for (const rule of rulesToRun) {
      const val = String(payload[rule.key] || '').trim();
      if (!val) continue;

      const controls = collectControls(document, false).map((el) => ({
        el,
        tag: (el.tagName || '').toUpperCase(),
        primary: getControlPrimaryLabel(el),
        full: getControlFullDescriptor(el),
      }));

      const scored = [];
      for (const c of controls) {
        if (usedEls.has(c.el)) continue;
        if (rule.controlType === 'select' && c.tag !== 'SELECT') continue;
        if (rule.controlType !== 'select' && c.tag === 'SELECT') continue;
        if (!c.primary && !c.full) continue;
        if (rule.negative && rule.negative.some((neg) => c.primary.includes(neg))) continue;

        let score = 0;
        for (const ex of rule.exact || []) {
          if (c.primary === ex) score = Math.max(score, 200);
        }
        if (score === 0) {
          for (const ct of rule.contains || []) {
            if (c.primary.includes(ct)) score = Math.max(score, 120 + ct.length);
            else if (c.full.includes(ct)) score = Math.max(score, 70 + ct.length);
          }
        }
        if (score > 0) scored.push({ el: c.el, score });
      }

      if (scored.length === 0) continue;
      scored.sort((a, b) => b.score - a.score);

      const targets = rule.fillAll ? scored : [scored[0]];
      let ruleFilledCount = 0;
      for (const t of targets) {
        if (usedEls.has(t.el)) continue;
        if (setNativeInputValue(t.el, val)) {
          usedEls.add(t.el);
          ruleFilledCount += 1;
        }
      }

      if (ruleFilledCount > 0) {
        filledSummary.push(rule.label + (ruleFilledCount > 1 ? ' (×' + ruleFilledCount + ')' : ''));
        if (rule.delayAfterMs) await sleep(rule.delayAfterMs);
      }
    }

    const totalControlsFilled = usedEls.size;
    const tabLabel = activeTab === 'f3' ? 'Tab Thuê bao (F3)' : 'Tab Khách hàng (F2)';

    showFloatingToast(
      totalControlsFilled > 0
        ? '✓ OneBSS ' + tabLabel + ': Đã tự điền ' + totalControlsFilled + ' ô (' + filledSummary.slice(0, 5).join(', ') + (filledSummary.length > 5 ? '...' : '') + ')'
        : 'Chưa khớp ô trống nào trên ' + tabLabel + '. Hãy dùng 🎯 Học vị trí ô nếu cần!',
      totalControlsFilled === 0
    );

    return { ok: true, activeTab, filledCount: totalControlsFilled, filledFields: filledSummary };
  }

  function captureOneBssCodesFromPage() {
    const codes = {
      onebssTransactionCode: '',
      onebssCustomerCode: '',
      paymentCode: '',
      subscriberCode: '',
      serviceSerial: '',
      sourceUrl: window.location.href,
      capturedAt: new Date().toISOString(),
    };

    const controls = collectControls(document, true);
    for (const el of controls) {
      if (el.tagName === 'SELECT') continue;
      const val = String(el.value || '').trim();
      if (!val || val.length > 64) continue;
      const lbl = getControlPrimaryLabel(el);
      const desc = getControlFullDescriptor(el);

      if (!codes.onebssTransactionCode && (lbl === 'ma giao dich' || /(ma gd|ma giao dich|magd|ma_gd)/.test(desc))) {
        codes.onebssTransactionCode = val;
      } else if (!codes.onebssCustomerCode && (lbl === 'ma khach hang' || /(ma khach hang|ma kh|makh|ma_kh)/.test(desc))) {
        codes.onebssCustomerCode = val;
      } else if (!codes.paymentCode && (lbl === 'ma thanh toan' || /(ma thanh toan|ma tt|matt|ma_tt)/.test(desc))) {
        codes.paymentCode = val;
      } else if (!codes.subscriberCode && (lbl === 'ma thue bao' || /(ma thue bao|ma tb|matb|ma_tb)/.test(desc)) && !lbl.includes('cu')) {
        codes.subscriberCode = val;
      } else if (!codes.serviceSerial && lbl.includes('certificate serial')) {
        codes.serviceSerial = val;
      }
    }

    const foundCount = [
      codes.onebssTransactionCode,
      codes.onebssCustomerCode,
      codes.paymentCode,
      codes.subscriberCode,
    ].filter(Boolean).length;

    showFloatingToast(
      foundCount > 0
        ? '✓ Đã thu thập ' + foundCount + ' mã OneBSS và đẩy ngược về VNPT App!'
        : 'Chưa thấy MA_GD / MA_KH / MA_TT / MA_TB trên màn hình này.',
      foundCount === 0
    );

    return codes;
  }

  function buildUniqueSelector(el) {
    if (el.id) return '#' + CSS.escape(el.id);
    if (el.name) {
      const sel = el.tagName.toLowerCase() + '[name="' + CSS.escape(el.name) + '"]';
      if (document.querySelectorAll(sel).length === 1) return sel;
    }
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) {
        part = '#' + CSS.escape(cur.id);
        parts.unshift(part);
        break;
      }
      const parent = cur.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter((c) => c.tagName === cur.tagName);
        if (siblings.length > 1) part += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
      }
      parts.unshift(part);
      cur = parent;
    }
    return parts.join(' > ');
  }

  function startInteractiveFieldPicker(fieldKey, fieldLabel) {
    showFloatingToast(
      '🎯 Học vị trí ô: Hãy CLICK vào ô nhập / dropdown "' + fieldLabel + '" trên OneBSS (ESC để hủy)',
      false
    );
    let lastHover = null;

    const cleanup = () => {
      if (lastHover) lastHover.style.outline = '';
      document.removeEventListener('mouseover', onOver, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKey, true);
    };

    const onOver = (e) => {
      const t = e.target;
      if (lastHover && lastHover !== t) lastHover.style.outline = '';
      if (t && isControlVisible(t, false)) {
        t.style.outline = '2px dashed #0284c7';
        lastHover = t;
      }
    };

    const onKey = (e) => {
      if (e.key === 'Escape') {
        cleanup();
        showFloatingToast('Đã hủy chế độ học ô.', true);
      }
    };

    const onClick = (e) => {
      const t = e.target;
      if (!t || !isControlVisible(t, false)) return;
      e.preventDefault();
      e.stopPropagation();
      const selector = buildUniqueSelector(t);
      const host = window.location.hostname;
      chrome.storage.local.get(['vnptOneBssCustomMap'], (res) => {
        const map = res.vnptOneBssCustomMap || {};
        map[host] = map[host] || {};
        map[host][fieldKey] = selector;
        chrome.storage.local.set({ vnptOneBssCustomMap: map }, () => {
          cleanup();
          showFloatingToast('✓ Đã lưu vị trí ô "' + fieldLabel + '" trên ' + host + '!', false);
        });
      });
    };

    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
  }

  function snapshotAndPushDraftToApp() {
    const partial = scrapeOneBssScreenToDraft();
    chrome.runtime.sendMessage(
      { type: 'MERGE_RECORDED_DRAFT', partial, broadcastToApp: true },
      (res) => {
        const draft = (res && res.draft) || partial;
        updateFloatingBarCounter(draft);
        try {
          navigator.clipboard.writeText(DRAFT_CLIPBOARD_PREFIX + JSON.stringify(draft));
        } catch {}
        const f2c = (draft.f2CapturedKeys || []).length;
        const f3c = (draft.f3CapturedKeys || []).length;
        showFloatingToast(
          '✓ Đã gửi hồ sơ "' + (draft.customerName || draft.taxId || 'OneBSS') + '" (F2: ' + f2c + ' ô · F3: ' + f3c + ' ô) sang VNPT App để tạo việc & xuất HĐ!',
          false
        );
      }
    );
  }

  function updateFloatingBarCounter(draft) {
    const badge = document.getElementById('vnpt-onebss-rec-counter');
    if (!badge) return;
    const f2c = draft && Array.isArray(draft.f2CapturedKeys) ? draft.f2CapturedKeys.length : 0;
    const f3c = draft && Array.isArray(draft.f3CapturedKeys) ? draft.f3CapturedKeys.length : 0;
    const total = f2c + f3c;
    badge.textContent = total > 0 ? '● Nhớ F2:' + f2c + ' F3:' + f3c : '● Tự ghi nhớ';
    badge.style.color = total > 0 ? '#6ee7b7' : '#cbd5e1';
  }

  function parseMoneyDigits(raw) {
    const cleaned = String(raw || '').replace(/[^0-9]/g, '');
    const num = Number(cleaned);
    return Number.isFinite(num) && num > 0 ? num : 0;
  }

  function getTodayVN() {
    const d = new Date();
    return (
      String(d.getDate()).padStart(2, '0') +
      '/' +
      String(d.getMonth() + 1).padStart(2, '0') +
      '/' +
      d.getFullYear()
    );
  }

  function scrapeOneBssPaymentFromPage() {
    const partial = scrapeOneBssScreenToDraft();
    const controls = collectControls(document, true);
    let totalMoney = partial.totalMoney || '';
    let invoiceNo = '';
    let paymentDate = '';

    for (const el of controls) {
      const val = getControlTextValue(el);
      if (!val || val === '0') continue;
      const lbl = getControlPrimaryLabel(el);
      const desc = getControlFullDescriptor(el);

      if (
        !totalMoney &&
        (lbl === 'tong tien' ||
          lbl.includes('tong tien') ||
          lbl.includes('so tien thu') ||
          lbl.includes('tien thanh toan') ||
          lbl.includes('phai thu') ||
          desc.includes('tong tien'))
      ) {
        if (parseMoneyDigits(val) > 0) totalMoney = val;
      } else if (
        !invoiceNo &&
        (lbl.includes('so hoa don') ||
          lbl.includes('so hd') ||
          lbl.includes('so bien lai') ||
          lbl.includes('so phieu thu') ||
          lbl.includes('seri hoa don'))
      ) {
        invoiceNo = val;
      } else if (
        !paymentDate &&
        (lbl.includes('ngay thanh toan') || lbl.includes('ngay thu') || lbl.includes('ngay hoa don'))
      ) {
        paymentDate = val;
      }
    }

    return {
      sourceUrl: window.location.href,
      totalMoney: totalMoney || '',
      totalAmountNum: parseMoneyDigits(totalMoney),
      invoiceNo: invoiceNo || '',
      paymentDate: paymentDate || getTodayVN(),
      onebssTransactionCode: partial.onebssTransactionCode || '',
      onebssCustomerCode: partial.onebssCustomerCode || '',
      paymentCode: partial.paymentCode || '',
      subscriberCode: partial.subscriberCode || '',
      taxId: partial.taxId || '',
      customerName: partial.customerName || partial.subscriberName || partial.paymentName || '',
    };
  }

  async function captureCompressedProofClean(trigger, silentOnSuccess) {
    const bar = document.getElementById('vnpt-onebss-pro-bar');
    const pop = document.getElementById('vnpt-onebss-mst-popover');
    const prevBarDisplay = bar ? bar.style.display : '';
    const prevPopDisplay = pop ? pop.style.display : '';
    // Hide floating widgets briefly so screenshot is crisp & unobstructed
    if (bar) bar.style.display = 'none';
    if (pop) pop.style.display = 'none';
    await sleep(90);

    const partial = scrapeOneBssScreenToDraft();
    const res = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        {
          type: 'CAPTURE_COMPRESSED_PROOF',
          trigger: trigger || 'manual',
          broadcastToApp: true,
          meta: {
            onebssTransactionCode: partial.onebssTransactionCode || '',
            onebssCustomerCode: partial.onebssCustomerCode || '',
            paymentCode: partial.paymentCode || '',
            subscriberCode: partial.subscriberCode || '',
            taxId: partial.taxId || '',
            customerName: partial.customerName || partial.subscriberName || '',
          },
        },
        (r) => resolve(r || { ok: false })
      );
    });

    if (bar) bar.style.display = prevBarDisplay || 'flex';
    if (pop) pop.style.display = prevPopDisplay;

    if (res && res.ok && res.proof) {
      const kb = Math.max(1, Math.round((res.proof.sizeBytes || 0) / 1024));
      if (!silentOnSuccess) {
        showFloatingToast(
          '📸 Đã chụp bằng chứng siêu nhẹ (' + kb + ' KB · ' + res.proof.width + '×' + res.proof.height + ') & đẩy về VNPT App!',
          false
        );
      }
    } else if (!silentOnSuccess) {
      showFloatingToast((res && res.error) || 'Không chụp được bằng chứng màn hình.', true);
    }
    return res;
  }

  async function syncOneBssPaymentNow(trigger) {
    const payment = scrapeOneBssPaymentFromPage();
    payment.trigger = trigger || 'manual';

    const bar = document.getElementById('vnpt-onebss-pro-bar');
    const pop = document.getElementById('vnpt-onebss-mst-popover');
    const prevBarDisplay = bar ? bar.style.display : '';
    const prevPopDisplay = pop ? pop.style.display : '';
    if (bar) bar.style.display = 'none';
    if (pop) pop.style.display = 'none';
    await sleep(90);

    const res = await new Promise((resolve) => {
      chrome.runtime.sendMessage(
        { type: 'SYNC_ONEBSS_PAYMENT', payment, captureProof: true },
        (r) => resolve(r || { ok: false })
      );
    });

    if (bar) bar.style.display = prevBarDisplay || 'flex';
    if (pop) pop.style.display = prevPopDisplay;

    if (res && res.ok && res.payment) {
      const amtText = res.payment.totalAmountNum
        ? res.payment.totalAmountNum.toLocaleString('vi-VN') + 'đ'
        : 'chưa có tổng tiền';
      const proofKb =
        res.payment.proof && res.payment.proof.sizeBytes
          ? ' + ảnh ' + Math.max(1, Math.round(res.payment.proof.sizeBytes / 1024)) + ' KB'
          : '';
      showFloatingToast(
        '💰 Đã đồng bộ Thanh toán (' + amtText + proofKb + ') về VNPT App!',
        false
      );
    } else {
      showFloatingToast((res && res.error) || 'Chưa đồng bộ được Thanh toán.', true);
    }
    return res;
  }

  function getTaxIdFromOneBssPage() {
    const partial = scrapeOneBssScreenToDraft();
    const candidates = [partial.taxId, partial.docNumber];
    for (const c of candidates) {
      const clean = String(c || '').trim().replace(/\\s+/g, '');
      if (/^\\d{10}(?:-?\\d{3})?$/.test(clean)) return clean;
    }
    return '';
  }

  function splitAddressWardProvince(addr) {
    const parts = String(addr || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    let province = '';
    let ward = '';
    if (parts.length > 0) {
      const last = parts[parts.length - 1];
      province = last.replace(/^(tỉnh|tinh|thành phố|thanh pho|tp\\.?)/i, '').trim().toUpperCase();
    }
    for (const p of parts) {
      if (/^(phường|phuong|xã|xa|thị trấn|thi tran|p\\.|x\\.)/i.test(p)) {
        ward = p;
        break;
      }
    }
    return { ward, province };
  }

  async function fillOneBssFromMstResult(info) {
    if (!info || !info.customerName) return { ok: false, filledCount: 0 };
    const { ward, province } = splitAddressWardProvince(info.address || '');
    const miniPayload = {
      taxId: info.taxId || '',
      docTypeLabel: 'Giấy phép kinh doanh',
      docNumber: info.taxId || '',
      customerCategoryLabel: /hộ\\s*kinh\\s*doanh|\\bhkd\\b/i.test(info.customerName)
        ? 'Hộ kinh doanh'
        : 'Doanh nghiệp tư nhân',
      customerName: info.customerName,
      paymentName: info.customerName,
      subscriberName: info.customerName,
      customerAddress: info.address || '',
      paymentAddress: info.address || '',
      representativeAddress: info.address || '',
      subscriberAddress: info.address || '',
      representativeName: info.representativeName || '',
      customerPhone: info.phone || '',
      paymentPhone: info.phone || '',
      contactPhone: info.phone || '',
      caOrgName: info.customerName,
      caWard: ward,
      caProvince: province,
    };
    const activeTab = detectActiveOneBssTab();
    const res = await runOneBssAutoFillAsync(miniPayload, {}, activeTab);
    schedulePassiveRecord(false);
    return res;
  }

  function openQuickMstLookupPopover(initialTax) {
    const existing = document.getElementById('vnpt-onebss-mst-popover');
    if (existing) existing.remove();

    const pop = document.createElement('div');
    pop.id = 'vnpt-onebss-mst-popover';
    Object.assign(pop.style, {
      position: 'fixed',
      bottom: '64px',
      left: '16px',
      zIndex: '2147483647',
      width: '360px',
      maxWidth: 'calc(100vw - 32px)',
      background: '#0f172a',
      color: '#f8fafc',
      border: '1px solid rgba(56, 189, 248, 0.45)',
      borderRadius: '14px',
      padding: '12px',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '12px',
      boxShadow: '0 18px 40px rgba(15, 23, 42, 0.48)',
    });

    const hdr = document.createElement('div');
    Object.assign(hdr.style, {
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginBottom: '8px',
      fontWeight: '800',
      fontSize: '12.5px',
      color: '#7dd3fc',
    });
    hdr.innerHTML = '<span>🔍 Tra nhanh MST doanh nghiệp (E19)</span>';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    Object.assign(closeBtn.style, {
      border: 'none',
      background: 'rgba(255,255,255,0.12)',
      color: '#fff',
      borderRadius: '6px',
      padding: '2px 7px',
      cursor: 'pointer',
      fontWeight: '700',
    });
    closeBtn.addEventListener('click', () => pop.remove());
    hdr.appendChild(closeBtn);
    pop.appendChild(hdr);

    const formRow = document.createElement('div');
    Object.assign(formRow.style, { display: 'flex', gap: '6px', marginBottom: '8px' });
    const input = document.createElement('input');
    input.type = 'text';
    input.placeholder = 'Nhập MST 10 hoặc 13 số...';
    input.value = initialTax || getTaxIdFromOneBssPage() || '';
    Object.assign(input.style, {
      flex: '1',
      height: '32px',
      padding: '0 10px',
      borderRadius: '8px',
      border: '1px solid #334155',
      background: '#1e293b',
      color: '#fff',
      fontFamily: 'ui-monospace, monospace',
      fontSize: '12.5px',
      fontWeight: '700',
      outline: 'none',
    });
    const searchBtn = document.createElement('button');
    searchBtn.type = 'button';
    searchBtn.textContent = 'Tra cứu';
    Object.assign(searchBtn.style, {
      border: 'none',
      borderRadius: '8px',
      padding: '0 12px',
      background: '#0284c7',
      color: '#fff',
      fontWeight: '800',
      fontSize: '11.5px',
      cursor: 'pointer',
    });
    formRow.appendChild(input);
    formRow.appendChild(searchBtn);
    pop.appendChild(formRow);

    const resultBox = document.createElement('div');
    Object.assign(resultBox.style, { fontSize: '11.5px', lineHeight: '1.45', color: '#cbd5e1' });
    resultBox.textContent = 'Nhập MST (hoặc tự lấy từ ô Mã số thuế F2) rồi bấm Tra cứu.';
    pop.appendChild(resultBox);

    const runLookup = () => {
      const mst = input.value.trim();
      if (!mst) {
        resultBox.style.color = '#fcd34d';
        resultBox.textContent = 'Vui lòng nhập Mã số thuế doanh nghiệp (10 hoặc 13 số).';
        return;
      }
      searchBtn.disabled = true;
      searchBtn.textContent = 'Đang tra...';
      resultBox.style.color = '#94a3b8';
      resultBox.textContent = 'Đang kiểm tra thông tin doanh nghiệp trên cổng thuế...';

      chrome.runtime.sendMessage({ type: 'LOOKUP_MST', taxId: mst }, (res) => {
        searchBtn.disabled = false;
        searchBtn.textContent = 'Tra cứu';
        if (!res || !res.ok || !res.result) {
          resultBox.style.color = '#fca5a5';
          resultBox.textContent = (res && res.error) || 'Không tìm thấy doanh nghiệp mang MST này.';
          return;
        }
        const r = res.result;
        const statusLower = String(r.status || '').toLowerCase();
        const isInactive = /ngừng|ngung|đóng|dong|giải thể|giai the|chấm dứt|cham dut|tạm|tam/.test(statusLower);

        resultBox.innerHTML = '';
        const box = document.createElement('div');
        Object.assign(box.style, {
          background: isInactive ? 'rgba(127, 29, 29, 0.5)' : 'rgba(6, 78, 59, 0.35)',
          border: '1px solid ' + (isInactive ? '#f87171' : '#34d399'),
          borderRadius: '10px',
          padding: '9px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        });

        const statusBadge = document.createElement('div');
        statusBadge.textContent = (isInactive ? '⚠️ CẢNH BÁO: ' : '✓ ') + (r.status || 'Đang hoạt động');
        Object.assign(statusBadge.style, {
          fontSize: '10.5px',
          fontWeight: '800',
          color: isInactive ? '#fecaca' : '#6ee7b7',
        });
        box.appendChild(statusBadge);

        const nameDiv = document.createElement('div');
        nameDiv.textContent = r.customerName;
        Object.assign(nameDiv.style, { fontWeight: '800', color: '#ffffff', fontSize: '12.5px' });
        box.appendChild(nameDiv);

        if (r.address) {
          const addrDiv = document.createElement('div');
          addrDiv.textContent = '📍 ' + r.address;
          addrDiv.style.color = '#e2e8f0';
          box.appendChild(addrDiv);
        }
        if (r.representativeName) {
          const repDiv = document.createElement('div');
          repDiv.textContent = '👤 ĐDPL: ' + r.representativeName;
          repDiv.style.color = '#bae6fd';
          box.appendChild(repDiv);
        }

        const btnFill = document.createElement('button');
        btnFill.type = 'button';
        btnFill.textContent = '⚡ Điền ngay vào OneBSS (F2 / F3)';
        Object.assign(btnFill.style, {
          marginTop: '6px',
          border: 'none',
          borderRadius: '8px',
          padding: '7px 10px',
          background: '#059669',
          color: '#fff',
          fontWeight: '800',
          fontSize: '11.5px',
          cursor: 'pointer',
        });
        btnFill.addEventListener('click', async () => {
          await fillOneBssFromMstResult(r);
          pop.remove();
        });
        box.appendChild(btnFill);
        resultBox.appendChild(box);
      });
    };

    searchBtn.addEventListener('click', runLookup);
    input.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter') {
        ev.preventDefault();
        runLookup();
      }
    });

    document.body.appendChild(pop);
    input.focus();
    if (input.value.trim().length >= 10) {
      runLookup();
    }
  }

  function toggleOneBssFloatingBar(forceShow) {
    const existing = document.getElementById('vnpt-onebss-pro-bar');
    if (existing) {
      if (!forceShow) existing.remove();
      return;
    }

    const bar = document.createElement('div');
    bar.id = 'vnpt-onebss-pro-bar';
    Object.assign(bar.style, {
      position: 'fixed',
      bottom: '16px',
      left: '16px',
      zIndex: '2147483646',
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '5px',
      padding: '6px 9px',
      borderRadius: '12px',
      background: 'rgba(15, 23, 42, 0.94)',
      color: '#fff',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '11px',
      fontWeight: '700',
      boxShadow: '0 10px 28px rgba(15,23,42,0.38)',
      backdropFilter: 'blur(6px)',
    });

    const mkBtn = (text, bg, onClick, title) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      if (title) b.title = title;
      Object.assign(b.style, {
        border: 'none',
        borderRadius: '7px',
        padding: '5px 8px',
        background: bg,
        color: '#fff',
        fontWeight: '700',
        fontSize: '11px',
        cursor: 'pointer',
      });
      b.addEventListener('click', onClick);
      return b;
    };

    const counter = document.createElement('span');
    counter.id = 'vnpt-onebss-rec-counter';
    counter.textContent = '● Tự ghi nhớ';
    counter.style.color = '#cbd5e1';
    counter.style.marginRight = '3px';
    counter.style.cursor = 'pointer';
    counter.title = 'Tự động ghi nhớ thông tin khi bạn nhập mục F2 & F3. Bấm để quét ngay.';
    counter.addEventListener('click', () => schedulePassiveRecord(false));
    bar.appendChild(counter);

    bar.appendChild(
      mkBtn(
        '📤 Gửi tạo việc',
        '#059669',
        snapshotAndPushDraftToApp,
        'Gửi toàn bộ thông tin F2 + F3 về VNPT App để tạo việc & xuất HĐ Word (Alt+Shift+S)'
      )
    );

    bar.appendChild(
      mkBtn(
        '💰 Thanh toán',
        '#d97706',
        () => syncOneBssPaymentNow('manual'),
        'Đồng bộ Tổng tiền, Ngày thanh toán, Số HĐ & chụp bằng chứng nén nhẹ về App (Alt+Shift+P)'
      )
    );

    bar.appendChild(
      mkBtn(
        '📸 Chụp',
        '#7c3aed',
        () => captureCompressedProofClean('manual', false),
        'Chụp màn hình bằng chứng & tự nén siêu nhẹ <= 56 KB đẩy về App (Alt+Shift+E)'
      )
    );

    bar.appendChild(
      mkBtn(
        '🔍 Tra MST',
        '#0891b2',
        () => openQuickMstLookupPopover(),
        'Tra nhanh thông tin & tình trạng hoạt động doanh nghiệp theo MST (Alt+Shift+T)'
      )
    );

    const runWithStored = (mode) => {
      chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
        if (!res || !res.payload) {
          showFloatingToast('Chưa có hợp đồng đẩy từ VNPT App sang OneBSS.', true);
          return;
        }
        runOneBssAutoFillAsync(res.payload, res.customMap || {}, mode);
      });
    };

    bar.appendChild(mkBtn('⚡ F2', '#005aab', () => runWithStored('f2'), 'Điền Tab F2 từ App (Alt+Shift+1)'));
    bar.appendChild(mkBtn('⚡ F3', '#0284c7', () => runWithStored('f3'), 'Điền Tab F3 từ App (Alt+Shift+2)'));
    bar.appendChild(mkBtn('✕', 'rgba(255,255,255,0.16)', () => bar.remove(), 'Ẩn thanh nổi'));

    document.body.appendChild(bar);

    chrome.runtime.sendMessage({ type: 'GET_RECORDED_DRAFT' }, (res) => {
      if (res && res.draft) updateFloatingBarCounter(res.draft);
    });
  }

  // Keyboard shortcuts on OneBSS:
  // Alt+Shift+S: Push F2+F3 draft | Alt+Shift+P: Sync Payment (E4)
  // Alt+Shift+E: Compressed Proof Screenshot (E12) | Alt+Shift+T: Quick MST Lookup (E19)
  // Alt+Shift+1: Fill F2 | Alt+Shift+2: Fill F3 | Alt+Shift+C: Capture 4 codes
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || !e.shiftKey) return;
    if (e.key === 'S' || e.key === 's') {
      e.preventDefault();
      snapshotAndPushDraftToApp();
    } else if (e.key === 'P' || e.key === 'p') {
      e.preventDefault();
      syncOneBssPaymentNow('manual');
    } else if (e.key === 'E' || e.key === 'e') {
      e.preventDefault();
      captureCompressedProofClean('manual', false);
    } else if (e.key === 'T' || e.key === 't') {
      e.preventDefault();
      openQuickMstLookupPopover();
    } else if (e.key === '1' || e.key === '!') {
      e.preventDefault();
      chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
        if (res && res.payload) runOneBssAutoFillAsync(res.payload, res.customMap || {}, 'f2');
      });
    } else if (e.key === '2' || e.key === '@') {
      e.preventDefault();
      chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
        if (res && res.payload) runOneBssAutoFillAsync(res.payload, res.customMap || {}, 'f3');
      });
    } else if (e.key === 'C' || e.key === 'c') {
      e.preventDefault();
      const codes = captureOneBssCodesFromPage();
      if (codes.onebssTransactionCode || codes.onebssCustomerCode || codes.paymentCode || codes.subscriberCode) {
        chrome.runtime.sendMessage({ type: 'PUSH_CAPTURED_TO_APP', codes });
      }
    }
  });

  // Always auto-show floating recorder bar on OneBSS pages!
  setTimeout(() => {
    if (isLikelyOneBssPage()) {
      toggleOneBssFloatingBar(true);
      schedulePassiveRecord(false);
    }
  }, 1100);
})();
`;

const POPUP_CSS = `* { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
body { width: 400px; background: #f8fafc; color: #0f172a; font-size: 12px; }
.header { background: linear-gradient(135deg, #005aab, #0284c7); color: #fff; padding: 11px 14px; }
.header-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.title { font-size: 13.5px; font-weight: 800; }
.ver { font-size: 10px; background: rgba(255,255,255,0.22); padding: 2px 7px; border-radius: 99px; font-weight: 700; }
.sub { font-size: 11px; color: #e0f2fe; margin-top: 2px; }
.mode-tabs { display: grid; grid-template-columns: 1fr 1fr; background: #e2e8f0; padding: 3px; gap: 3px; }
.mode-tab { border: none; border-radius: 7px; padding: 7px 6px; font-size: 11.5px; font-weight: 800; color: #475569; background: transparent; cursor: pointer; }
.mode-tab.active { background: #fff; color: #005aab; box-shadow: 0 1px 3px rgba(15,23,42,0.12); }
.body { padding: 11px; display: flex; flex-direction: column; gap: 9px; max-height: 520px; overflow-y: auto; }
.panel { display: none; flex-direction: column; gap: 9px; }
.panel.active { display: flex; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 10px; }
.card-rec { background: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; padding: 9px 10px; }
.cust-name { font-size: 13px; font-weight: 800; color: #0f172a; }
.cust-meta { font-size: 11px; color: #475569; margin-top: 2px; font-family: ui-monospace, monospace; }
.pill-row { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 5px; }
.pill { font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 99px; }
.pill-f2 { background: #dbeafe; color: #1d4ed8; }
.pill-f3 { background: #d1fae5; color: #065f46; }
.empty { text-align: center; padding: 12px 8px; color: #64748b; font-size: 11.5px; line-height: 1.45; }
.btn { width: 100%; border: none; border-radius: 9px; padding: 8.5px 10px; font-weight: 800; font-size: 11.5px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px; transition: opacity 0.15s; }
.btn:hover { opacity: 0.92; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary { background: #005aab; color: #fff; }
.btn-sky { background: #0284c7; color: #fff; }
.btn-emerald { background: #059669; color: #fff; }
.btn-amber { background: #d97706; color: #fff; }
.btn-violet { background: #7c3aed; color: #fff; }
.btn-outline { background: #fff; color: #334155; border: 1px solid #cbd5e1; font-weight: 700; font-size: 11px; padding: 6.5px 8px; }
.row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px; }
.mst-bar { display: flex; gap: 5px; }
.mst-input { flex: 1; height: 30px; padding: 0 8px; border-radius: 7px; border: 1px solid #cbd5e1; font-size: 11.5px; font-family: ui-monospace, monospace; font-weight: 700; }
.mst-result { margin-top: 6px; padding: 7px 8px; border-radius: 8px; font-size: 11px; line-height: 1.4; display: none; }
.mst-result.ok { display: block; background: #ecfdf5; border: 1px solid #86efac; color: #064e3b; }
.mst-result.danger { display: block; background: #fef2f2; border: 1px solid #fca5a5; color: #7f1d1d; }
.proof-mini { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 8px; background: #f5f3ff; border: 1px solid #ddd6fe; font-size: 10.5px; color: #4c1d95; }
.proof-thumb { width: 54px; height: 34px; object-fit: cover; border-radius: 5px; border: 1px solid #c4b5fd; }
.status { font-size: 11px; font-weight: 600; padding: 7px 9px; border-radius: 8px; display: none; line-height: 1.4; }
.status.ok { display: block; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
.status.warn { display: block; background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
.section-hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.section-title { font-size: 10.5px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.03em; }
.tabs { display: inline-flex; background: #f1f5f9; border-radius: 7px; padding: 2px; gap: 2px; }
.tab-btn { border: none; background: transparent; padding: 3px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700; color: #475569; cursor: pointer; }
.tab-btn.active { background: #005aab; color: #fff; }
.picker-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; max-height: 145px; overflow-y: auto; }
.picker-btn { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px 6px; font-size: 10.5px; font-weight: 600; color: #1e293b; cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.picker-btn:hover { background: #e0f2fe; border-color: #38bdf8; color: #005aab; }
.picker-btn.taught { background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }
.fields-preview { max-height: 140px; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; margin-top: 7px; }
.field-line { display: flex; justify-content: space-between; gap: 8px; padding: 3.5px 6px; border-radius: 6px; background: #fff; border: 1px solid #e2e8f0; cursor: pointer; }
.field-line:hover { background: #eff6ff; border-color: #93c5fd; }
.fl-k { font-size: 10px; font-weight: 700; color: #64748b; }
.fl-v { font-size: 10.5px; font-weight: 700; color: #0f172a; text-align: right; max-width: 230px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link-reset { border: none; background: transparent; color: #dc2626; font-size: 10px; font-weight: 700; cursor: pointer; text-decoration: underline; }
.shortcuts { font-size: 10px; color: #64748b; }
`;

const POPUP_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>VNPT OneBSS Pro</title>
  <link rel="stylesheet" href="popup.css" />
</head>
<body>
  <div class="header">
    <div class="header-top">
      <div class="title">VNPT OneBSS Pro (v4 Toàn diện)</div>
      <span class="ver">v${ONEBSS_EXTENSION_VERSION}</span>
    </div>
    <div class="sub">F2+F3 → Tạo việc · Đồng bộ Thanh toán · Chụp nén nhẹ · Tra MST</div>
  </div>

  <div class="mode-tabs">
    <button type="button" id="modeTabRecord" class="mode-tab active">📤 Ghi nhớ · TT · Tra MST</button>
    <button type="button" id="modeTabFill" class="mode-tab">⚡ Điền App → OneBSS</button>
  </div>

  <div class="body">
    <div id="statusBox" class="status"></div>

    <!-- PANEL 1: RECORD F2+F3 + E4 PAYMENT + E12 PROOF + E19 MST LOOKUP -->
    <div id="panelRecord" class="panel active">
      <!-- E19: Quick MST Enterprise Lookup -->
      <div class="card">
        <div class="section-hdr" style="margin-bottom:4px;">
          <div class="section-title">🔍 Tra nhanh MST doanh nghiệp (E19)</div>
        </div>
        <div class="mst-bar">
          <input id="mstLookupInput" class="mst-input" placeholder="Nhập MST 10 hoặc 13 số..." />
          <button id="btnLookupMst" class="btn btn-sky" style="width:auto;padding:0 11px;height:30px;">Tra MST</button>
        </div>
        <div id="mstResultBox" class="mst-result"></div>
      </div>

      <div id="recordedCard" class="card-rec">
        <div class="empty">Khi bạn nhập trên OneBSS mục <b>Khách hàng (F2)</b> và <b>Thuê bao (F3)</b>, Extension tự động ghi nhớ tại đây để tạo công việc &amp; xuất hợp đồng.</div>
      </div>

      <button id="btnPushDraftToApp" class="btn btn-emerald" disabled>
        🚀 Gửi về App → Tạo công việc &amp; Xuất Hợp đồng
      </button>

      <!-- E4 + E12 Quick Actions -->
      <div class="row-2">
        <button id="btnSyncPayment" class="btn btn-amber">💰 Đồng bộ Thanh toán</button>
        <button id="btnCaptureProof" class="btn btn-violet">📸 Chụp nén nhẹ</button>
      </div>

      <div id="proofPreviewRow" class="proof-mini" style="display:none;">
        <img id="proofThumb" class="proof-thumb" alt="Bằng chứng OneBSS" />
        <div id="proofMeta" style="flex:1;min-width:0;"></div>
      </div>

      <div class="row-3">
        <button id="btnScrapeNow" class="btn btn-outline">🔄 Quét F2/F3</button>
        <button id="btnFloatingBar1" class="btn btn-outline">📌 Thanh nổi</button>
        <button id="btnClearRecorded" class="btn btn-outline">🗑 Xóa nhớ</button>
      </div>

      <div class="card">
        <div class="shortcuts">
          <b>Phím tắt:</b> <b>Alt+Shift+S</b> (Gửi tạo việc) · <b>Alt+Shift+P</b> (Đồng bộ TT) · <b>Alt+Shift+E</b> (Chụp nén &le;56KB) · <b>Alt+Shift+T</b> (Tra MST).
        </div>
      </div>
    </div>

    <!-- PANEL 2: AUTO-FILL FROM APP -> ONEBSS -->
    <div id="panelFill" class="panel">
      <div id="contractCard" class="card">
        <div class="empty">Chưa có hợp đồng đẩy từ VNPT App.<br/>Mở Chi tiết HĐ → bấm <b>Auto-Fill OneBSS</b> → <b>Đẩy sang Extension</b>.</div>
      </div>

      <div class="row-2">
        <button id="btnFillF2" class="btn btn-primary" disabled>⚡ Điền F2 (KH &amp; TT)</button>
        <button id="btnFillF3" class="btn btn-sky" disabled>⚡ Điền F3 (TB &amp; CA)</button>
      </div>

      <button id="btnCaptureCodes" class="btn btn-emerald">
        📥 Lấy MA_GD / MA_KH / MA_TT / MA_TB về App
      </button>

      <div class="row-2">
        <button id="btnPasteClipboard" class="btn btn-outline">📋 Dán HĐ từ Clipboard</button>
        <button id="btnClear" class="btn btn-outline">🗑 Xóa bộ nhớ tạm</button>
      </div>

      <div class="card">
        <div class="section-hdr">
          <div class="section-title">🎯 Học vị trí ô (Input &amp; Dropdown)</div>
          <div class="tabs">
            <button type="button" id="tabPickerF2" class="tab-btn active">F2 KH/TT</button>
            <button type="button" id="tabPickerF3" class="tab-btn">F3 TB/CA</button>
          </div>
        </div>
        <div class="picker-grid" id="pickerGrid"></div>
        <div style="margin-top:6px;display:flex;justify-content:space-between;align-items:center;">
          <span class="shortcuts">Alt+Shift+1 (F2) · Alt+Shift+2 (F3)</span>
          <button type="button" id="btnResetMap" class="link-reset">Xóa ô học</button>
        </div>
      </div>
    </div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;

const POPUP_JS = `// VNPT OneBSS Pro v3 — Popup Controller
const CLIPBOARD_PREFIX = '${ONEBSS_CLIPBOARD_PREFIX}';
const DRAFT_CLIPBOARD_PREFIX = '${ONEBSS_DRAFT_CLIPBOARD_PREFIX}';

const PICKER_FIELDS_F2 = [
  ['contractNumber', 'Mã hợp đồng'],
  ['onebssCustomerCode', 'Mã khách hàng'],
  ['customerCategoryLabel', 'Loại khách hàng'],
  ['customerName', 'Tên khách hàng'],
  ['customerAddress', 'Địa chỉ KH'],
  ['docTypeLabel', 'Loại giấy tờ'],
  ['docNumber', 'Số giấy tờ'],
  ['representativeIdDate', 'Ngày cấp'],
  ['representativeIdPlace', 'Nơi cấp'],
  ['birthOrFoundDate', 'Ngày sinh/TL'],
  ['representativeName', 'Người đại diện'],
  ['representativeTitle', 'Chức vụ'],
  ['customerPhone', 'Điện thoại'],
  ['customerEmail', 'Email'],
  ['taxId', 'Mã số thuế'],
  ['paymentName', 'Tên thanh toán'],
  ['paymentAddress', 'Địa chỉ TT'],
  ['customerBankAccount', 'Tài khoản NH'],
];

const PICKER_FIELDS_F3 = [
  ['onebssServiceGroup', 'Dịch vụ'],
  ['onebssServiceType', 'Loại hình'],
  ['requestType', 'Kiểu yêu cầu'],
  ['cycleMonths', 'Tháng CK / Số tháng'],
  ['subscriberName', 'Tên thuê bao'],
  ['subscriberAddress', 'Địa chỉ TB / LĐ'],
  ['subscriberCode', 'Mã thuê bao'],
  ['appendixCode', 'Mã phụ lục'],
  ['contractDate', 'Ngày ký / Bắt đầu'],
  ['serviceSerial', 'Certificate Serial'],
  ['caHostUnit', 'Chủ quản'],
  ['caCertType', 'Loại chứng thư số'],
  ['packageName', 'Gói cước'],
  ['contactPhone', 'SĐT liên hệ'],
  ['contactEmail', 'Email liên hệ'],
  ['serviceAccount', 'User name'],
  ['taxId', 'MST (CA)'],
  ['caWard', 'L (Phường/Xã)'],
  ['caProvince', 'ST (Tỉnh/TP)'],
  ['caOrgUnit', 'OU (Đơn vị)'],
  ['caOrgName', 'O (Tên tổ chức)'],
  ['caKeyGenMode', 'Sinh cặp khóa'],
];

let activePayload = null;
let recordedDraft = null;
let currentCustomMap = {};
let activeHost = '';
let pickerTab = 'f2';

function setStatus(msg, isWarn) {
  const el = document.getElementById('statusBox');
  el.textContent = msg;
  el.className = 'status ' + (isWarn ? 'warn' : 'ok');
}

function renderRecordedDraft(draft) {
  recordedDraft = draft;
  const card = document.getElementById('recordedCard');
  const btnPush = document.getElementById('btnPushDraftToApp');
  const f2Count = draft && Array.isArray(draft.f2CapturedKeys) ? draft.f2CapturedKeys.length : 0;
  const f3Count = draft && Array.isArray(draft.f3CapturedKeys) ? draft.f3CapturedKeys.length : 0;

  if (!draft || (f2Count === 0 && f3Count === 0)) {
    card.innerHTML =
      '<div class="empty">Chưa có dữ liệu ghi nhớ.<br/>Hãy nhập thông tin ở mục <b>Khách hàng (F2)</b> và <b>Thuê bao (F3)</b> trên OneBSS — hoặc bấm <b>📸 Quét trang này</b>.</div>';
    btnPush.disabled = true;
    return;
  }

  btnPush.disabled = false;
  card.innerHTML = '';

  const nameEl = document.createElement('div');
  nameEl.className = 'cust-name';
  nameEl.textContent = draft.customerName || draft.subscriberName || draft.paymentName || 'Hồ sơ OneBSS đang nhập';
  card.appendChild(nameEl);

  const pills = document.createElement('div');
  pills.className = 'pill-row';
  pills.innerHTML =
    '<span class="pill pill-f2">F2 Khách hàng/TT: ' + f2Count + ' ô</span>' +
    '<span class="pill pill-f3">F3 Thuê bao/CA: ' + f3Count + ' ô</span>';
  card.appendChild(pills);

  const rows = [
    ['MST / Số GT', [draft.taxId, draft.docNumber].filter(Boolean).join(' · ')],
    ['Địa chỉ', draft.customerAddress || draft.subscriberAddress || draft.paymentAddress],
    ['ĐDPL / Chức vụ', [draft.representativeName, draft.representativeTitle].filter(Boolean).join(' · ')],
    ['SĐT / Email', [draft.customerPhone || draft.contactPhone, draft.customerEmail || draft.contactEmail].filter(Boolean).join(' · ')],
    ['Loại hình / Gói', [draft.onebssServiceType, draft.packageName].filter(Boolean).join(' · ')],
    ['Chu kỳ / CTS', [draft.cycleMonths ? draft.cycleMonths + ' tháng' : '', draft.caCertType].filter(Boolean).join(' · ')],
    ['MA_GD / MA_KH', [draft.onebssTransactionCode, draft.onebssCustomerCode].filter(Boolean).join(' · ')],
    ['MA_TT / MA_TB', [draft.paymentCode, draft.subscriberCode].filter(Boolean).join(' · ')],
    ['Số HĐ / Phụ lục', draft.contractNumber || draft.appendixCode],
  ].filter(([, v]) => Boolean(v));

  if (rows.length > 0) {
    const list = document.createElement('div');
    list.className = 'fields-preview';
    for (const [k, v] of rows) {
      const row = document.createElement('div');
      row.className = 'field-line';
      row.innerHTML = '<span class="fl-k"></span><span class="fl-v"></span>';
      row.querySelector('.fl-k').textContent = k;
      row.querySelector('.fl-v').textContent = v;
      list.appendChild(row);
    }
    card.appendChild(list);
  }
}

function renderPickerGrid() {
  const grid = document.getElementById('pickerGrid');
  grid.innerHTML = '';
  const list = pickerTab === 'f3' ? PICKER_FIELDS_F3 : PICKER_FIELDS_F2;
  const hostMap = (activeHost && currentCustomMap[activeHost]) || {};

  for (const [key, label] of list) {
    const btn = document.createElement('button');
    const isTaught = Boolean(hostMap[key]);
    btn.className = 'picker-btn' + (isTaught ? ' taught' : '');
    btn.textContent = (isTaught ? '✓ ' : '🎯 ') + label;
    btn.addEventListener('click', async () => {
      const tab = await getActiveTab();
      if (!tab || !tab.id) return;
      await ensureBridgeInjected(tab.id);
      chrome.tabs.sendMessage(
        tab.id,
        { type: 'START_FIELD_PICKER', fieldKey: key, fieldLabel: label },
        () => window.close()
      );
    });
    grid.appendChild(btn);
  }
}

function renderContract(payload) {
  activePayload = payload;
  const card = document.getElementById('contractCard');
  const btnF2 = document.getElementById('btnFillF2');
  const btnF3 = document.getElementById('btnFillF3');

  if (!payload) {
    card.innerHTML =
      '<div class="empty">Chưa có hợp đồng đẩy từ VNPT App.<br/>Mở Chi tiết HĐ → bấm <b>Auto-Fill OneBSS</b> → <b>Đẩy sang Extension</b>.</div>';
    btnF2.disabled = true;
    btnF3.disabled = true;
    return;
  }

  btnF2.disabled = false;
  btnF3.disabled = false;

  card.innerHTML = '';
  const nameEl = document.createElement('div');
  nameEl.className = 'cust-name';
  nameEl.textContent = payload.customerName || 'Khách hàng VNPT';
  card.appendChild(nameEl);

  const metaEl = document.createElement('div');
  metaEl.className = 'cust-meta';
  metaEl.textContent = [payload.taxId ? 'MST: ' + payload.taxId : '', payload.onebssServiceType || payload.service]
    .filter(Boolean)
    .join(' · ');
  card.appendChild(metaEl);
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function ensureBridgeInjected(tabId) {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['bridge.js'] });
  } catch {}
}

async function triggerFill(mode) {
  if (!activePayload) return;
  const tab = await getActiveTab();
  if (!tab || !tab.id) return;
  await ensureBridgeInjected(tab.id);
  chrome.storage.local.get(['vnptOneBssCustomMap'], (store) => {
    chrome.tabs.sendMessage(
      tab.id,
      { type: 'RUN_ONEBSS_AUTOFILL', mode, payload: activePayload, customMap: store.vnptOneBssCustomMap || {} },
      (res) => {
        if (chrome.runtime.lastError) {
          setStatus('Hãy chuyển sang tab OneBSS trước khi bấm Tự điền!', true);
          return;
        }
        if (res && res.filledCount > 0) {
          setStatus('✓ Đã tự điền ' + res.filledCount + ' ô vào OneBSS!', false);
        } else {
          setStatus('Chưa khớp ô nào trên trang này. Hãy dùng 🎯 Học vị trí ô.', true);
        }
      }
    );
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const tab = await getActiveTab();
  if (tab && tab.url) {
    try { activeHost = new URL(tab.url).hostname; } catch {}
  }

  // Switch top mode tabs
  const setMode = (m) => {
    document.getElementById('modeTabRecord').classList.toggle('active', m === 'record');
    document.getElementById('modeTabFill').classList.toggle('active', m === 'fill');
    document.getElementById('panelRecord').classList.toggle('active', m === 'record');
    document.getElementById('panelFill').classList.toggle('active', m === 'fill');
  };
  document.getElementById('modeTabRecord').addEventListener('click', () => setMode('record'));
  document.getElementById('modeTabFill').addEventListener('click', () => setMode('fill'));

  function renderProofMini(proof) {
    const row = document.getElementById('proofPreviewRow');
    const thumb = document.getElementById('proofThumb');
    const meta = document.getElementById('proofMeta');
    if (!proof || !proof.dataUrl) {
      row.style.display = 'none';
      return;
    }
    row.style.display = 'flex';
    thumb.src = proof.dataUrl;
    const kb = Math.max(1, Math.round((proof.sizeBytes || 0) / 1024));
    meta.innerHTML =
      '<b>✓ Ảnh bằng chứng nén nhẹ (' + kb + ' KB)</b><br/>' +
      '<span>' + (proof.width || '') + '×' + (proof.height || '') + ' · ' + (proof.fileName || '') + '</span>';
  }

  chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
    currentCustomMap = (res && res.customMap) || {};
    renderContract((res && res.payload) || null);
    renderRecordedDraft((res && res.recordedDraft) || null);
    renderProofMini((res && res.lastProof) || null);
    renderPickerGrid();
  });

  // Auto-scrape current OneBSS tab + prefill MST right when popup opens!
  if (tab && tab.id) {
    await ensureBridgeInjected(tab.id);
    chrome.tabs.sendMessage(tab.id, { type: 'SCRAPE_ONEBSS_DRAFT', pushToApp: false }, (res) => {
      if (!chrome.runtime.lastError && res && res.draft) {
        renderRecordedDraft(res.draft);
        const mstInput = document.getElementById('mstLookupInput');
        if (mstInput && !mstInput.value && res.draft.taxId) {
          mstInput.value = res.draft.taxId;
        }
      }
    });
  }

  // E19: Quick MST lookup inside Popup
  const runPopupMstLookup = () => {
    const mstInput = document.getElementById('mstLookupInput');
    const box = document.getElementById('mstResultBox');
    const btn = document.getElementById('btnLookupMst');
    const mst = (mstInput && mstInput.value || '').trim();
    if (!mst) {
      setStatus('Nhập Mã số thuế doanh nghiệp (10 hoặc 13 số) để tra cứu.', true);
      return;
    }
    btn.disabled = true;
    btn.textContent = '...';
    chrome.runtime.sendMessage({ type: 'LOOKUP_MST', taxId: mst }, (res) => {
      btn.disabled = false;
      btn.textContent = 'Tra MST';
      if (!res || !res.ok || !res.result) {
        box.style.display = 'none';
        setStatus((res && res.error) || 'Không tìm thấy doanh nghiệp mang MST này.', true);
        return;
      }
      const r = res.result;
      const isInactive = /ngừng|ngung|đóng|dong|giải thể|giai the|chấm dứt|cham dut|tạm|tam/i.test(r.status || '');
      box.className = 'mst-result ' + (isInactive ? 'danger' : 'ok');
      box.innerHTML = '';

      const st = document.createElement('div');
      st.style.fontWeight = '800';
      st.textContent = (isInactive ? '⚠️ ' : '✓ ') + (r.status || 'Đang hoạt động');
      box.appendChild(st);

      const nm = document.createElement('div');
      nm.style.fontWeight = '800';
      nm.style.marginTop = '2px';
      nm.textContent = r.customerName;
      box.appendChild(nm);

      if (r.address) {
        const ad = document.createElement('div');
        ad.style.marginTop = '2px';
        ad.textContent = '📍 ' + r.address;
        box.appendChild(ad);
      }
      if (r.representativeName) {
        const rp = document.createElement('div');
        rp.textContent = '👤 ĐDPL: ' + r.representativeName;
        box.appendChild(rp);
      }

      const fillBtn = document.createElement('button');
      fillBtn.type = 'button';
      fillBtn.className = 'btn btn-emerald';
      fillBtn.style.marginTop = '6px';
      fillBtn.style.padding = '6px 8px';
      fillBtn.textContent = '⚡ Điền ngay vào OneBSS (F2 / F3)';
      fillBtn.addEventListener('click', async () => {
        const t = await getActiveTab();
        if (!t || !t.id) return;
        await ensureBridgeInjected(t.id);
        chrome.tabs.sendMessage(t.id, { type: 'FILL_FROM_MST_RESULT', result: r }, (fRes) => {
          if (!chrome.runtime.lastError && fRes && fRes.filledCount > 0) {
            setStatus('✓ Đã điền ' + fRes.filledCount + ' ô từ MST ' + r.taxId + ' vào OneBSS!', false);
          } else {
            setStatus('Hãy mở đúng tab OneBSS (F2 hoặc F3) để điền thông tin MST.', true);
          }
        });
      });
      box.appendChild(fillBtn);
    });
  };
  document.getElementById('btnLookupMst').addEventListener('click', runPopupMstLookup);
  document.getElementById('mstLookupInput').addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      runPopupMstLookup();
    }
  });

  // E4: Sync Payment from Popup
  document.getElementById('btnSyncPayment').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (!t || !t.id) return;
    await ensureBridgeInjected(t.id);
    chrome.tabs.sendMessage(t.id, { type: 'SYNC_PAYMENT_NOW', trigger: 'manual' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok || !res.payment) {
        setStatus('Hãy mở tab OneBSS đang có Tổng tiền / Thanh toán rồi thử lại.', true);
        return;
      }
      if (res.payment.proof) renderProofMini(res.payment.proof);
      const amt = res.payment.totalAmountNum
        ? res.payment.totalAmountNum.toLocaleString('vi-VN') + 'đ'
        : 'đã ghi nhận ngày thanh toán';
      setStatus('✓ Đã đồng bộ Thanh toán (' + amt + ') + ảnh nén nhẹ về VNPT App!', false);
    });
  });

  // E12: Capture ultra-light compressed proof screenshot from Popup
  document.getElementById('btnCaptureProof').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (!t || !t.id) return;
    await ensureBridgeInjected(t.id);
    chrome.tabs.sendMessage(t.id, { type: 'CAPTURE_PROOF_NOW', trigger: 'manual' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.ok || !res.proof) {
        setStatus((res && res.error) || 'Không chụp được ảnh màn hình tab hiện tại.', true);
        return;
      }
      renderProofMini(res.proof);
      const kb = Math.max(1, Math.round((res.proof.sizeBytes || 0) / 1024));
      setStatus('✓ Đã chụp & nén ảnh bằng chứng còn ' + kb + ' KB và gửi về VNPT App!', false);
    });
  });

  document.getElementById('btnScrapeNow').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (!t || !t.id) return;
    await ensureBridgeInjected(t.id);
    chrome.tabs.sendMessage(t.id, { type: 'SCRAPE_ONEBSS_DRAFT', pushToApp: false }, (res) => {
      if (chrome.runtime.lastError || !res || !res.draft) {
        setStatus('Hãy mở đúng tab OneBSS (F2 hoặc F3) rồi bấm Quét lại.', true);
        return;
      }
      renderRecordedDraft(res.draft);
      const f2c = (res.draft.f2CapturedKeys || []).length;
      const f3c = (res.draft.f3CapturedKeys || []).length;
      setStatus('✓ Đã quét & gộp dữ liệu (F2: ' + f2c + ' ô · F3: ' + f3c + ' ô)!', false);
    });
  });

  document.getElementById('btnPushDraftToApp').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (t && t.id) {
      await ensureBridgeInjected(t.id);
      chrome.tabs.sendMessage(t.id, { type: 'SCRAPE_ONEBSS_DRAFT', pushToApp: true }, async (res) => {
        const finalDraft = (res && res.draft) || recordedDraft;
        if (!finalDraft) return;
        renderRecordedDraft(finalDraft);
        chrome.runtime.sendMessage({ type: 'PUSH_RECORDED_DRAFT_TO_APP', draft: finalDraft }, async () => {
          try {
            await navigator.clipboard.writeText(DRAFT_CLIPBOARD_PREFIX + JSON.stringify(finalDraft));
          } catch {}
          setStatus('✓ Đã gửi hồ sơ F2+F3 sang VNPT App (và copy dự phòng)! Chuyển sang App để Tạo việc & Xuất HĐ.', false);
        });
      });
    } else if (recordedDraft) {
      chrome.runtime.sendMessage({ type: 'PUSH_RECORDED_DRAFT_TO_APP', draft: recordedDraft }, async () => {
        try {
          await navigator.clipboard.writeText(DRAFT_CLIPBOARD_PREFIX + JSON.stringify(recordedDraft));
        } catch {}
        setStatus('✓ Đã gửi hồ sơ F2+F3 sang VNPT App!', false);
      });
    }
  });

  document.getElementById('btnClearRecorded').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLEAR_RECORDED_DRAFT' }, () => {
      renderRecordedDraft(null);
      setStatus('Đã xóa bản ghi nhớ OneBSS — sẵn sàng ghi nhớ khách hàng mới.', false);
    });
  });

  document.getElementById('btnFloatingBar1').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (!t || !t.id) return;
    await ensureBridgeInjected(t.id);
    chrome.tabs.sendMessage(t.id, { type: 'TOGGLE_FLOATING_BAR' }, () => {
      setStatus('Đã bật thanh nổi [● Tự ghi nhớ | 📤 Gửi tạo việc] ở góc trái dưới OneBSS!', false);
    });
  });

  document.getElementById('tabPickerF2').addEventListener('click', () => {
    pickerTab = 'f2';
    document.getElementById('tabPickerF2').classList.add('active');
    document.getElementById('tabPickerF3').classList.remove('active');
    renderPickerGrid();
  });

  document.getElementById('tabPickerF3').addEventListener('click', () => {
    pickerTab = 'f3';
    document.getElementById('tabPickerF3').classList.add('active');
    document.getElementById('tabPickerF2').classList.remove('active');
    renderPickerGrid();
  });

  document.getElementById('btnFillF2').addEventListener('click', () => triggerFill('f2'));
  document.getElementById('btnFillF3').addEventListener('click', () => triggerFill('f3'));

  document.getElementById('btnCaptureCodes').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (!t || !t.id) return;
    await ensureBridgeInjected(t.id);
    chrome.tabs.sendMessage(t.id, { type: 'CAPTURE_ONEBSS_CODES' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.codes) {
        setStatus('Hãy mở đúng tab OneBSS đang hiển thị MA_GD / MA_KH rồi thử lại.', true);
        return;
      }
      const c = res.codes;
      const found = [c.onebssTransactionCode, c.onebssCustomerCode, c.paymentCode, c.subscriberCode].filter(Boolean);
      if (found.length === 0) {
        setStatus('Chưa tìm thấy MA_GD / MA_KH / MA_TT / MA_TB trên màn hình này.', true);
        return;
      }
      chrome.runtime.sendMessage({ type: 'PUSH_CAPTURED_TO_APP', codes: c }, () => {
        setStatus('✓ Đã gửi ' + found.length + ' mã (' + found.join(', ') + ') về VNPT App!', false);
      });
    });
  });

  document.getElementById('btnPasteClipboard').addEventListener('click', async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (!txt || !txt.startsWith(CLIPBOARD_PREFIX)) {
        setStatus('Clipboard chưa có gói dữ liệu từ VNPT App.', true);
        return;
      }
      const parsed = JSON.parse(txt.slice(CLIPBOARD_PREFIX.length));
      chrome.runtime.sendMessage({ type: 'STORE_CONTRACT', payload: parsed }, () => {
        renderContract(parsed);
        setStatus('✓ Đã nạp hợp đồng "' + (parsed.customerName || '') + '" từ Clipboard!', false);
      });
    } catch {
      setStatus('Không đọc được Clipboard.', true);
    }
  });

  document.getElementById('btnClear').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLEAR_CONTRACT' }, () => {
      renderContract(null);
      setStatus('Đã xóa hợp đồng chờ điền.', false);
    });
  });

  document.getElementById('btnResetMap').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLEAR_CUSTOM_MAP', host: activeHost }, () => {
      if (activeHost) delete currentCustomMap[activeHost];
      renderPickerGrid();
      setStatus('Đã xóa toàn bộ vị trí ô đã học.', false);
    });
  });
});
`;

const README_TXT = `================================================================
  VNPT ONEBSS PRO v${ONEBSS_EXTENSION_VERSION} (CHROME / EDGE)
================================================================

TINH NANG NOI BAT TREN BAN v${ONEBSS_EXTENSION_VERSION}:
1. TU DONG GHI NHO F2 & F3 -> TAO CONG VIEC & XUAT HOP DONG WORD:
   - Nhap Khach hang/Thanh toan (F2) -> Thue bao/VNPT CA (F3), Extension tu gop du lieu.
   - Bam "Ghi lai" hoac phim tat Alt+Shift+S de gui thang ve VNPT App.

2. [E4] TU DONG BO THANH TOAN, TONG TIEN & SO HOA DON VE APP:
   - Khi bam "Thanh toan" tren OneBSS (hoac bam nut "Thanh toan" tren thanh noi / Alt+Shift+P),
     Extension tu lay Tong tien, Ngay thanh toan, So hoa don va day ve cap nhat dung Hop dong trong App.

3. [E12] CHUP ANH BANG CHUNG TU DONG NEN SIEU NHE (<= 56 KB):
   - Tu dong chup man hinh khi bam "Ghi lai" / "Thanh toan" (hoac Alt+Shift+E),
     tu thu nho kich thuoc va nen WebP/JPEG xuong chi ~35-56 KB de tiet kiem bo nho & luu dam may.

4. [E19] TRA NHANH MST DOANH NGHIEP NGAY TREN ONEBSS:
   - Bam "Tra MST" tren thanh noi (hoac Alt+Shift+T): xem ngay Ten cong ty chuan,
     Dia chi DKKD, Nguoi dai dien, Tinh trang hoat dong & bam 1 nut dien thang vao F2/F3.

HUONG DAN CAP NHAT:
1. Giai nen file .zip ra thu muc co dinh.
2. Mo chrome://extensions (Chrome) hoac edge://extensions (Edge).
3. Bat Developer mode -> bam Load unpacked -> chon thu muc chua manifest.json
   (hoac bam Reload ↻ neu da giai nen de len thu muc cu).
================================================================
`;

export function buildOneBssExtensionZipBlob(options?: {
  extraOneBssOrigin?: string;
}): { blob: Blob; fileName: string } {
  const zip = new PizZip();
  const rootFolder = 'VNPT_OneBSS_Pro_v4';

  zip.file(`${rootFolder}/manifest.json`, buildManifestJson(options?.extraOneBssOrigin));
  zip.file(`${rootFolder}/background.js`, BACKGROUND_JS);
  zip.file(`${rootFolder}/bridge.js`, BRIDGE_JS);
  zip.file(`${rootFolder}/popup.html`, POPUP_HTML);
  zip.file(`${rootFolder}/popup.css`, POPUP_CSS);
  zip.file(`${rootFolder}/popup.js`, POPUP_JS);
  zip.file(`${rootFolder}/HUONG_DAN_CAI_DAT.txt`, README_TXT);

  zip.file(`${rootFolder}/icons/icon16.png`, renderExtensionIconPng(16));
  zip.file(`${rootFolder}/icons/icon48.png`, renderExtensionIconPng(48));
  zip.file(`${rootFolder}/icons/icon128.png`, renderExtensionIconPng(128));

  const blob = zip.generate({
    type: 'blob',
    mimeType: 'application/zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return {
    blob,
    fileName: `VNPT_OneBSS_Pro_v${ONEBSS_EXTENSION_VERSION}.zip`,
  };
}
