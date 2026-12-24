import PizZip from 'pizzip';
import { ContractRecord } from '../types';
import { formatDateVN, parseRecordServices } from './formatters';

export const ONEBSS_EXTENSION_VERSION = '1.0.0';
export const ONEBSS_CLIPBOARD_PREFIX = 'VNPT_ONEBSS_JSON::';

export interface OneBssExtensionContractPayload {
  recordId: string;
  sentAt: string;
  taxId: string;
  customerName: string;
  customerAddress: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdCard: string;
  representativeIdDate: string;
  representativeIdPlace: string;
  customerPhone: string;
  customerEmail: string;
  contractNumber: string;
  service: string;
  packageName: string;
  cycleMonths: string;
  feePreTax: string;
  equipmentFee: string;
  onebssCustomerCode: string;
  onebssTransactionCode: string;
  paymentCode: string;
  subscriberCode: string;
  serviceSerial: string;
  note: string;
}

export interface OneBssCapturedCodes {
  onebssTransactionCode?: string;
  onebssCustomerCode?: string;
  paymentCode?: string;
  subscriberCode?: string;
  sourceUrl?: string;
  capturedAt?: string;
}

export function buildExtensionPayloadFromRecord(
  record: ContractRecord,
  extras?: { resolvedPhone?: string; resolvedOneBssCustomerCode?: string }
): OneBssExtensionContractPayload {
  return {
    recordId: record.id,
    sentAt: new Date().toISOString(),
    taxId: (record.taxId || '').trim(),
    customerName: (record.customerName || '').trim(),
    customerAddress: (record.customerAddress || '').trim(),
    representativeName: (record.representativeName || '').trim(),
    representativeTitle: (record.representativeTitle || '').trim(),
    representativeIdCard: (record.representativeIdCard || '').trim(),
    representativeIdDate: record.representativeIdDate
      ? formatDateVN(record.representativeIdDate)
      : '',
    representativeIdPlace: (record.representativeIdPlace || '').trim(),
    customerPhone: (record.customerPhone || extras?.resolvedPhone || '').trim(),
    customerEmail: (record.customerEmail || '').trim(),
    contractNumber: (record.contractNumber || '').trim(),
    service: parseRecordServices(record).join(', '),
    packageName: (record.packageName || '').trim(),
    cycleMonths: record.cycleMonths ? String(record.cycleMonths) : '',
    feePreTax: record.feePreTax ? String(Math.round(record.feePreTax)) : '',
    equipmentFee:
      Number(record.equipmentFee) > 0 ? String(Math.round(Number(record.equipmentFee))) : '',
    onebssCustomerCode: (
      record.onebssCustomerCode ||
      extras?.resolvedOneBssCustomerCode ||
      ''
    ).trim(),
    onebssTransactionCode: (record.onebssTransactionCode || '').trim(),
    paymentCode: (record.paymentCode || '').trim(),
    subscriberCode: (record.subscriberCode || '').trim(),
    serviceSerial: (record.serviceSerial || '').trim(),
    note: (record.note || '').trim(),
  };
}

export function serializeExtensionClipboardPacket(
  payload: OneBssExtensionContractPayload
): string {
  return `${ONEBSS_CLIPBOARD_PREFIX}${JSON.stringify(payload)}`;
}

