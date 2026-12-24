import PizZip from 'pizzip';
import { ContractRecord, UserProfile } from '../types';
import { formatDateVN, parseRecordServices } from './formatters';

export const ONEBSS_EXTENSION_VERSION = '2.0.0';
export const ONEBSS_CLIPBOARD_PREFIX = 'VNPT_ONEBSS_JSON::';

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
  customerCategoryLabel: string; // Doanh nghiệp / Cá nhân / Hộ kinh doanh
  customerName: string;
  customerAddress: string;
  docTypeLabel: string; // Thẻ căn cước công dân / Giấy phép kinh doanh
  docNumber: string; // Số giấy tờ *
  representativeIdCard: string;
  representativeIdDate: string; // dd/mm/yyyy -> Ngày cấp *
  representativeIdPlace: string; // Nơi cấp
  birthOrFoundDate: string; // dd/mm/yyyy -> Ngày sinh/TL *
  representativeName: string;
  representativeTitle: string;
  representativeAddress: string; // Địa chỉ NĐD
  customerPhone: string;
  customerEmail: string;
  customerBankName: string;
  customerBankAccount: string;
  taxId: string;
  marketingChannel: string; // HT tiếp thị *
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
  onebssServiceGroup: string; // Dịch vụ (VD: An toàn bảo mật thông tin / Dịch vụ CNTT)
  onebssServiceType: string; // Loại hình (VD: VNPT CA / VNPT Invoice / VNPT BHXH)
  requestType: string; // Kiểu yêu cầu *
  service: string;
  packageName: string;
  cycleMonths: string; // Tháng CK & Số tháng *
  feePreTax: string;
  equipmentFee: string;
  subscriberName: string;
  subscriberAddress: string;

  // --- F3 Chi tiết VNPT CA / DVCNTT (Cột phải) ---
  subscriberCode: string; // Mã thuê bao *
  appendixCode: string; // Mã phụ lục *
  serviceSerial: string; // Certificate Serial Number
  caHostUnit: string; // Chủ quản * (VD: VNPT-STG, VNPT-CTO)
  caCertType: string; // Loại chứng thư số *
  contactPhone: string; // SĐT liên hệ *
  contactEmail: string; // Email liên hệ *
  serviceAccount: string; // User name
  budgetCode: string; // Mã ngân sách
  caWard: string; // L (Phường/Xã) *
  caProvince: string; // ST (Tỉnh/Thành phố)
  caOrgUnit: string; // OU (Đơn vị/Phòng ban trực thuộc)
  caOrgName: string; // O (Tên tổ chức)
  caKeyGenMode: string; // Hình thức sinh cặp khóa *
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

/**
 * Parses a Vietnamese address into ward/commune (L - Phường/Xã) and province/city (ST - Tỉnh/Thành phố).
 */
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
      ward = seg.replace(/^p\.\s*/i, 'Phường ').replace(/^x\.\s*/i, 'Xã ').replace(/^tt\.\s*/i, 'Thị trấn ');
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

    // F2 Customer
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

    // F2 Payment
    paymentCode: (record.paymentCode || '').trim(),
    paymentName: (record.customerName || '').trim(),
    paymentAddress: address,
    paymentMethod: defaults.paymentMethod,
    paymentCollectionType: defaults.paymentCollectionType,
    paymentAccountHolder: (record.customerName || '').trim(),
    paymentPhone: phone,
    paymentEmail: email,

    // F3 Subscriber (Left)
    onebssServiceGroup: serviceGroup,
    onebssServiceType: serviceType,
    requestType:
      record.registrationType === 'RENEW' ? 'Gia hạn' : defaults.requestType,
    service: servicesList.join(', '),
    packageName: (record.packageName || '').trim(),
    cycleMonths: record.cycleMonths ? String(record.cycleMonths) : '',
    feePreTax: record.feePreTax ? String(Math.round(record.feePreTax)) : '',
    equipmentFee:
      Number(record.equipmentFee) > 0 ? String(Math.round(Number(record.equipmentFee))) : '',
    subscriberName: (record.customerName || '').trim(),
    subscriberAddress: address,

    // F3 VNPT CA / DVCNTT Grid (Right)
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