/**
 * Push a contract payload to the installed Chrome/Edge Extension via window.postMessage
 * (handled by bridge.js content script).
 */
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

  // Small emerald dot accent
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
    name: 'VNPT OneBSS Auto-Fill Assistant',
    short_name: 'OneBSS AutoFill',
    version: ONEBSS_EXTENSION_VERSION,
    description:
      'Tự điền nhanh thông tin khách hàng & hợp đồng từ VNPT App sang Form OneBSS chỉ với 1 chạm, đồng thời lấy ngược MA_GD / MA_KH / MA_TT / MA_TB về App.',
    permissions: ['storage', 'activeTab', 'scripting', 'clipboardRead'],
    host_permissions: [...hostPermissions, '<all_urls>'],
    icons: {
      '16': 'icons/icon16.png',
      '48': 'icons/icon48.png',
      '128': 'icons/icon128.png',
    },
    action: {
      default_title: 'VNPT OneBSS Auto-Fill (1 chạm)',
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

const BACKGROUND_JS = `// VNPT OneBSS Auto-Fill Extension — Background Service Worker (MV3)
const STORAGE_KEY_CONTRACT = 'vnptOneBssActiveContract';
const STORAGE_KEY_CAPTURED = 'vnptOneBssCapturedCodes';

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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'STORE_CONTRACT' && msg.payload) {
    chrome.storage.local.set({ [STORAGE_KEY_CONTRACT]: msg.payload }, () => {
      updateBadge(true);
      sendResponse({ ok: true, recordId: msg.payload.recordId || '' });
    });
    return true;
  }

  if (msg.type === 'GET_CONTRACT') {
    chrome.storage.local.get([STORAGE_KEY_CONTRACT, STORAGE_KEY_CAPTURED], (res) => {
      sendResponse({
        ok: true,
        payload: res[STORAGE_KEY_CONTRACT] || null,
        capturedCodes: res[STORAGE_KEY_CAPTURED] || null,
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

  if (msg.type === 'PUSH_CAPTURED_TO_APP' && msg.codes) {
    chrome.storage.local.set({ [STORAGE_KEY_CAPTURED]: msg.codes }, () => {
      // Broadcast captured OneBSS codes to all open tabs so our VNPT App receives them live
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

const BRIDGE_JS = `// VNPT OneBSS Auto-Fill Extension — App & OneBSS Content Bridge
(() => {
  if (window.__VNPT_ONEBSS_BRIDGE_LOADED__) return;
  window.__VNPT_ONEBSS_BRIDGE_LOADED__ = true;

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

  // Announce presence automatically when app loads
  setTimeout(() => {
    window.postMessage(
      { source: 'VNPT_EXT_ONEBSS_BRIDGE', type: 'PONG', version: EXT_VERSION },
      '*'
    );
  }, 400);

  // 2. Listen for messages from Extension Popup / Background (Auto-Fill, Picker, Capture, Forward)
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
      const result = runOneBssAutoFill(msg.payload, msg.customMap || {});
      sendResponse(result);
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

  function isVisibleInput(el) {
    if (!el) return false;
    if (el.disabled || el.readOnly) return false;
    const tag = (el.tagName || '').toUpperCase();
    if (tag !== 'INPUT' && tag !== 'TEXTAREA') return false;
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (['hidden', 'submit', 'button', 'checkbox', 'radio', 'file', 'image', 'reset'].includes(type)) {
      return false;
    }
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 12 && rect.height > 10;
  }

  function collectAllInputs(root = document) {
    const out = [];
    const walk = (node) => {
      if (!node) return;
      const list = node.querySelectorAll ? node.querySelectorAll('input, textarea') : [];
      for (const el of list) {
        if (isVisibleInput(el)) out.push(el);
      }
      // Also traverse open shadow roots
      const allEls = node.querySelectorAll ? node.querySelectorAll('*') : [];
      for (const el of allEls) {
        if (el.shadowRoot) walk(el.shadowRoot);
      }
    };
    walk(root);
    return out;
  }

  function getFieldDescriptors(el) {
    const parts = [];
    if (el.name) parts.push(el.name);
    if (el.id) parts.push(el.id);
    if (el.placeholder) parts.push(el.placeholder);
    if (el.getAttribute('aria-label')) parts.push(el.getAttribute('aria-label'));
    if (el.getAttribute('data-field')) parts.push(el.getAttribute('data-field'));
    if (el.getAttribute('formcontrolname')) parts.push(el.getAttribute('formcontrolname'));

    // Linked <label for="id">
    if (el.id) {
      const lbl = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (lbl && lbl.textContent) parts.push(lbl.textContent);
    }

    // Closest wrapper label / OneBSS Vue .info-row .key / .form-group label / table previous <td>
    const row =
      el.closest('.info-row, .form-group, .el-form-item, .ant-form-item, .row, tr, .box-form-item') ||
      el.parentElement;
    if (row) {
      const lbls = row.querySelectorAll(
        'label, .key, .label, .el-form-item__label, .ant-form-item-label, .control-label, th'
      );
      for (const l of lbls) {
        if (!l.contains(el) && l.textContent && l.textContent.trim().length <= 65) {
          parts.push(l.textContent.trim());
        }
      }
      // Check previous sibling cell in table forms
      const td = el.closest('td');
      if (td && td.previousElementSibling && td.previousElementSibling.textContent) {
        const prevTxt = td.previousElementSibling.textContent.trim();
        if (prevTxt.length <= 65) parts.push(prevTxt);
      }
    }

    return norm(parts.join(' '));
  }

  function setNativeInputValue(el, value) {
    const strVal = String(value ?? '');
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

    // Visual emerald highlight feedback
    const prevOutline = el.style.outline;
    const prevBg = el.style.backgroundColor;
    el.style.outline = '2px solid #059669';
    el.style.backgroundColor = '#ecfdf5';
    setTimeout(() => {
      el.style.outline = prevOutline;
      el.style.backgroundColor = prevBg;
    }, 2400);
  }

  const FIELD_RULES = [
    {
      key: 'taxId',
      label: 'MST / CCCD',
      positive: ['ma so thue', 'mst', 'tax', 'masothue', 'so giay to', 'ma thue'],
      negative: ['dai dien', 'ngay', 'noi'],
    },
    {
      key: 'customerName',
      label: 'Tên khách hàng',
      positive: ['ten khach hang', 'ten kh', 'ten don vi', 'ten cong ty', 'ten thanh toan', 'ten thue bao', 'ten_kh', 'tenkh'],
      negative: ['dai dien', 'nguoi lien he', 'nguoi nhan', 'giao dich', 'goi cuoc'],
    },
    {
      key: 'customerAddress',
      label: 'Địa chỉ',
      positive: ['dia chi khach hang', 'dia chi thanh toan', 'dia chi lap dat', 'dia chi', 'diachi', 'address'],
      negative: ['email', 'thu dien tu', 'ip', 'mac'],
    },
    {
      key: 'representativeName',
      label: 'Người đại diện',
      positive: ['nguoi dai dien', 'dai dien phap luat', 'ddpl', 'nguoi_dd', 'nguoidaidien', 'nguoi lien he', 'ho ten nguoi'],
      negative: ['chuc vu', 'cccd', 'cmnd', 'sdt', 'dien thoai', 'ngay'],
    },
    {
      key: 'representativeTitle',
      label: 'Chức vụ',
      positive: ['chuc vu', 'chuc danh', 'chucvu', 'chuc_vu'],
      negative: [],
    },
    {
      key: 'representativeIdCard',
      label: 'Số CCCD / CMND',
      positive: ['so cccd', 'cccd', 'cmnd', 'can cuoc', 'so_gt', 'so giay to', 'cmnd cccd', 'cmt'],
      negative: ['ngay cap', 'noi cap', 'mst'],
    },
    {
      key: 'representativeIdDate',
      label: 'Ngày cấp CCCD',
      positive: ['ngay cap', 'ngaycap', 'ngay_cap'],
      negative: ['het han', 'sinh', 'hop dong', 'hoa don'],
    },
    {
      key: 'representativeIdPlace',
      label: 'Nơi cấp CCCD',
      positive: ['noi cap', 'noicap', 'noi_cap'],
      negative: [],
    },
    {
      key: 'customerPhone',
      label: 'Số điện thoại',
      positive: ['so dien thoai', 'dien thoai', 'sdt', 'so_dt', 'mobile', 'phone', 'so dt', 'tel'],
      negative: ['fax'],
    },
    {
      key: 'customerEmail',
      label: 'Email',
      positive: ['email', 'thu dien tu', 'e mail', 'mail'],
      negative: [],
    },
    {
      key: 'contractNumber',
      label: 'Số hợp đồng',
      positive: ['so hop dong', 'so hd', 'so_hd', 'ma hop dong', 'sohd'],
      negative: ['hoa don', 'ngay'],
    },
    {
      key: 'serviceSerial',
      label: 'Serial USB Token / Thiết bị',
      positive: ['serial', 'so seri', 'ma thiet bi', 'token', 'seri'],
      negative: ['hoa don'],
    },
    {
      key: 'note',
      label: 'Ghi chú',
      positive: ['ghi chu', 'ghichu', 'ghi_chu', 'noi dung'],
      negative: [],
    },
  ];

  function showFloatingToast(text, isWarning) {
    const id = 'vnpt-onebss-autofill-toast';
    const existing = document.getElementById(id);
    if (existing) existing.remove();
    const div = document.createElement('div');
    div.id = id;
    div.textContent = text;
    Object.assign(div.style, {
      position: 'fixed',
      bottom: '20px',
      right: '20px',
      zIndex: '2147483647',
      background: isWarning ? '#b45309' : '#005aab',
      color: '#ffffff',
      padding: '10px 14px',
      borderRadius: '10px',
      fontSize: '12.5px',
      fontWeight: '700',
      fontFamily: 'system-ui, -apple-system, sans-serif',
      boxShadow: '0 10px 25px rgba(15, 23, 42, 0.28)',
      maxWidth: '360px',
    });
    document.body.appendChild(div);
    setTimeout(() => {
      div.remove();
    }, 3600);
  }

  function runOneBssAutoFill(payload, customMap) {
    const filledFields = [];
    const usedEls = new Set();

    // 1. Apply user-taught custom CSS selectors for this host first
    const hostMap = (customMap && customMap[window.location.hostname]) || {};
    for (const [fieldKey, selector] of Object.entries(hostMap)) {
      const val = String(payload[fieldKey] || '').trim();
      if (!val || !selector) continue;
      try {
        const el = document.querySelector(selector);
        if (el && isVisibleInput(el) && !usedEls.has(el)) {
          setNativeInputValue(el, val);
          usedEls.add(el);
          filledFields.push(fieldKey);
        }
      } catch {}
    }

    // 2. Smart heuristic matching for remaining fields
    const inputs = collectAllInputs(document).map((el) => ({
      el,
      desc: getFieldDescriptors(el),
    }));

    for (const rule of FIELD_RULES) {
      if (filledFields.includes(rule.key)) continue;
      const val = String(payload[rule.key] || '').trim();
      if (!val) continue;

      let bestCandidate = null;
      let bestScore = 0;

      for (const item of inputs) {
        if (usedEls.has(item.el)) continue;
        if (!item.desc) continue;
        if (rule.negative.some((neg) => item.desc.includes(neg))) continue;

        let score = 0;
        for (const pos of rule.positive) {
          if (item.desc === pos) score = Math.max(score, 100);
          else if (item.desc.includes(pos)) score = Math.max(score, 50 + pos.length);
        }

        if (score > bestScore) {
          bestScore = score;
          bestCandidate = item.el;
        }
      }

      if (bestCandidate && bestScore > 0) {
        setNativeInputValue(bestCandidate, val);
        usedEls.add(bestCandidate);
        filledFields.push(rule.key);
      }
    }

    if (filledFields.length > 0) {
      showFloatingToast(
        '✓ VNPT OneBSS Auto-Fill: Đã tự điền ' + filledFields.length + ' ô thông tin!',
        false
      );
    } else {
      showFloatingToast(
        'Không tìm thấy ô nhập liệu khớp trên trang này. Hãy dùng "Học vị trí ô" trong popup!',
        true
      );
    }

    return { ok: true, filledCount: filledFields.length, filledFields };
  }

  function captureOneBssCodesFromPage() {
    const codes = {
      onebssTransactionCode: '',
      onebssCustomerCode: '',
      paymentCode: '',
      subscriberCode: '',
      sourceUrl: window.location.href,
      capturedAt: new Date().toISOString(),
    };

    const inputs = collectAllInputs(document);
    for (const el of inputs) {
      const val = String(el.value || '').trim();
      if (!val || val.length > 60) continue;
      const desc = getFieldDescriptors(el);
      if (!codes.onebssTransactionCode && /(ma gd|ma giao dich|magd|ma_gd)/.test(desc)) {
        codes.onebssTransactionCode = val;
      } else if (!codes.onebssCustomerCode && /(ma kh|ma khach hang|makh|ma_kh)/.test(desc)) {
        codes.onebssCustomerCode = val;
      } else if (!codes.paymentCode && /(ma tt|ma thanh toan|matt|ma_tt)/.test(desc)) {
        codes.paymentCode = val;
      } else if (!codes.subscriberCode && /(ma tb|ma thue bao|matb|ma_tb|account)/.test(desc)) {
        codes.subscriberCode = val;
      }
    }

    // Fallback: regex scan visible page text for OneBSS labeled codes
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
        ? '✓ Đã thu thập ' + foundCount + ' mã OneBSS và gửi ngược về VNPT App!'
        : 'Chưa thấy MA_GD / MA_KH / MA_TT / MA_TB hiển thị rõ trên màn hình này.',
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
      'Chế độ học ô OneBSS: Hãy CLICK vào ô nhập "' + fieldLabel + '" trên trang OneBSS (nhấn ESC để hủy)',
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
      if (t && isVisibleInput(t)) {
        t.style.outline = '2px dashed #0284c7';
        lastHover = t;
      }
    };

    const onKey = (e) => {
      if (e.key === 'Escape') {
        cleanup();
        showFloatingToast('Đã hủy chọn ô OneBSS.', true);
      }
    };

    const onClick = (e) => {
      const t = e.target;
      if (!t || !isVisibleInput(t)) return;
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
            '✓ Đã nhớ vị trí ô "' + fieldLabel + '" trên ' + host + '!',
            false
          );
        });
      });
    };

    document.addEventListener('mouseover', onOver, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
  }
})();
`;

const POPUP_CSS = `* { box-sizing: border-box; margin: 0; padding: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
body { width: 355px; background: #f8fafc; color: #0f172a; font-size: 12px; }
.header { background: linear-gradient(135deg, #005aab, #0284c7); color: #fff; padding: 12px 14px; }
.header-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.title { font-size: 13.5px; font-weight: 800; }
.ver { font-size: 10px; background: rgba(255,255,255,0.2); padding: 2px 6px; border-radius: 99px; font-weight: 700; }
.sub { font-size: 11px; color: #e0f2fe; margin-top: 3px; }
.body { padding: 12px; display: flex; flex-direction: column; gap: 10px; }
.card { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px; }
.cust-name { font-size: 13px; font-weight: 800; color: #0f172a; }
.cust-meta { font-size: 11px; color: #475569; margin-top: 3px; font-family: ui-monospace, monospace; }
.empty { text-align: center; padding: 14px 10px; color: #64748b; font-size: 11.5px; }
.btn { width: 100%; border: none; border-radius: 9px; padding: 9px 12px; font-weight: 800; font-size: 12px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px; transition: opacity 0.15s; }
.btn:hover { opacity: 0.92; }
.btn:disabled { opacity: 0.45; cursor: not-allowed; }
.btn-primary { background: #005aab; color: #fff; }
.btn-emerald { background: #059669; color: #fff; }
.btn-outline { background: #fff; color: #334155; border: 1px solid #cbd5e1; font-weight: 700; font-size: 11.5px; padding: 7px 10px; }
.row-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.status { font-size: 11px; font-weight: 600; padding: 7px 9px; border-radius: 8px; display: none; }
.status.ok { display: block; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; }
.status.warn { display: block; background: #fffbeb; color: #92400e; border: 1px solid #fde68a; }
.section-title { font-size: 11px; font-weight: 800; color: #475569; text-transform: uppercase; letter-spacing: 0.03em; margin-bottom: 6px; }
.picker-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.picker-btn { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 7px; padding: 5px 7px; font-size: 11px; font-weight: 600; color: #1e293b; cursor: pointer; text-align: left; }
.picker-btn:hover { background: #e0f2fe; border-color: #38bdf8; color: #005aab; }
.fields-preview { max-height: 150px; overflow-y: auto; display: flex; flex-direction: column; gap: 4px; }
.field-line { display: flex; justify-content: space-between; gap: 8px; padding: 4px 6px; border-radius: 6px; background: #f8fafc; border: 1px solid #e2e8f0; cursor: pointer; }
.field-line:hover { background: #eff6ff; border-color: #93c5fd; }
.fl-k { font-size: 10px; font-weight: 700; color: #64748b; }
.fl-v { font-size: 11px; font-weight: 700; color: #0f172a; text-align: right; max-width: 210px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
`;

const POPUP_HTML = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <title>VNPT OneBSS Auto-Fill</title>
  <link rel="stylesheet" href="popup.css" />
</head>
<body>
  <div class="header">
    <div class="header-top">
      <div class="title">VNPT OneBSS Auto-Fill</div>
      <span class="ver">v${ONEBSS_EXTENSION_VERSION}</span>
    </div>
    <div class="sub">Tự điền 1 chạm từ VNPT App sang Form OneBSS</div>
  </div>
  <div class="body">
    <div id="statusBox" class="status"></div>

    <div id="contractCard" class="card">
      <div class="empty">Chưa có hợp đồng nào được gửi từ VNPT App.<br/>Hãy bấm "Đẩy sang Extension" trong App hoặc bấm nút Dán bên dưới.</div>
    </div>

    <button id="btnAutoFill" class="btn btn-primary" disabled>
      ⚡ Tự điền Form OneBSS ngay (1 chạm)
    </button>

    <button id="btnCaptureCodes" class="btn btn-emerald">
      📥 Lấy MA_GD / MA_KH / MA_TT / MA_TB về App
    </button>

    <div class="row-btns">
      <button id="btnPasteClipboard" class="btn btn-outline">📋 Dán HĐ từ Clipboard</button>
      <button id="btnClear" class="btn btn-outline">🗑 Xóa bộ nhớ tạm</button>
    </div>

    <div class="card">
      <div class="section-title">Chế độ học vị trí ô OneBSS (nếu form tỉnh khác tên)</div>
      <div class="picker-grid" id="pickerGrid"></div>
    </div>
  </div>
  <script src="popup.js"></script>
</body>
</html>
`;

const POPUP_JS = `// VNPT OneBSS Auto-Fill Extension — Popup Controller
const CLIPBOARD_PREFIX = '${ONEBSS_CLIPBOARD_PREFIX}';
const PICKER_FIELDS = [
  ['taxId', 'MST / CCCD'],
  ['customerName', 'Tên khách hàng'],
  ['customerAddress', 'Địa chỉ'],
  ['representativeName', 'Người đại diện'],
  ['representativeIdCard', 'Số CCCD ĐDPL'],
  ['customerPhone', 'SĐT liên hệ'],
  ['customerEmail', 'Email'],
  ['contractNumber', 'Số hợp đồng'],
];

let activePayload = null;

function setStatus(msg, isWarn) {
  const el = document.getElementById('statusBox');
  el.textContent = msg;
  el.className = 'status ' + (isWarn ? 'warn' : 'ok');
}

function renderContract(payload) {
  activePayload = payload;
  const card = document.getElementById('contractCard');
  const btnFill = document.getElementById('btnAutoFill');

  if (!payload) {
    card.innerHTML =
      '<div class="empty">Chưa có hợp đồng nào được gửi từ VNPT App.<br/>Mở Chi tiết HĐ → bấm <b>Đẩy sang Extension</b> hoặc <b>Dán HĐ từ Clipboard</b>.</div>';
    btnFill.disabled = true;
    return;
  }

  btnFill.disabled = false;
  const previewRows = [
    ['MST', payload.taxId],
    ['Địa chỉ', payload.customerAddress],
    ['ĐDPL', payload.representativeName],
    ['CCCD', payload.representativeIdCard],
    ['SĐT', payload.customerPhone],
    ['Email', payload.customerEmail],
    ['Số HĐ', payload.contractNumber],
    ['Dịch vụ', payload.service],
    ['Serial', payload.serviceSerial],
  ].filter(([, v]) => Boolean(v));

  card.innerHTML = '';
  const nameEl = document.createElement('div');
  nameEl.className = 'cust-name';
  nameEl.textContent = payload.customerName || 'Khách hàng VNPT';
  card.appendChild(nameEl);

  const metaEl = document.createElement('div');
  metaEl.className = 'cust-meta';
  metaEl.textContent = [payload.taxId ? 'MST: ' + payload.taxId : '', payload.packageName || payload.service]
    .filter(Boolean)
    .join(' · ');
  card.appendChild(metaEl);

  if (previewRows.length > 0) {
    const list = document.createElement('div');
    list.className = 'fields-preview';
    list.style.marginTop = '7px';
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

document.addEventListener('DOMContentLoaded', () => {
  chrome.runtime.sendMessage({ type: 'GET_CONTRACT' }, (res) => {
    renderContract((res && res.payload) || null);
  });

  // Render field picker buttons
  const pickerGrid = document.getElementById('pickerGrid');
  for (const [key, label] of PICKER_FIELDS) {
    const btn = document.createElement('button');
    btn.className = 'picker-btn';
    btn.textContent = '🎯 ' + label;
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
    pickerGrid.appendChild(btn);
  }

  document.getElementById('btnAutoFill').addEventListener('click', async () => {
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
          payload: activePayload,
          customMap: store.vnptOneBssCustomMap || {},
        },
        (res) => {
          if (chrome.runtime.lastError) {
            setStatus('Không thể điền trên trang hệ thống của trình duyệt. Hãy chuyển sang tab OneBSS!', true);
            return;
          }
          if (res && res.filledCount > 0) {
            setStatus('✓ Đã tự điền ' + res.filledCount + ' ô vào Form OneBSS!', false);
          } else {
            setStatus('Chưa khớp ô nào trên trang hiện tại. Hãy dùng nút 🎯 học vị trí ô bên dưới.', true);
          }
        }
      );
    });
  });

  document.getElementById('btnCaptureCodes').addEventListener('click', async () => {
    const tab = await getActiveTab();
    if (!tab || !tab.id) return;
    await ensureBridgeInjected(tab.id);
    chrome.tabs.sendMessage(tab.id, { type: 'CAPTURE_ONEBSS_CODES' }, (res) => {
      if (chrome.runtime.lastError || !res || !res.codes) {
        setStatus('Hãy mở đúng tab OneBSS đang hiện MA_GD / MA_KH rồi thử lại.', true);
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
});
`;

const README_TXT = `================================================================
  HUONG DAN CAI DAT TIEN ICH VNPT ONEBSS AUTO-FILL (CHROME / EDGE)
================================================================

Buoc 1: Giai nen (Extract All) file .zip nay ra mot thu muc co dinh
        (vi du: D:\\VNPT_OneBSS_Extension) - khong xoa thu muc sau khi cai.

Buoc 2: Mo trinh duyet Chrome hoac Microsoft Edge va go vao thanh dia chi:
        - Tren Chrome:  chrome://extensions
        - Tren Edge:    edge://extensions

Buoc 3: Bat cong tac "Che do danh cho nha phat trien" (Developer mode)
        o goc tren ben phai man hinh.

Buoc 4: Bam nut "Tai tien ich da giai nen" (Load unpacked) -> chon dung
        thu muc vua giai nen (thu muc co chua file manifest.json).

Buoc 5: Bam bieu tuong manh ghep (Extensions) tren goc phai trinh duyet
        va bam GHIM (Pin) tien ich "VNPT OneBSS Auto-Fill" len thanh cong cu.

----------------------------------------------------------------
CACH SU DUNG HANG NGAY:
1. Trong VNPT App: Mo chi tiet hop dong -> bam "Copy OneBSS" hoac "Auto-Fill OneBSS"
   -> bam "Day sang Extension OneBSS".
2. Chuyen sang tab OneBSS dang mo form lap hop dong -> bam bieu tuong [1B]
   o goc phai trinh duyet -> bam "Tu dien Form OneBSS ngay (1 cham)".
3. Neu tinh/ban co o nhap dac thu: Bam nut "Hoc vi tri o" trong popup va
   click 1 lan vao o do tren OneBSS -> Extension se nho vinh vien!
4. Sau khi lap xong tren OneBSS: Bam "Lay MA_GD / MA_KH / MA_TT / MA_TB ve App"
   de tu day bo ma nguoc lai ve hop dong tren VNPT App!
================================================================
`;

export function buildOneBssExtensionZipBlob(options?: {
  extraOneBssOrigin?: string;
}): { blob: Blob; fileName: string } {
  const zip = new PizZip();
  const rootFolder = 'VNPT_OneBSS_AutoFill_Extension';

  zip.file(`${rootFolder}/manifest.json`, buildManifestJson(options?.extraOneBssOrigin));
  zip.file(`${rootFolder}/background.js`, BACKGROUND_JS);
  zip.file(`${rootFolder}/bridge.js`, BRIDGE_JS);
  zip.file(`${rootFolder}/popup.html`, POPUP_HTML);
  zip.file(`${rootFolder}/popup.css`, POPUP_CSS);
  zip.file(`${rootFolder}/popup.js`, POPUP_JS);
  zip.file(`${rootFolder}/HUONG_DAN_CAI_DAT.txt`, README_TXT);

  // Generate crisp PNG icons dynamically via canvas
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
    fileName: `VNPT_OneBSS_AutoFill_Extension_v${ONEBSS_EXTENSION_VERSION}.zip`,
  };
}