export function subscribeOneBssExtensionBridge(callbacks: {
  onPong?: (version: string) => void;
  onPushAck?: (recordId: string) => void;
  onCapturedCodes?: (codes: OneBssCapturedCodes) => void;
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
    name: 'VNPT OneBSS Auto-Fill Assistant Pro',
    short_name: 'OneBSS Pro',
    version: ONEBSS_EXTENSION_VERSION,
    description:
      'Tự điền đầy đủ 2 menu OneBSS: Khách hàng/Thanh toán (F2) và Thuê bao/VNPT CA (F3), hỗ trợ dropdown, thanh nổi nhanh & lấy ngược MA_GD / MA_KH / MA_TT / MA_TB.',
    permissions: ['storage', 'activeTab', 'scripting', 'clipboardRead'],
    host_permissions: [...hostPermissions, '<all_urls>'],
    icons: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_title: 'VNPT OneBSS Auto-Fill Pro (F2 & F3)',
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

const BACKGROUND_JS = `// VNPT OneBSS Auto-Fill Extension Pro v2 — Background Service Worker (MV3)
const STORAGE_KEY_CONTRACT = 'vnptOneBssActiveContract';
const STORAGE_KEY_CAPTURED = 'vnptOneBssCapturedCodes';
const STORAGE_KEY_CUSTOM_MAP = 'vnptOneBssCustomMap';

function updateBadge(hasContract) {
  chrome.action.setBadgeText({ text: hasContract ? '1' : '' });
  if (hasContract) {
    chrome.action.setBadgeBackgroundColor({ color: '#059669' });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get([STORAGE_KEY_CONTRACT], (res) => {
    updateBadge(Boolean(res[STORAGE_KEY_CONTRACT]));
  });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'STORE_CONTRACT' && msg.payload) {
    chrome.storage.local.set({ [STORAGE_KEY_CONTRACT]: msg.payload }, () => {
      updateBadge(true);
      sendResponse({ ok: true, recordId: msg.payload.recordId || '' });
    });
    return true;
  }

  if (msg.type === 'GET_CONTRACT') {
    chrome.storage.local.get([STORAGE_KEY_CONTRACT, STORAGE_KEY_CAPTURED, STORAGE_KEY_CUSTOM_MAP], (res) => {
      sendResponse({
        ok: true,
        payload: res[STORAGE_KEY_CONTRACT] || null,
        capturedCodes: res[STORAGE_KEY_CAPTURED] || null,
        customMap: res[STORAGE_KEY_CUSTOM_MAP] || {},
      });
    });
    return true;
  }

  if (msg.type === 'CLEAR_CONTRACT') {
    chrome.storage.local.remove([STORAGE_KEY_CONTRACT], () => {
      updateBadge(false);
      sendResponse({ ok: true });
    });
    return true;
  }

  if (msg.type === 'CLEAR_CUSTOM_MAP') {
    chrome.storage.local.get([STORAGE_KEY_CUSTOM_MAP], (res) => {
      const map = res[STORAGE_KEY_CUSTOM_MAP] || {};
      if (msg.host) {
        delete map[msg.host];
      } else {
        Object.keys(map).forEach((k) => delete map[k]);
      }
      chrome.storage.local.set({ [STORAGE_KEY_CUSTOM_MAP]: map }, () => {
        sendResponse({ ok: true });
      });
    });
    return true;
  }

  if (msg.type === 'PUSH_CAPTURED_TO_APP' && msg.codes) {
    chrome.storage.local.set({ [STORAGE_KEY_CAPTURED]: msg.codes }, () => {
      chrome.tabs.query({}, (tabs) => {
        for (const tab of tabs) {
          if (tab.id) {
            chrome.tabs
              .sendMessage(tab.id, {
                type: 'FORWARD_CAPTURED_CODES',
                codes: msg.codes,
              })
              .catch(() => {});
          }
        }
        sendResponse({ ok: true });
      });
    });
    return true;
  }
});
`;

const BRIDGE_JS = `// VNPT OneBSS Auto-Fill Extension Pro v2 — App & OneBSS Content Bridge
(() => {
  if (window.__VNPT_ONEBSS_BRIDGE_V2__) return;
  window.__VNPT_ONEBSS_BRIDGE_V2__ = true;

  const EXT_VERSION = '${ONEBSS_EXTENSION_VERSION}';

  // 1. Listen for messages from our VNPT Web App
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!data || typeof data !== 'object' || data.source !== 'VNPT_APP_ONEBSS_BRIDGE') return;

    if (data.type === 'PING') {
      window.postMessage(
        { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'PONG', version: EXT_VERSION },
        '*'
      );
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
        {
          source: 'VNPT_EXT_ONEBSS_BRIDGE',
          type: 'CAPTURED_CODES',
          codes: msg.codes,
        },
        '*'
      );
      sendResponse({ ok: true });
      return;
    }

    if (msg.type === 'RUN_ONEBSS_AUTOFILL' && msg.payload) {
      runOneBssAutoFillAsync(msg.payload, msg.customMap || {}, msg.mode || 'auto').then(sendResponse);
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
    const txt = norm((document.title || '') + ' ' + ((document.body && document.body.innerText) || '').slice(0, 1200));
    return (
      txt.includes('khach hang f2') ||
      txt.includes('thue bao f3') ||
      txt.includes('lap dat moi') ||
      txt.includes('thong tin khach hang') && txt.includes('thong tin thanh toan')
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

  function detectActiveOneBssTab() {
    const bodyTxt = norm((document.body && document.body.innerText) || '');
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
   * Determines which OneBSS section a control belongs to:
   * 'payment' (Thông tin thanh toán), 'customer' (Thông tin khách hàng),
   * 'ca_grid' (Right panel VNPT CA table), or 'subscriber' (Left panel Thuê bao).
   */
  function detectControlSection(el) {
    // Check if inside a table row (right-hand CA grid on Tab F3)
    const tr = el.closest('tr');
    if (tr) {
      const tableTxt = norm((tr.closest('table') && tr.closest('table').textContent) || '').slice(0, 400);
      if (
        tableTxt.includes('ma thue bao') ||
        tableTxt.includes('loai chung thu so') ||
        tableTxt.includes('certificate serial') ||
        tableTxt.includes('hinh thuc sinh cap khoa')
      ) {
        return 'ca_grid';
      }
    }

    // Check closest named box/panel heading
    let cur = el.parentElement;
    for (let depth = 0; depth < 8 && cur && cur !== document.body; depth += 1) {
      const heading = cur.querySelector(':scope > .legend-title, :scope > .box-title, :scope > .title, :scope > h3, :scope > h4, :scope > .header-title');
      if (heading && heading.textContent) {
        const ht = norm(heading.textContent);
        if (ht.includes('thong tin thanh toan')) return 'payment';
        if (ht.includes('thong tin khach hang')) return 'customer';
      }
      // Also check previous sibling header block
      let prev = cur.previousElementSibling;
      for (let p = 0; p < 3 && prev; p += 1) {
        if (prev.textContent && prev.textContent.trim().length <= 45) {
          const pt = norm(prev.textContent);
          if (pt === 'thong tin thanh toan') return 'payment';
          if (pt === 'thong tin khach hang') return 'customer';
        }
        prev = prev.previousElementSibling;
      }
      cur = cur.parentElement;
    }

    // Geometric fallback on Tab F2: compare Y position against "Thông tin thanh toán" heading
    const rect = el.getBoundingClientRect();
    const allNodes = document.querySelectorAll('div, span, p, h3, h4, h5, legend, label, b, strong');
    for (const n of allNodes) {
      if (n.children.length > 1) continue;
      if (norm(n.textContent) === 'thong tin thanh toan') {
        const hRect = n.getBoundingClientRect();
        if (hRect.height > 0 && rect.top >= hRect.top) {
          return 'payment';
        }
      }
    }

    return 'general';
  }

  /**
   * Extracts the clean closest label text of an OneBSS input/select
   * (handles .info-row .key, table <td> pairs, input-group with [...] buttons, bootstrap cols, ElementUI).
   */
  function getControlPrimaryLabel(el) {
    const cleanText = (s) => norm(String(s || '').replace(/\\*/g, ' '));

    // 1. Direct <label for="id">
    if (el.id) {
      try {
        const lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
        if (lbl && lbl.textContent && lbl.textContent.trim().length <= 65) {
          return cleanText(lbl.textContent);
        }
      } catch {}
    }

    // 2. Table row (OneBSS F3 right-hand CA property grid: <td>Label *</td><td><input/select></td>)
    const td = el.closest('td');
    if (td && td.previousElementSibling && td.previousElementSibling.textContent) {
      const prevTxt = td.previousElementSibling.textContent.trim();
      if (prevTxt && prevTxt.length <= 65) {
        return cleanText(prevTxt);
      }
    }

    // 3. OneBSS Vue .info-row -> .key (very common in OneBSS!)
    const infoRow = el.closest('.info-row, .form-group, .el-form-item, .ant-form-item, .box-form-item');
    if (infoRow) {
      const keyEl = infoRow.querySelector(':scope > .key, :scope > label, :scope > .label, :scope > .el-form-item__label, :scope > .control-label');
      if (keyEl && !keyEl.contains(el) && keyEl.textContent) {
        const txt = keyEl.textContent.trim();
        if (txt && txt.length <= 65) return cleanText(txt);
      }
    }

    // 4. Walk up up to 3 wrappers (e.g. .input-group with [...] button) and check previous sibling label/key
    let box = el;
    for (let depth = 0; depth < 4 && box && box.parentElement; depth += 1) {
      let prev = box.previousElementSibling;
      while (prev) {
        const t = (prev.textContent || '').trim();
        // Skip [...] ellipsis buttons or icons
        if (t && t !== '...' && t !== '…' && t.length <= 65 && !prev.querySelector('input, select, textarea')) {
          return cleanText(t);
        }
        prev = prev.previousElementSibling;
      }
      box = box.parentElement;
    }

    // 5. Fallback attributes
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

  /**
   * Exact OneBSS rules mapped directly from both F2 (Khách hàng & Thanh toán)
   * and F3 (Thuê bao & VNPT CA) screens!
   */
  const ONEBSS_RULES = [
    // ======================== TAB F2: KHÁCH HÀNG & THANH TOÁN ========================
    {
      tab: 'f2',
      key: 'contractNumber',
      label: 'Mã hợp đồng',
      exact: ['ma hop dong', 'so hop dong', 'so hd'],
      contains: ['ma hop dong', 'so hop dong'],
      negative: ['kieu hop dong', 'hoa don', 'ngay'],
    },
    {
      tab: 'f2',
      key: 'contractDate',
      label: 'Ngày yêu cầu / Ngày lập HĐ',
      exact: ['ngay yeu cau', 'ngay lap hd', 'ngay lap hop dong'],
      contains: ['ngay yeu cau', 'ngay lap hd'],
      negative: ['cap', 'sinh', 'het han'],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'onebssCustomerCode',
      label: 'Mã khách hàng',
      exact: ['ma khach hang', 'ma kh'],
      contains: ['ma khach hang'],
      negative: ['ten', 'loai', 'dia chi'],
    },
    {
      tab: 'f2',
      key: 'customerCategoryLabel',
      label: 'Loại khách hàng',
      exact: ['loai khach hang', 'loai kh'],
      contains: ['loai khach hang'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f2',
      key: 'customerName',
      label: 'Tên khách hàng',
      exact: ['ten khach hang', 'ten kh'],
      contains: ['ten khach hang'],
      negative: ['dai dien', 'thanh toan', 'thue bao'],
    },
    {
      tab: 'f2',
      key: 'customerAddress',
      label: 'Địa chỉ KH / NĐD / Hộ khẩu',
      exact: ['dia chi kh', 'dia chi khach hang', 'dia chi ndd', 'dia chi nguoi dai dien', 'ho khau'],
      contains: ['dia chi kh', 'dia chi ndd'],
      negative: ['email', 'tt', 'ct', 'bc', 'tb', 'ld'],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'docTypeLabel',
      label: 'Loại giấy tờ',
      exact: ['loai giay to'],
      contains: ['loai giay to'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f2',
      key: 'docNumber',
      label: 'Số giấy tờ',
      exact: ['so giay to', 'so cccd', 'cccd', 'cmnd'],
      contains: ['so giay to', 'so cccd'],
      negative: ['ngay', 'noi', 'loai'],
    },
    {
      tab: 'f2',
      key: 'representativeIdDate',
      label: 'Ngày cấp',
      exact: ['ngay cap'],
      contains: ['ngay cap'],
      negative: ['hk', 'ho khau', 'het han'],
    },
    {
      tab: 'f2',
      key: 'representativeIdPlace',
      label: 'Nơi cấp',
      exact: ['noi cap'],
      contains: ['noi cap'],
      negative: ['hk', 'ho khau'],
    },
    {
      tab: 'f2',
      key: 'birthOrFoundDate',
      label: 'Ngày sinh/TL',
      exact: ['ngay sinh tl', 'ngay sinh', 'ngay thanh lap'],
      contains: ['ngay sinh tl'],
      negative: ['cap'],
    },
    {
      tab: 'f2',
      key: 'representativeName',
      label: 'Người đại diện',
      exact: ['nguoi dai dien', 'dai dien phap luat'],
      contains: ['nguoi dai dien'],
      negative: ['dia chi', 'chuc vu', 'sdt', 'dien thoai'],
    },
    {
      tab: 'f2',
      key: 'representativeTitle',
      label: 'Chức vụ',
      exact: ['chuc vu', 'chuc danh'],
      contains: ['chuc vu'],
      negative: [],
    },
    {
      tab: 'f2',
      key: 'customerPhone',
      label: 'Điện thoại (Khách hàng & Thanh toán)',
      exact: ['dien thoai', 'so dien thoai', 'sdt'],
      contains: ['dien thoai', 'so dien thoai'],
      negative: ['fax', 'lien he'],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'customerEmail',
      label: 'Email (Khách hàng & Thanh toán)',
      exact: ['email', 'thu dien tu'],
      contains: ['email'],
      negative: ['lien he'],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'customerBankAccount',
      label: 'Tài khoản ngân hàng',
      exact: ['tai khoan', 'so tai khoan'],
      contains: ['tai khoan'],
      negative: ['chu tk', 'nguoi'],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'customerBankName',
      label: 'Ngân hàng',
      exact: ['ngan hang'],
      contains: ['ngan hang'],
      negative: ['tai khoan'],
      controlType: 'select',
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'taxId',
      label: 'Mã số thuế (KH & Thanh toán)',
      exact: ['ma so thue', 'mst'],
      contains: ['ma so thue'],
      negative: [],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'marketingChannel',
      label: 'HT tiếp thị',
      exact: ['ht tiep thi', 'hinh thuc tiep thi'],
      contains: ['ht tiep thi'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f2',
      key: 'nationality',
      label: 'Quốc tịch',
      exact: ['quoc tich'],
      contains: ['quoc tich'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f2',
      key: 'ethnicity',
      label: 'Dân tộc',
      exact: ['dan toc'],
      contains: ['dan toc'],
      negative: [],
      controlType: 'select',
    },
    // F2 Thông tin thanh toán
    {
      tab: 'f2',
      key: 'paymentCode',
      label: 'Mã thanh toán',
      exact: ['ma thanh toan', 'ma tt'],
      contains: ['ma thanh toan'],
      negative: ['hinh thuc', 'ten'],
    },
    {
      tab: 'f2',
      key: 'paymentName',
      label: 'Tên thanh toán',
      exact: ['ten thanh toan', 'ten tt'],
      contains: ['ten thanh toan'],
      negative: [],
    },
    {
      tab: 'f2',
      key: 'paymentAddress',
      label: 'Địa chỉ TT / CT / BC',
      exact: ['dia chi tt', 'dia chi ct', 'dia chi bc', 'dia chi thanh toan', 'dia chi chung tu'],
      contains: ['dia chi tt', 'dia chi ct', 'dia chi bc'],
      negative: ['email'],
      fillAll: true,
    },
    {
      tab: 'f2',
      key: 'paymentAccountHolder',
      label: 'Chủ TK',
      exact: ['chu tk', 'chu tai khoan'],
      contains: ['chu tk', 'chu tai khoan'],
      negative: [],
    },
    {
      tab: 'f2',
      key: 'paymentMethod',
      label: 'Hình thức TT',
      exact: ['hinh thuc tt', 'hinh thuc thanh toan'],
      contains: ['hinh thuc tt'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f2',
      key: 'paymentCollectionType',
      label: 'Hình thức TC',
      exact: ['hinh thuc tc'],
      contains: ['hinh thuc tc'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f2',
      key: 'note',
      label: 'Ghi chú',
      exact: ['ghi chu'],
      contains: ['ghi chu'],
      negative: [],
      fillAll: true,
    },

    // ======================== TAB F3: THUÊ BAO & VNPT CA ========================
    {
      tab: 'f3',
      key: 'onebssServiceGroup',
      label: 'Dịch vụ',
      exact: ['dich vu'],
      contains: ['dich vu'],
      negative: ['khac', 'loai'],
      controlType: 'select',
      delayAfterMs: 350,
    },
    {
      tab: 'f3',
      key: 'onebssServiceType',
      label: 'Loại hình',
      exact: ['loai hinh'],
      contains: ['loai hinh'],
      negative: [],
      controlType: 'select',
      delayAfterMs: 350,
    },
    {
      tab: 'f3',
      key: 'requestType',
      label: 'Kiểu yêu cầu',
      exact: ['kieu yeu cau'],
      contains: ['kieu yeu cau'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f3',
      key: 'cycleMonths',
      label: 'Tháng CK / Số tháng',
      exact: ['thang ck', 'so thang'],
      contains: ['thang ck', 'so thang'],
      negative: [],
      fillAll: true,
    },
    {
      tab: 'f3',
      key: 'subscriberName',
      label: 'Tên thuê bao',
      exact: ['ten thue bao', 'ten tb'],
      contains: ['ten thue bao'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'birthOrFoundDate',
      label: 'Ngày sinh',
      exact: ['ngay sinh'],
      contains: ['ngay sinh'],
      negative: ['cap'],
    },
    {
      tab: 'f3',
      key: 'subscriberAddress',
      label: 'Địa chỉ TB / Địa chỉ LĐ',
      exact: ['dia chi tb', 'dia chi ld', 'dia chi thue bao', 'dia chi lap dat'],
      contains: ['dia chi tb', 'dia chi ld', 'dia chi lap dat'],
      negative: ['email'],
      fillAll: true,
    },
    // F3 Right-hand VNPT CA / DVCNTT Property Grid
    {
      tab: 'f3',
      key: 'subscriberCode',
      label: 'Mã thuê bao',
      exact: ['ma thue bao', 'ma tb'],
      contains: ['ma thue bao'],
      negative: ['cu', 'old'],
    },
    {
      tab: 'f3',
      key: 'appendixCode',
      label: 'Mã phụ lục',
      exact: ['ma phu luc'],
      contains: ['ma phu luc'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'contractDate',
      label: 'Ngày ký HĐ / Ngày bắt đầu',
      exact: ['ngay ky hd', 'ngay bat dau', 'ngay ky hop dong'],
      contains: ['ngay ky hd', 'ngay bat dau'],
      negative: ['ket thuc', 'het han'],
      fillAll: true,
    },
    {
      tab: 'f3',
      key: 'serviceSerial',
      label: 'Certificate Serial Number',
      exact: ['certificate serial number', 'serial number', 'so serial'],
      contains: ['certificate serial', 'serial'],
      negative: ['hoa don'],
    },
    {
      tab: 'f3',
      key: 'caHostUnit',
      label: 'Chủ quản',
      exact: ['chu quan'],
      contains: ['chu quan'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f3',
      key: 'caCertType',
      label: 'Loại chứng thư số',
      exact: ['loai chung thu so'],
      contains: ['loai chung thu so'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f3',
      key: 'packageName',
      label: 'Gói cước',
      exact: ['goi cuoc'],
      contains: ['goi cuoc'],
      negative: ['ky thuat'],
      controlType: 'select',
    },
    {
      tab: 'f3',
      key: 'contactPhone',
      label: 'SĐT liên hệ',
      exact: ['sdt lien he', 'so dien thoai lien he', 'dien thoai lien he'],
      contains: ['sdt lien he', 'dien thoai lien he'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'contactEmail',
      label: 'Email liên hệ',
      exact: ['email lien he'],
      contains: ['email lien he'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'serviceAccount',
      label: 'User name',
      exact: ['user name', 'username', 'ten dang nhap'],
      contains: ['user name', 'username'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'budgetCode',
      label: 'Mã ngân sách',
      exact: ['ma ngan sach'],
      contains: ['ma ngan sach'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'taxId',
      label: 'MST',
      exact: ['mst', 'ma so thue'],
      contains: ['mst'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'caWard',
      label: 'L (Phường/Xã)',
      exact: ['l phuong xa', 'phuong xa'],
      contains: ['l phuong xa', 'phuong xa'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'caProvince',
      label: 'ST (Tỉnh/Thành phố)',
      exact: ['st tinh thanh pho', 'tinh thanh pho'],
      contains: ['st tinh thanh pho', 'tinh thanh pho'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f3',
      key: 'caOrgUnit',
      label: 'OU (Đơn vị/Phòng ban trực thuộc)',
      exact: ['ou don vi phong ban truc thuoc', 'ou'],
      contains: ['ou don vi', 'phong ban truc thuoc'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'caOrgName',
      label: 'O (Tên tổ chức)',
      exact: ['o ten to chuc'],
      contains: ['o ten to chuc', 'ten to chuc'],
      negative: [],
    },
    {
      tab: 'f3',
      key: 'caKeyGenMode',
      label: 'Hình thức sinh cặp khóa',
      exact: ['hinh thuc sinh cap khoa'],
      contains: ['sinh cap khoa'],
      negative: [],
      controlType: 'select',
    },
    {
      tab: 'f3',
      key: 'note',
      label: 'Ghi chú',
      exact: ['ghi chu'],
      contains: ['ghi chu'],
      negative: [],
    },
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
      maxWidth: '400px',
      lineHeight: '1.4',
    });
    document.body.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, 4000);
  }

  async function runOneBssAutoFillAsync(payload, customMap, requestedMode) {
    // Switch OneBSS tab automatically if user explicitly chose F2 or F3
    if (requestedMode === 'f2' || requestedMode === 'f3') {
      const current = detectActiveOneBssTab();
      if (current !== requestedMode) {
        const switched = clickOneBssTab(requestedMode);
        if (switched) {
          await sleep(380);
        }
      }
    }

    const activeTab = requestedMode === 'f2' || requestedMode === 'f3'
      ? requestedMode
      : detectActiveOneBssTab();

    const filledSummary = [];
    const filledKeys = new Set();
    const usedEls = new Set();

    // 1. Apply user-taught custom CSS selectors for this host first
    const hostMap = (customMap && customMap[window.location.hostname]) || {};
    for (const [fieldKey, selector] of Object.entries(hostMap)) {
      const val = String(payload[fieldKey] || '').trim();
      if (!val || !selector) continue;
      try {
        const el = document.querySelector(selector);
        if (el && isControlVisible(el, false) && !usedEls.has(el)) {
          if (setNativeInputValue(el, val)) {
            usedEls.add(el);
            filledKeys.add(fieldKey);
            filledSummary.push(fieldKey);
          }
        }
      } catch {}
    }

    // 2. Execute rules for the active tab (F2 or F3)
    const rulesToRun = ONEBSS_RULES.filter((r) => r.tab === activeTab);

    for (const rule of rulesToRun) {
      const val = String(payload[rule.key] || '').trim();
      if (!val) continue;

      // Re-scan controls after cascading selects (like Dịch vụ -> Loại hình -> Gói cước)
      const controls = collectControls(document, false).map((el) => ({
        el,
        tag: (el.tagName || '').toUpperCase(),
        primary: getControlPrimaryLabel(el),
        full: getControlFullDescriptor(el),
        section: detectControlSection(el),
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
        if (score > 0) {
          scored.push({ el: c.el, score, primary: c.primary });
        }
      }

      if (scored.length === 0) continue;
      scored.sort((a, b) => b.score - a.score);

      const targets = rule.fillAll ? scored : [scored[0]];
      let ruleFilledCount = 0;

      for (const t of targets) {
        if (usedEls.has(t.el)) continue;
        const ok = setNativeInputValue(t.el, val);
        if (ok) {
          usedEls.add(t.el);
          ruleFilledCount += 1;
        }
      }

      if (ruleFilledCount > 0) {
        filledKeys.add(rule.key);
        filledSummary.push(rule.label + (ruleFilledCount > 1 ? ' (×' + ruleFilledCount + ')' : ''));
        if (rule.delayAfterMs) {
          await sleep(rule.delayAfterMs);
        }
      }
    }

    const totalControlsFilled = usedEls.size;
    const tabLabel = activeTab === 'f3' ? 'Tab Thuê bao (F3)' : 'Tab Khách hàng (F2)';

    if (totalControlsFilled > 0) {
      showFloatingToast(
        '✓ OneBSS ' + tabLabel + ': Đã tự điền ' + totalControlsFilled + ' ô (' + filledSummary.slice(0, 5).join(', ') + (filledSummary.length > 5 ? '...' : '') + ')',
        false
      );
    } else {
      showFloatingToast(
        'Chưa khớp ô trống nào trên ' + tabLabel + '. Hãy kiểm tra đang ở đúng menu hoặc dùng 🎯 Học vị trí ô!',
        true
      );
    }

    return {
      ok: true,
      activeTab,
      filledCount: totalControlsFilled,
      filledFields: filledSummary,
    };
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

    // IMPORTANT: includeReadOnly = true because OneBSS MA_GD / MA_KH / MA_TT are readonly/disabled!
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

    const pageText = (document.body && document.body.innerText) || '';
    const pickRegex = (regex) => {
      const m = pageText.match(regex);
      return m && m[1] ? m[1].trim() : '';
    };
    if (!codes.onebssTransactionCode) {
      codes.onebssTransactionCode = pickRegex(/(?:M[ãa]\\s*(?:GD|giao\\s*d[ịi]ch)|MA_GD)\\s*[:\\-]\\s*([A-Z0-9/_\\-.]{5,32})/i);
    }
    if (!codes.onebssCustomerCode) {
      codes.onebssCustomerCode = pickRegex(/(?:M[ãa]\\s*(?:KH|kh[áa]ch\\s*h[àa]ng)|MA_KH)\\s*[:\\-]\\s*([A-Z0-9/_\\-.]{4,32})/i);
    }
    if (!codes.paymentCode) {
      codes.paymentCode = pickRegex(/(?:M[ãa]\\s*(?:TT|thanh\\s*to[áa]n)|MA_TT)\\s*[:\\-]\\s*([A-Z0-9/_\\-.]{4,32})/i);
    }
    if (!codes.subscriberCode) {
      codes.subscriberCode = pickRegex(/(?:M[ãa]\\s*(?:TB|thu[êe]\\s*bao)|MA_TB)\\s*[:\\-]\\s*([A-Z0-9/_\\-.]{4,32})/i);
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
        : 'Chưa thấy MA_GD / MA_KH / MA_TT / MA_TB hiển thị trên màn hình này.',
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
        if (siblings.length > 1) {
          part += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
        }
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
          showFloatingToast(
            '✓ Đã lưu vị trí ô "' + fieldLabel + '" trên ' + host + '!',
            false
          );
        });
      });
    };

    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
  }

  // 3. Floating Mini-Toolbar directly on OneBSS pages (so staff don't need to open popup for every tab!)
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
      alignItems: 'center',
      gap: '6px',
      padding: '6px 9px',
      borderRadius: '12px',
      background: 'rgba(15, 23, 42, 0.92)',
      color: '#fff',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      fontSize: '11.5px',
      fontWeight: '700',
      boxShadow: '0 10px 28px rgba(15,23,42,0.35)',
      backdropFilter: 'blur(6px)',
    });

    const mkBtn = (text, bg, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = text;
      Object.assign(b.style, {
        border: 'none',
        borderRadius: '7px',
        padding: '5px 9px',
        background: bg,
        color: '#fff',
        fontWeight: '700',
        fontSize: '11px',
        cursor: 'pointer',
      });
      b.addEventListener('click', onClick);
      return b;
    };

    const runWithStored = (mode) => {
      chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
        if (!res || !res.payload) {
          showFloatingToast('Chưa có hợp đồng nào được đẩy từ VNPT App!', true);
          return;
        }
        runOneBssAutoFillAsync(res.payload, res.customMap || {}, mode);
      });
    };

    const title = document.createElement('span');
    title.textContent = '1B Pro';
    title.style.color = '#7dd3fc';
    title.style.marginRight = '2px';
    bar.appendChild(title);

    bar.appendChild(mkBtn('⚡ Điền F2 (KH)', '#005aab', () => runWithStored('f2')));
    bar.appendChild(mkBtn('⚡ Điền F3 (TB/CA)', '#0284c7', () => runWithStored('f3')));
    bar.appendChild(
      mkBtn('📥 Lấy 4 mã', '#059669', () => {
        const codes = captureOneBssCodesFromPage();
        const hasAny = codes.onebssTransactionCode || codes.onebssCustomerCode || codes.paymentCode || codes.subscriberCode;
        if (hasAny) {
          chrome.runtime.sendMessage({ type: 'PUSH_CAPTURED_TO_APP', codes });
        }
      })
    );
    bar.appendChild(mkBtn('✕', 'rgba(255,255,255,0.16)', () => bar.remove()));

    document.body.appendChild(bar);
  }

  // Keyboard shortcuts on OneBSS: Alt+Shift+1 (F2), Alt+Shift+2 (F3), Alt+Shift+C (Capture)
  window.addEventListener('keydown', (e) => {
    if (!e.altKey || !e.shiftKey) return;
    if (e.key === '1' || e.key === '!') {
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

  // Auto-show compact floating bar on OneBSS pages when a contract is loaded
  setTimeout(() => {
    if (isLikelyOneBssPage()) {
      chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
        if (res && res.payload) {
          toggleOneBssFloatingBar(true);
        }
      });
    }
  }, 1200);
})();
`;

const POPUP_CSS = `* { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
body { width: 390px; background: #f8fafc; color: #0f172a; font-size: 12px; }
.header { background: linear-gradient(135deg, #005aab, #0284c7); color: #fff; padding: 11px 14px; }
.header-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.title { font-size: 13.5px; font-weight: 800; }
.ver { font-size: 10px; background: rgba(255,255,255,0.22); padding: 2px 7px; border-radius: 99px; font-weight: 700; }
.sub { font-size: 11px; color: #e0f2fe; margin-top: 2px; }
.body { padding: 11px; display: flex; flex-direction: column; gap: 9px; max-height: 540px; overflow-y: auto; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 9px 10px; }
.cust-name { font-size: 13px; font-weight: 800; color: #0f172a; }
.cust-meta { font-size: 11px; color: #475569; margin-top: 2px; font-family: ui-monospace, monospace; }
.empty { text-align: center; padding: 14px 10px; color: #64748b; font-size: 11.5px; line-height: 1.45; }
.btn { width: 100%; border: none; border-radius: 9px; padding: 8.5px 10px; font-weight: 800; font-size: 11.5px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 5px; transition: opacity 0.15s; }
.btn:hover { opacity: 0.92; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary { background: #005aab; color: #fff; }
.btn-sky { background: #0284c7; color: #fff; }
.btn-emerald { background: #059669; color: #fff; }
.btn-outline { background: #fff; color: #334155; border: 1px solid #cbd5e1; font-weight: 700; font-size: 11px; padding: 6.5px 8px; }
.row-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.row-3 { display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 5px; }
.status { font-size: 11px; font-weight: 600; padding: 7px 9px; border-radius: 8px; display: none; line-height: 1.4; }
.status.ok { display: block; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
.status.warn { display: block; background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
.section-hdr { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.section-title { font-size: 10.5px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.03em; }
.tabs { display: inline-flex; background: #f1f5f9; border-radius: 7px; padding: 2px; gap: 2px; }
.tab-btn { border: none; background: transparent; padding: 3px 8px; border-radius: 5px; font-size: 10.5px; font-weight: 700; color: #475569; cursor: pointer; }
.tab-btn.active { background: #005aab; color: #fff; }
.picker-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; max-height: 150px; overflow-y: auto; }
.picker-btn { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 6px; padding: 5px 6px; font-size: 10.5px; font-weight: 600; color: #1e293b; cursor: pointer; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.picker-btn:hover { background: #e0f2fe; border-color: #38bdf8; color: #005aab; }
.picker-btn.taught { background: #ecfdf5; border-color: #6ee7b7; color: #065f46; }
.fields-preview { max-height: 130px; overflow-y: auto; display: flex; flex-direction: column; gap: 3px; margin-top: 7px; }
.field-line { display: flex; justify-content: space-between; gap: 8px; padding: 3.5px 6px; border-radius: 6px; background: #f8fafc; border: 1px solid #e2e8f0; cursor: pointer; }
.field-line:hover { background: #eff6ff; border-color: #93c5fd; }
.fl-k { font-size: 10px; font-weight: 700; color: #64748b; shrink: 0; }
.fl-v { font-size: 10.5px; font-weight: 700; color: #0f172a; text-align: right; max-width: 225px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.link-reset { border: none; background: transparent; color: #dc2626; font-size: 10px; font-weight: 700; cursor: pointer; text-decoration: underline; }
.shortcuts { font-size: 10px; color: #64748b; text-align: center; }
`;

const POPUP_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>VNPT OneBSS Auto-Fill Pro</title>
  <link rel="stylesheet" href="popup.css" />
</head>
<body>
  <div class="header">
    <div class="header-top">
      <div class="title">VNPT OneBSS Auto-Fill Pro</div>
      <span class="ver">v${ONEBSS_EXTENSION_VERSION}</span>
    </div>
    <div class="sub">Hỗ trợ đủ 2 menu: Khách hàng (F2) &amp; Thuê bao / VNPT CA (F3)</div>
  </div>
  <div class="body">
    <div id="statusBox" class="status"></div>

    <div id="contractCard" class="card">
      <div class="empty">Chưa có hợp đồng nào được gửi từ VNPT App.<br/>Bấm <b>Đẩy sang Extension</b> trong App hoặc <b>Dán từ Clipboard</b>.</div>
    </div>

    <div class="row-2">
      <button id="btnFillF2" class="btn btn-primary" disabled>
        ⚡ Điền Tab F2 (KH &amp; TT)
      </button>
      <button id="btnFillF3" class="btn btn-sky" disabled>
        ⚡ Điền Tab F3 (TB &amp; CA)
      </button>
    </div>

    <button id="btnCaptureCodes" class="btn btn-emerald">
      📥 Lấy MA_GD / MA_KH / MA_TT / MA_TB về App
    </button>

    <div class="row-3">
      <button id="btnFloatingBar" class="btn btn-outline">📌 Thanh nổi</button>
      <button id="btnPasteClipboard" class="btn btn-outline">📋 Dán HĐ</button>
      <button id="btnClear" class="btn btn-outline">🗑 Xóa tạm</button>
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
        <span class="shortcuts">Phím tắt: Alt+Shift+1 (F2) · Alt+Shift+2 (F3) · Alt+Shift+C (Lấy mã)</span>
        <button type="button" id="btnResetMap" class="link-reset">Xóa ô học</button>
      </div>
    </div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;

const POPUP_JS = `// VNPT OneBSS Auto-Fill Pro v2 — Popup Controller
const CLIPBOARD_PREFIX = '${ONEBSS_CLIPBOARD_PREFIX}';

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
let currentCustomMap = {};
let activeHost = '';
let pickerTab = 'f2';

function setStatus(msg, isWarn) {
  const el = document.getElementById('statusBox');
  el.textContent = msg;
  el.className = 'status ' + (isWarn ? 'warn' : 'ok');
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
    btn.title = isTaught ? 'Đã nhớ vị trí trên ' + activeHost + ' (bấm để học lại)' : 'Bấm để chọn vị trí ô "' + label + '" trên trang OneBSS';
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
      '<div class="empty">Chưa có hợp đồng nào được gửi từ VNPT App.<br/>Mở Chi tiết HĐ → bấm <b>Auto-Fill OneBSS</b> → <b>Đẩy sang Extension</b>.</div>';
    btnF2.disabled = true;
    btnF3.disabled = true;
    return;
  }

  btnF2.disabled = false;
  btnF3.disabled = false;

  const previewRows = [
    ['MST / Số GT', payload.taxId || payload.docNumber],
    ['Địa chỉ', payload.customerAddress],
    ['ĐDPL', [payload.representativeName, payload.representativeTitle].filter(Boolean).join(' · ')],
    ['SĐT / Email', [payload.customerPhone, payload.customerEmail].filter(Boolean).join(' · ')],
    ['Loại hình (F3)', [payload.onebssServiceGroup, payload.onebssServiceType].filter(Boolean).join(' → ')],
    ['Gói / Chu kỳ', [payload.packageName, payload.cycleMonths ? payload.cycleMonths + ' tháng' : ''].filter(Boolean).join(' · ')],
    ['Chủ quản / CTS', [payload.caHostUnit, payload.caCertType].filter(Boolean).join(' · ')],
    ['L / ST (CA)', [payload.caWard, payload.caProvince].filter(Boolean).join(' · ')],
    ['Mã HĐ / TB', [payload.contractNumber, payload.subscriberCode].filter(Boolean).join(' · ')],
  ].filter(([, v]) => Boolean(v));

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

  if (previewRows.length > 0) {
    const list = document.createElement('div');
    list.className = 'fields-preview';
    for (const [k, v] of previewRows) {
      const row = document.createElement('div');
      row.className = 'field-line';
      row.title = 'Bấm để copy nhanh ô này';
      row.innerHTML = '<span class="fl-k"></span><span class="fl-v"></span>';
      row.querySelector('.fl-k').textContent = k;
      row.querySelector('.fl-v').textContent = v;
      row.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(v);
          setStatus('Đã copy ' + k + ': ' + v, false);
        } catch {}
      });
      list.appendChild(row);
    }
    card.appendChild(list);
  }
}

async function getActiveTab() {
  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

async function ensureBridgeInjected(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['bridge.js'],
    });
  } catch {}
}

async function triggerFill(mode) {
  if (!activePayload) return;
  const tab = await getActiveTab();
  if (!tab || !tab.id) {
    setStatus('Không xác định được tab OneBSS đang mở.', true);
    return;
  }
  await ensureBridgeInjected(tab.id);
  chrome.storage.local.get(['vnptOneBssCustomMap'], (store) => {
    chrome.tabs.sendMessage(
      tab.id,
      {
        type: 'RUN_ONEBSS_AUTOFILL',
        mode,
        payload: activePayload,
        customMap: store.vnptOneBssCustomMap || {},
      },
      (res) => {
        if (chrome.runtime.lastError) {
          setStatus('Hãy chuyển sang tab OneBSS trước khi bấm Tự điền!', true);
          return;
        }
        if (res && res.filledCount > 0) {
          const tabLbl = res.activeTab === 'f3' ? 'Tab Thuê bao (F3)' : 'Tab Khách hàng (F2)';
          setStatus(
            '✓ ' + tabLbl + ': Đã điền ' + res.filledCount + ' ô (' + (res.filledFields || []).slice(0, 4).join(', ') + ')',
            false
          );
        } else {
          setStatus('Chưa khớp ô nào trên trang này. Hãy kiểm tra đúng menu hoặc bấm 🎯 Học ô bên dưới.', true);
        }
      }
    );
  });
}

document.addEventListener('DOMContentLoaded', async () => {
  const tab = await getActiveTab();
  if (tab && tab.url) {
    try {
      activeHost = new URL(tab.url).hostname;
    } catch {}
  }

  chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
    currentCustomMap = (res && res.customMap) || {};
    renderContract((res && res.payload) || null);
    renderPickerGrid();
  });

  // Auto-detect which OneBSS tab (F2/F3) is open to highlight matching picker tab
  if (tab && tab.id) {
    await ensureBridgeInjected(tab.id);
    chrome.tabs.sendMessage(tab.id, { type: 'DETECT_ONEBSS_TAB' }, (res) => {
      if (!chrome.runtime.lastError && res && res.activeTab === 'f3') {
        pickerTab = 'f3';
        document.getElementById('tabPickerF2').classList.remove('active');
        document.getElementById('tabPickerF3').classList.add('active');
        renderPickerGrid();
      }
    });
  }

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

  document.getElementById('btnFloatingBar').addEventListener('click', async () => {
    const t = await getActiveTab();
    if (!t || !t.id) return;
    await ensureBridgeInjected(t.id);
    chrome.tabs.sendMessage(t.id, { type: 'TOGGLE_FLOATING_BAR' }, () => {
      setStatus('Đã bật thanh điều khiển nổi [1B Pro] ở góc trái dưới màn hình OneBSS!', false);
    });
  });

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
        setStatus('Clipboard chưa có gói dữ liệu từ VNPT App. Hãy bấm "Đẩy sang Extension" trong App trước.', true);
        return;
      }
      const parsed = JSON.parse(txt.slice(CLIPBOARD_PREFIX.length));
      chrome.runtime.sendMessage({ type: 'STORE_CONTRACT', payload: parsed }, () => {
        renderContract(parsed);
        setStatus('✓ Đã nạp hợp đồng "' + (parsed.customerName || '') + '" từ Clipboard!', false);
      });
    } catch {
      setStatus('Không đọc được Clipboard. Hãy cấp quyền hoặc bấm Đẩy trực tiếp từ App.', true);
    }
  });

  document.getElementById('btnClear').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLEAR_CONTRACT' }, () => {
      renderContract(null);
      setStatus('Đã xóa hợp đồng đang chờ trong Extension.', false);
    });
  });

  document.getElementById('btnResetMap').addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'CLEAR_CUSTOM_MAP', host: activeHost }, () => {
      if (activeHost) delete currentCustomMap[activeHost];
      renderPickerGrid();
      setStatus('Đã xóa toàn bộ vị trí ô đã học trên ' + (activeHost || 'trang này') + '.', false);
    });
  });
});
`;

const README_TXT = `================================================================
  VNPT ONEBSS AUTO-FILL ASSISTANT PRO v${ONEBSS_EXTENSION_VERSION} (CHROME / EDGE)
================================================================

TINH NANG MOI TREN BAN v${ONEBSS_EXTENSION_VERSION}:
- Ho tro day du 2 menu lap dat moi OneBSS:
  1) Tab Khach hang (F2): Thong tin khach hang + Thong tin thanh toan
     (Tu dong dien ca 2 khu vuc MST, Dien thoai, Email, Dia chi KH/NDD/TT/CT/BC,
      So giay to, Ngay cap, Noi cap, Loai KH, Loai giay to, Chu TK, Ngan hang...)
  2) Tab Thue bao (F3): Thong tin thue bao + Bang chi tiet VNPT CA / DVCNTT
     (Dich vu, Loai hinh, Kieu yeu cau, Thang CK, Ten/Dia chi TB & LD, Ma TB,
      Ma phu luc, Ngay ky/Bat dau, Chu quan, Loai chung thu so, Goi cuoc,
      SDT/Email lien he, User name, MST, L (Phuong/Xa), ST (Tinh/TP), OU, O,
      Hinh thuc sinh cap khoa, So thang...)
- Tu dong chon Dropdown (<select>) thong minh theo tieng Viet co/khong dau.
- Thanh dieu khien noi [1B Pro] ngay tren man hinh OneBSS + phim tat nhanh:
    Alt + Shift + 1 : Tu dien Tab F2 (Khach hang & Thanh toan)
    Alt + Shift + 2 : Tu dien Tab F3 (Thue bao & VNPT CA)
    Alt + Shift + C : Lay nguoc MA_GD / MA_KH / MA_TT / MA_TB ve App
- Doc duoc ca cac o ReadOnly/Disabled khi thu thap MA_GD / MA_KH / MA_TT / MA_TB.

HUONG DAN CAI DAT / CAP NHAT:
1. Giai nen file .zip vao thu muc co dinh (neu dang dung ban v1.0.0, giai nen
   de len thu muc cu hoac chon thu muc moi).
2. Mo chrome://extensions (Chrome) hoac edge://extensions (Edge).
3. Bat Developer mode -> bam Load unpacked -> chon thu muc chua manifest.json
   (neu da cai truoc do, chi can bam nut Reload ↻ tren the Extension!).
================================================================
`;

export function buildOneBssExtensionZipBlob(options?: {
  extraOneBssOrigin?: string;
}): { blob: Blob; fileName: string } {
  const zip = new PizZip();
  const rootFolder = 'VNPT_OneBSS_AutoFill_Pro_v2';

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
    fileName: `VNPT_OneBSS_AutoFill_Pro_v${ONEBSS_EXTENSION_VERSION}.zip`,
  };
}
