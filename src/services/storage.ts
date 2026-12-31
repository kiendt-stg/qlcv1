import { initializeApp, FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously, Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  getDocsFromServer,
  onSnapshot,
  runTransaction,
  DocumentReference,
  CollectionReference,
  Firestore,
} from 'firebase/firestore';
import {
  ADMIN_SUPPORT_PHONE,
  DEFAULT_DOC_STATUSES,
  DEFAULT_SERVICES,
  DEFAULT_UNIT_HEADER,
  DELETED_USER_TTL_MS,
  LOCAL_USERS_DB_KEY,
  PENDING_SYNC_QUEUE_KEY,
  TRASH_RECORD_TTL_MS,
  createSampleRecords,
} from '../constants';
import {
  AuditActionCategory,
  AuditLogEntry,
  ContractRecord,
  SavedCustomerEntry,
  TrashedContractRecord,
  UserAccountData,
} from '../types';
import {
  compareRecordsByContractDateAsc,
  createDefaultProfile,
  formatDateVN,
  formatPeriodLabel,
  formatVND,
  isRecordLocked,
  getDefaultTaxRatePct,
  normalizePhoneVN,
  parseRecordServices,
} from '../utils/formatters';

const memoryStorageFallback: Record<string, string> = {};

export const safeStorage = {
  getItem(key: string): string | null {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return Object.prototype.hasOwnProperty.call(memoryStorageFallback, key)
        ? memoryStorageFallback[key]
        : null;
    }
  },
  setItem(key: string, value: string): void {
    try {
      window.localStorage.setItem(key, value);
    } catch {
      memoryStorageFallback[key] = String(value);
    }
  },
  removeItem(key: string): void {
    try {
      window.localStorage.removeItem(key);
    } catch {
      delete memoryStorageFallback[key];
    }
  },
};

const MANUAL_FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB7qHYQpVRXoG6JrL36FpZFNMNB4jQBg40',
  authDomain: 'congviec-f0f8c.firebaseapp.com',
  projectId: 'congviec-f0f8c',
  storageBucket: 'congviec-f0f8c.firebasestorage.app',
  messagingSenderId: '413070619583',
  appId: '1:413070619583:web:2e21c686ef02197554270a',
};

const appId = 'vnpt-worklog-payroll-app';
let firebaseApp: FirebaseApp | null = null;
let db: Firestore | null = null;
let auth: Auth | null = null;

try {
  firebaseApp = initializeApp(MANUAL_FIREBASE_CONFIG);
  auth = getAuth(firebaseApp);
  try {
    db = initializeFirestore(firebaseApp, {
      experimentalAutoDetectLongPolling: true,
      ignoreUndefinedProperties: true,
    });
  } catch {
    db = getFirestore(firebaseApp);
  }
} catch (err) {
  console.warn('Firebase init fallback to localStorage:', err);
}

export interface AuditActorMeta {
  actorUsername: string;
  actorDisplayName: string;
}

export type WorkspaceMutation = (
  | { type: 'upsertRecord'; record: ContractRecord }
  | { type: 'bulkAddRecords'; records: ContractRecord[] }
  | {
      type: 'moveRecordToTrash';
      recordId: string;
      fallbackRecord: ContractRecord;
      deletedAt: string;
    }
  | { type: 'restoreTrashRecord'; recordId: string }
  | { type: 'restoreAllTrash'; lockedPeriods: Record<string, boolean> }
  | { type: 'deleteTrashRecord'; recordId: string }
  | { type: 'emptyTrash' }
  | { type: 'pruneExpiredTrash' }
  | { type: 'addService'; value: string }
  | { type: 'renameService'; oldValue: string; newValue: string }
  | { type: 'deleteService'; value: string }
  | { type: 'addDocStatus'; value: string }
  | { type: 'renameDocStatus'; oldValue: string; newValue: string }
  | { type: 'deleteDocStatus'; value: string }
  | { type: 'toggleLockPeriod'; period: string; locked: boolean }
  | { type: 'upsertSavedCustomer'; customer: SavedCustomerEntry }
  | { type: 'deleteSavedCustomer'; customerId: string }
  | { type: 'updateFields'; fields: Partial<UserAccountData> }
) & { auditActor?: AuditActorMeta };

export function getLocalUsersStore(): Record<string, UserAccountData> {
  try {
    return JSON.parse(safeStorage.getItem(LOCAL_USERS_DB_KEY) || '{}');
  } catch {
    return {};
  }
}

export function setLocalUsersStore(store: Record<string, UserAccountData>): void {
  safeStorage.setItem(LOCAL_USERS_DB_KEY, JSON.stringify(store));
}

function getPendingQueueStore(): Record<string, WorkspaceMutation[]> {
  try {
    const parsed = JSON.parse(safeStorage.getItem(PENDING_SYNC_QUEUE_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function setPendingQueueStore(queue: Record<string, WorkspaceMutation[]>): void {
  safeStorage.setItem(PENDING_SYNC_QUEUE_KEY, JSON.stringify(queue));
}

export function hasPendingWorkspaceMutations(username: string): boolean {
  const uname = username.trim().toLowerCase();
  if (!uname) return false;
  const q = getPendingQueueStore();
  return Array.isArray(q[uname]) && q[uname].length > 0;
}

function getUserDocRef(username: string) {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, 'artifacts', appId, 'public', 'data', 'users', username);
}

let authInFlightPromise: Promise<boolean> | null = null;

export async function ensureAuthSignedIn(): Promise<boolean> {
  if (!auth) return false;
  if (auth.currentUser) return true;
  if (authInFlightPromise) return authInFlightPromise;

  authInFlightPromise = (async () => {
    try {
      const maybeReady = (auth as Auth & { authStateReady?: () => Promise<void> }).authStateReady;
      if (typeof maybeReady === 'function') {
        await maybeReady.call(auth);
      }
      if (auth.currentUser) return true;
      await signInAnonymously(auth);
      return Boolean(auth.currentUser);
    } catch (err) {
      console.warn('Firebase anonymous auth warning:', err);
      return false;
    } finally {
      authInFlightPromise = null;
    }
  })();

  return authInFlightPromise;
}

async function getDocFresh(docRef: DocumentReference) {
  try {
    return await getDocFromServer(docRef);
  } catch {
    return await getDoc(docRef);
  }
}

async function getDocsFresh(colRef: CollectionReference) {
  try {
    return await getDocsFromServer(colRef);
  } catch {
    return await getDocs(colRef);
  }
}

function pruneExpiredTrashList(
  items: TrashedContractRecord[] | undefined,
  nowMs = Date.now()
): TrashedContractRecord[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item) => {
    if (!item || !item.record || !item.deletedAt) return false;
    const ms = new Date(item.deletedAt).getTime();
    return Number.isFinite(ms) && nowMs - ms < TRASH_RECORD_TTL_MS;
  });
}

function normalizeUserAccount(uname: string, raw?: Partial<UserAccountData> | null): UserAccountData {
  const data = raw || {};
  const defaults = createDefaultProfile({
    displayName: data.displayName || uname,
    employeeCode: data.employeeCode || '',
    phoneNumber: normalizePhoneVN(data.phoneNumber || ''),
    jobTitle: data.jobTitle || '',
    workplace: data.workplace || '',
    unitHeader: data.unitHeader || DEFAULT_UNIT_HEADER,
    approverTitle: data.approverTitle || 'Xác nhận của Quản lý / Kế toán',
    approverJobTitle: data.approverJobTitle || '',
    approverName: data.approverName || '',
    preparerSignatureDataUrl: data.preparerSignatureDataUrl || '',
    preparerSignatureSigned: Boolean(data.preparerSignatureSigned),
  });

  return {
    ...data,
    ...defaults,
    username: uname,
    displayName: data.displayName || uname,
    role: uname === 'admin' ? 'admin' : data.role || 'member',
    failedLoginAttempts: Number(data.failedLoginAttempts) || 0,
    isLocked: Boolean(data.isLocked),
    lockedAt: data.lockedAt || '',
    lockedUntil: data.lockedUntil || '',
    records: (Array.isArray(data.records) ? data.records : [])
      .slice()
      .sort(compareRecordsByContractDateAsc),
    trashedRecords: pruneExpiredTrashList(data.trashedRecords),
    savedCustomers: Array.isArray(data.savedCustomers) ? data.savedCustomers : [],
    services:
      Array.isArray(data.services) && data.services.length
        ? [...data.services]
        : [...DEFAULT_SERVICES],
    docStatuses:
      Array.isArray(data.docStatuses) && data.docStatuses.length
        ? [...data.docStatuses]
        : [...DEFAULT_DOC_STATUSES],
    lockedPeriods:
      data.lockedPeriods && typeof data.lockedPeriods === 'object'
        ? { ...data.lockedPeriods }
        : {},
    ...(typeof data.monthlyTarget === 'number' && data.monthlyTarget > 0
      ? { monthlyTarget: Math.round(data.monthlyTarget) }
      : {}),
    googleClientId: data.googleClientId || '',
    pairedTelegramChats: Array.isArray(data.pairedTelegramChats)
      ? data.pairedTelegramChats
      : [],
    auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
  };
}

const MAX_AUDIT_LOGS_PER_USER = 300;

function makeAuditId(): string {
  return `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function appendAuditEntryToList(
  existing: AuditLogEntry[] | undefined,
  entry: AuditLogEntry | null
): AuditLogEntry[] {
  const list = Array.isArray(existing) ? existing : [];
  if (!entry) return list;
  return [entry, ...list].slice(0, MAX_AUDIT_LOGS_PER_USER);
}

function describeRecordDiff(prev: ContractRecord, next: ContractRecord): {
  changes: string[];
  category: AuditActionCategory;
  action: string;
} {
  const changes: string[] = [];
  if ((prev.contractDate || '') !== (next.contractDate || '')) {
    changes.push(`Ngày HĐ: ${formatDateVN(prev.contractDate) || '—'} → ${formatDateVN(next.contractDate) || '—'}`);
  }
  if ((prev.customerName || '') !== (next.customerName || '')) {
    changes.push(`Khách hàng: ${prev.customerName || '—'} → ${next.customerName || '—'}`);
  }
  if ((prev.docStatus || '') !== (next.docStatus || '')) {
    changes.push(`Hồ sơ: ${prev.docStatus || '—'} → ${next.docStatus || '—'}`);
  }
  if (Number(prev.feePreTax || 0) !== Number(next.feePreTax || 0)) {
    changes.push(`Phí DV: ${formatVND(prev.feePreTax)} → ${formatVND(next.feePreTax)}`);
  }
  const prevSvcQty = Math.max(1, Math.round(Number(prev.serviceQty || 1)));
  const nextSvcQty = Math.max(1, Math.round(Number(next.serviceQty || 1)));
  if (prevSvcQty !== nextSvcQty) {
    changes.push(`SL DV: ${prevSvcQty.toLocaleString('vi-VN')} → ${nextSvcQty.toLocaleString('vi-VN')}`);
  }
  const prevTaxPct =
    prev.taxRatePct !== undefined
      ? Number(prev.taxRatePct)
      : getDefaultTaxRatePct(prev.contractDate || prev.invoiceDate || '2026-12-31');
  const nextTaxPct =
    next.taxRatePct !== undefined
      ? Number(next.taxRatePct)
      : getDefaultTaxRatePct(next.contractDate || next.invoiceDate || '2026-12-31');
  if (prevTaxPct !== nextTaxPct) {
    changes.push(`Thuế GTGT: ${prevTaxPct}% → ${nextTaxPct}%`);
  }
  const prevTaxOvr =
    prev.serviceTaxOverride !== undefined && prev.serviceTaxOverride !== null
      ? Number(prev.serviceTaxOverride)
      : null;
  const nextTaxOvr =
    next.serviceTaxOverride !== undefined && next.serviceTaxOverride !== null
      ? Number(next.serviceTaxOverride)
      : null;
  if (prevTaxOvr !== nextTaxOvr) {
    changes.push(
      `Tiền thuế: ${prevTaxOvr !== null ? formatVND(prevTaxOvr) : 'Theo %'} → ${
        nextTaxOvr !== null ? formatVND(nextTaxOvr) : 'Theo %'
      }`
    );
  }
  if (Number(prev.equipmentFee || 0) !== Number(next.equipmentFee || 0)) {
    changes.push(`Phí TB: ${formatVND(prev.equipmentFee)} → ${formatVND(next.equipmentFee)}`);
  }
  if (Number(prev.equipmentQty || 0) !== Number(next.equipmentQty || 0)) {
    changes.push(`SL TB: ${prev.equipmentQty || 0} → ${next.equipmentQty || 0}`);
  }
  if ((prev.invoiceDate || '') !== (next.invoiceDate || '')) {
    changes.push(`Ngày HĐơn: ${formatDateVN(prev.invoiceDate) || 'Chưa xuất'} → ${formatDateVN(next.invoiceDate) || 'Chưa xuất'}`);
  }
  if ((prev.invoiceNo || '') !== (next.invoiceNo || '')) {
    changes.push(`Số HĐơn: ${prev.invoiceNo || '—'} → ${next.invoiceNo || '—'}`);
  }
  if ((prev.paymentDate || '') !== (next.paymentDate || '')) {
    changes.push(`Ngày TT: ${formatDateVN(prev.paymentDate) || 'Chưa TT'} → ${formatDateVN(next.paymentDate) || 'Chưa TT'}`);
  }
  if (Number(prev.unitSalaryPct || 0) !== Number(next.unitSalaryPct || 0)) {
    changes.push(`% Lương ĐG: ${prev.unitSalaryPct || 0}% → ${next.unitSalaryPct || 0}%`);
  }
  if (Number(prev.commissionPct || 0) !== Number(next.commissionPct || 0)) {
    changes.push(`% Hoa hồng: ${prev.commissionPct || 0}% → ${next.commissionPct || 0}%`);
  }
  if ((prev.packageName || '') !== (next.packageName || '')) {
    changes.push(`Gói: ${prev.packageName || '—'} → ${next.packageName || '—'}`);
  }
  if ((prev.subscriberCode || '') !== (next.subscriberCode || '')) {
    changes.push(`Mã TB: ${prev.subscriberCode || '—'} → ${next.subscriberCode || '—'}`);
  }
  if ((prev.paymentCode || '') !== (next.paymentCode || '')) {
    changes.push(`Mã TT: ${prev.paymentCode || '—'} → ${next.paymentCode || '—'}`);
  }
  if ((prev.taxId || '') !== (next.taxId || '')) {
    changes.push(`MST: ${prev.taxId || '—'} → ${next.taxId || '—'}`);
  }
  const prevSvcs = parseRecordServices(prev).join(', ');
  const nextSvcs = parseRecordServices(next).join(', ');
  if (prevSvcs !== nextSvcs) {
    changes.push(`Dịch vụ: ${prevSvcs || '—'} → ${nextSvcs || '—'}`);
  }
  const prevAtts = prev.attachments?.length || 0;
  const nextAtts = next.attachments?.length || 0;
  if (prevAtts !== nextAtts) {
    changes.push(`Chứng từ: ${prevAtts} → ${nextAtts} tệp`);
  }
  if ((prev.note || '') !== (next.note || '')) {
    changes.push('Cập nhật ghi chú');
  }

  const paymentChanged = (prev.paymentDate || '') !== (next.paymentDate || '');
  const invoiceChanged =
    (prev.invoiceDate || '') !== (next.invoiceDate || '') ||
    (prev.invoiceNo || '') !== (next.invoiceNo || '');

  let category: AuditActionCategory = 'contract';
  let action = 'Cập nhật hợp đồng';
  if (paymentChanged && changes.length <= 2) {
    category = 'payment';
    action = next.paymentDate ? 'Xác nhận thanh toán' : 'Hủy xác nhận thanh toán';
  } else if (invoiceChanged && !paymentChanged && changes.length <= 2) {
    category = 'payment';
    action = next.invoiceDate ? 'Cập nhật hóa đơn' : 'Xóa thông tin hóa đơn';
  }

  return { changes, category, action };
}

function buildMutationAuditEntry(
  base: UserAccountData,
  mutation: WorkspaceMutation,
  result: { changedFields: Partial<UserAccountData>; hasChanges: boolean },
  nowIso: string
): AuditLogEntry | null {
  if (!result.hasChanges) return null;

  const actorUsername = (mutation.auditActor?.actorUsername || base.username).trim().toLowerCase();
  const actorDisplayName =
    mutation.auditActor?.actorDisplayName || base.displayName || actorUsername;
  const targetUsername = base.username;
  const targetDisplayName = base.displayName || base.username;
  const currentRecords = Array.isArray(base.records) ? base.records : [];
  const currentTrash = pruneExpiredTrashList(base.trashedRecords);

  const mk = (
    category: AuditActionCategory,
    action: string,
    summary: string,
    details?: string
  ): AuditLogEntry => ({
    id: makeAuditId(),
    timestamp: nowIso,
    actorUsername,
    actorDisplayName,
    targetUsername,
    targetDisplayName,
    category,
    action,
    summary,
    ...(details ? { details } : {}),
  });

  switch (mutation.type) {
    case 'upsertRecord': {
      const rec = mutation.record;
      const prev = currentRecords.find((r) => r.id === rec.id);
      if (!prev) {
        return mk(
          'contract',
          'Thêm hợp đồng mới',
          `${rec.customerName || 'Khách hàng'} · Phí DV: ${formatVND(rec.feePreTax)}`,
          [
            rec.paymentCode ? `Mã TT: ${rec.paymentCode}` : '',
            rec.subscriberCode ? `Mã TB: ${rec.subscriberCode}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        );
      }
      const diff = describeRecordDiff(prev, rec);
      if (diff.changes.length === 0) return null;
      const preview = diff.changes.slice(0, 4).join(' | ');
      const extra = diff.changes.length > 4 ? ` (+${diff.changes.length - 4} mục)` : '';
      return mk(
        diff.category,
        diff.action,
        `${rec.customerName || prev.customerName}: ${preview}${extra}`,
        rec.paymentCode ? `Mã TT: ${rec.paymentCode}` : undefined
      );
    }

    case 'bulkAddRecords': {
      const addedCount = (result.changedFields.records?.length || currentRecords.length) - currentRecords.length;
      if (addedCount <= 0) return null;
      return mk(
        'contract',
        'Nhập hợp đồng từ Excel',
        `Đã thêm hàng loạt ${addedCount} hợp đồng mới`
      );
    }

    case 'moveRecordToTrash': {
      const found = currentRecords.find((r) => r.id === mutation.recordId) || mutation.fallbackRecord;
      return mk(
        'trash',
        'Xóa tạm hợp đồng',
        `Đưa vào thùng rác: ${found.customerName || mutation.recordId} (${formatVND(found.feePreTax)})`,
        found.paymentCode ? `Mã TT: ${found.paymentCode}` : undefined
      );
    }

    case 'restoreTrashRecord': {
      const found = currentTrash.find((t) => t.record.id === mutation.recordId);
      if (!found) return null;
      return mk(
        'trash',
        'Khôi phục hợp đồng',
        `Khôi phục từ thùng rác: ${found.record.customerName || mutation.recordId}`
      );
    }

    case 'restoreAllTrash': {
      const restoredCount =
        (result.changedFields.records?.length || currentRecords.length) - currentRecords.length;
      if (restoredCount <= 0) return null;
      return mk(
        'trash',
        'Khôi phục tất cả thùng rác',
        `Đã khôi phục ${restoredCount} hợp đồng từ thùng rác`
      );
    }

    case 'deleteTrashRecord': {
      const found = currentTrash.find((t) => t.record.id === mutation.recordId);
      return mk(
        'trash',
        'Xóa vĩnh viễn hợp đồng',
        `Xóa vĩnh viễn: ${found?.record.customerName || mutation.recordId}`
      );
    }

    case 'emptyTrash':
      return mk(
        'trash',
        'Dọn sạch thùng rác',
        `Đã xóa vĩnh viễn ${currentTrash.length} hợp đồng trong thùng rác`
      );

    case 'pruneExpiredTrash':
      return null;

    case 'toggleLockPeriod':
      return mk(
        'period',
        mutation.locked ? 'Chốt sổ kỳ lương' : 'Mở khóa kỳ lương',
        `${mutation.locked ? 'Khóa sổ' : 'Mở khóa'} kỳ tháng ${formatPeriodLabel(mutation.period)}`
      );

    case 'addService':
      return mk('config', 'Thêm dịch vụ', `Thêm dịch vụ mới: ${mutation.value.trim()}`);
    case 'renameService':
      return mk('config', 'Đổi tên dịch vụ', `Đổi dịch vụ: ${mutation.oldValue} → ${mutation.newValue.trim()}`);
    case 'deleteService':
      return mk('config', 'Xóa dịch vụ', `Xóa dịch vụ: ${mutation.value}`);
    case 'addDocStatus':
      return mk('config', 'Thêm trạng thái hồ sơ', `Thêm trạng thái: ${mutation.value.trim()}`);
    case 'renameDocStatus':
      return mk('config', 'Đổi tên trạng thái HS', `${mutation.oldValue} → ${mutation.newValue.trim()}`);
    case 'deleteDocStatus':
      return mk('config', 'Xóa trạng thái hồ sơ', `Xóa trạng thái: ${mutation.value}`);

    case 'upsertSavedCustomer':
      return mk(
        'config',
        'Lưu danh mục khách hàng',
        `${mutation.customer.customerName}${mutation.customer.taxId ? ` (${mutation.customer.taxId})` : ''}`
      );
    case 'deleteSavedCustomer': {
      const prevCust = (base.savedCustomers || []).find((c) => c.id === mutation.customerId);
      return mk(
        'config',
        'Xóa khách hàng khỏi danh mục',
        prevCust ? `${prevCust.customerName} (${prevCust.taxId || '—'})` : mutation.customerId
      );
    }

    case 'updateFields': {
      const keys = Object.keys(mutation.fields || {});
      if (keys.length === 0) return null;
      if (keys.every((k) => k === 'googleClientId')) {
        return mk('config', 'Cấu hình Google Drive', 'Cập nhật Google Client ID sao lưu Drive');
      }
      if (keys.every((k) => k === 'monthlyTarget')) {
        return mk(
          'config',
          'Cập nhật chỉ tiêu tháng',
          `Đặt chỉ tiêu doanh thu: ${Math.round(Number(mutation.fields.monthlyTarget) || 0).toLocaleString('vi-VN')} ₫`
        );
      }
      if (keys.length === 1 && keys[0] === 'unitHeader') {
        return mk('config', 'Cập nhật tiêu đề đơn vị', String(mutation.fields.unitHeader || ''));
      }
      if (keys.every((k) => k === 'preparerSignatureDataUrl' || k === 'preparerSignatureSigned')) {
        const signed = mutation.fields.preparerSignatureSigned;
        const hasImg = Boolean(mutation.fields.preparerSignatureDataUrl);
        if (keys.includes('preparerSignatureDataUrl') && !hasImg) {
          return mk('account', 'Xóa chữ ký người lập phiếu', `Đã gỡ chữ ký cá nhân khỏi @${base.username}`);
        }
        return mk(
          'account',
          signed ? 'Ký người lập phiếu' : 'Cập nhật chữ ký người lập phiếu',
          `Cập nhật chữ ký Người lập phiếu (${base.displayName || base.username})`
        );
      }
      return mk(
        'account',
        'Cập nhật thông tin hồ sơ',
        `Cập nhật hồ sơ cá nhân / đơn vị (${mutation.fields.displayName || base.displayName || base.username})`
      );
    }
  }
}

function applySingleMutation(
  base: UserAccountData,
  mutation: WorkspaceMutation,
  nowIso: string
): { next: UserAccountData; changedFields: Partial<UserAccountData>; hasChanges: boolean } {
  const currentRecords = Array.isArray(base.records) ? base.records : [];
  const rawTrash = Array.isArray(base.trashedRecords) ? base.trashedRecords : [];
  const currentTrash = pruneExpiredTrashList(rawTrash);
  const currentServices =
    Array.isArray(base.services) && base.services.length
      ? base.services
      : [...DEFAULT_SERVICES];
  const currentDocStatuses =
    Array.isArray(base.docStatuses) && base.docStatuses.length
      ? base.docStatuses
      : [...DEFAULT_DOC_STATUSES];
  const currentLocked =
    base.lockedPeriods && typeof base.lockedPeriods === 'object'
      ? { ...base.lockedPeriods }
      : {};
  const currentSavedCustomers = Array.isArray(base.savedCustomers) ? base.savedCustomers : [];

  switch (mutation.type) {
    case 'upsertRecord': {
      const stamped: ContractRecord = {
        ...mutation.record,
        updatedAt: mutation.record.updatedAt || nowIso,
      };
      const exists = currentRecords.some((r) => r.id === stamped.id);
      const nextRecords = (
        exists
          ? currentRecords.map((r) => (r.id === stamped.id ? stamped : r))
          : [...currentRecords, stamped]
      ).sort(compareRecordsByContractDateAsc);

      const nextTrash = currentTrash.filter((t) => t.record.id !== stamped.id);
      const changedFields: Partial<UserAccountData> = {
        records: nextRecords,
        ...(nextTrash.length !== rawTrash.length ? { trashedRecords: nextTrash } : {}),
      };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'bulkAddRecords': {
      const existingIds = new Set(currentRecords.map((r) => r.id));
      const additions = mutation.records
        .filter((r) => !existingIds.has(r.id))
        .map((r) => ({ ...r, updatedAt: r.updatedAt || nowIso }));
      if (additions.length === 0) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextRecords = [...currentRecords, ...additions].sort(compareRecordsByContractDateAsc);
      const changedFields: Partial<UserAccountData> = { records: nextRecords };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'moveRecordToTrash': {
      const found = currentRecords.find((r) => r.id === mutation.recordId);
      const targetRec = found || mutation.fallbackRecord;
      const nextRecords = currentRecords.filter((r) => r.id !== mutation.recordId);
      const dedupedTrash = currentTrash.filter((t) => t.record.id !== mutation.recordId);
      const nextTrash: TrashedContractRecord[] = [
        { record: targetRec, deletedAt: mutation.deletedAt },
        ...dedupedTrash,
      ];
      const changedFields: Partial<UserAccountData> = {
        records: nextRecords,
        trashedRecords: nextTrash,
      };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'restoreTrashRecord': {
      const targetItem = currentTrash.find((t) => t.record.id === mutation.recordId);
      if (!targetItem) {
        const trashChanged = currentTrash.length !== rawTrash.length;
        return {
          next: trashChanged ? { ...base, trashedRecords: currentTrash, updatedAt: nowIso } : base,
          changedFields: trashChanged ? { trashedRecords: currentTrash } : {},
          hasChanges: trashChanged,
        };
      }
      const exists = currentRecords.some((r) => r.id === targetItem.record.id);
      const nextRecords = (
        exists ? currentRecords : [...currentRecords, { ...targetItem.record, updatedAt: nowIso }]
      ).sort(compareRecordsByContractDateAsc);
      const nextTrash = currentTrash.filter((t) => t.record.id !== mutation.recordId);
      const changedFields: Partial<UserAccountData> = {
        records: nextRecords,
        trashedRecords: nextTrash,
      };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'restoreAllTrash': {
      if (currentTrash.length === 0) {
        const trashChanged = rawTrash.length > 0;
        return {
          next: trashChanged ? { ...base, trashedRecords: [], updatedAt: nowIso } : base,
          changedFields: trashChanged ? { trashedRecords: [] } : {},
          hasChanges: trashChanged,
        };
      }
      const mergedLocked = { ...mutation.lockedPeriods, ...currentLocked };
      const existingIds = new Set(currentRecords.map((r) => r.id));
      const toRestore: ContractRecord[] = [];
      const lockedRemaining: TrashedContractRecord[] = [];
      currentTrash.forEach((item) => {
        if (isRecordLocked(item.record, mergedLocked)) {
          lockedRemaining.push(item);
        } else if (!existingIds.has(item.record.id)) {
          existingIds.add(item.record.id);
          toRestore.push({ ...item.record, updatedAt: nowIso });
        }
      });
      const nextRecords = [...currentRecords, ...toRestore].sort(compareRecordsByContractDateAsc);
      const changedFields: Partial<UserAccountData> = {
        records: nextRecords,
        trashedRecords: lockedRemaining,
      };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'deleteTrashRecord': {
      const nextTrash = currentTrash.filter((t) => t.record.id !== mutation.recordId);
      const changedFields: Partial<UserAccountData> = { trashedRecords: nextTrash };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: nextTrash.length !== rawTrash.length,
      };
    }

    case 'emptyTrash': {
      const changedFields: Partial<UserAccountData> = { trashedRecords: [] };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: rawTrash.length > 0,
      };
    }

    case 'pruneExpiredTrash': {
      const hasExpired = currentTrash.length !== rawTrash.length;
      if (!hasExpired) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const changedFields: Partial<UserAccountData> = { trashedRecords: currentTrash };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'addService': {
      const val = mutation.value.trim();
      if (!val || currentServices.some((s) => s.toLowerCase() === val.toLowerCase())) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextServices = [...currentServices, val];
      const changedFields: Partial<UserAccountData> = { services: nextServices };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'renameService': {
      const oldVal = mutation.oldValue;
      const newVal = mutation.newValue.trim();
      if (!oldVal || !newVal) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextServices = currentServices.map((s) => (s === oldVal ? newVal : s));
      const renameRec = (r: ContractRecord): ContractRecord => {
        const svcs = parseRecordServices(r);
        if (!svcs.includes(oldVal)) return r;
        const updated = svcs.map((s) => (s === oldVal ? newVal : s));
        return { ...r, services: updated, service: updated.join(', '), updatedAt: nowIso };
      };
      const nextRecords = currentRecords.map(renameRec);
      const nextTrash = currentTrash.map((t) => ({ ...t, record: renameRec(t.record) }));
      const changedFields: Partial<UserAccountData> = {
        services: nextServices,
        records: nextRecords,
        trashedRecords: nextTrash,
      };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'deleteService': {
      if (currentServices.length <= 1) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextServices = currentServices.filter((s) => s !== mutation.value);
      const changedFields: Partial<UserAccountData> = { services: nextServices };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: nextServices.length !== currentServices.length,
      };
    }

    case 'addDocStatus': {
      const val = mutation.value.trim();
      if (!val || currentDocStatuses.some((st) => st.toLowerCase() === val.toLowerCase())) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextDocs = [...currentDocStatuses, val];
      const changedFields: Partial<UserAccountData> = { docStatuses: nextDocs };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'renameDocStatus': {
      const oldVal = mutation.oldValue;
      const newVal = mutation.newValue.trim();
      if (!oldVal || !newVal) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextDocs = currentDocStatuses.map((s) => (s === oldVal ? newVal : s));
      const renameRec = (r: ContractRecord): ContractRecord =>
        r.docStatus === oldVal ? { ...r, docStatus: newVal, updatedAt: nowIso } : r;
      const nextRecords = currentRecords.map(renameRec);
      const nextTrash = currentTrash.map((t) => ({ ...t, record: renameRec(t.record) }));
      const changedFields: Partial<UserAccountData> = {
        docStatuses: nextDocs,
        records: nextRecords,
        trashedRecords: nextTrash,
      };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'deleteDocStatus': {
      if (currentDocStatuses.length <= 1) {
        return { next: base, changedFields: {}, hasChanges: false };
      }
      const nextDocs = currentDocStatuses.filter((s) => s !== mutation.value);
      const changedFields: Partial<UserAccountData> = { docStatuses: nextDocs };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: nextDocs.length !== currentDocStatuses.length,
      };
    }

    case 'toggleLockPeriod': {
      const nextLocked = { ...currentLocked, [mutation.period]: mutation.locked };
      const changedFields: Partial<UserAccountData> = { lockedPeriods: nextLocked };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'upsertSavedCustomer': {
      const incoming = {
        ...mutation.customer,
        updatedAt: mutation.customer.updatedAt || nowIso,
      };
      const cleanTax = incoming.taxId.trim().toLowerCase();
      const cleanName = incoming.customerName.trim().toLowerCase();
      const existingIdx = currentSavedCustomers.findIndex(
        (c) =>
          c.id === incoming.id ||
          (cleanTax && c.taxId.trim().toLowerCase() === cleanTax) ||
          (!cleanTax && cleanName && c.customerName.trim().toLowerCase() === cleanName)
      );

      let nextSaved: SavedCustomerEntry[];
      if (existingIdx >= 0) {
        const prev = currentSavedCustomers[existingIdx];
        const prevAtts = Array.isArray(prev.attachments) ? prev.attachments : [];
        const newAtts = Array.isArray(incoming.attachments) ? incoming.attachments : [];
        const mergedAtts = [...prevAtts];
        newAtts.forEach((a) => {
          if (!mergedAtts.some((m) => m.id === a.id)) mergedAtts.push(a);
        });
        const nextAddr = incoming.customerAddress?.trim() || prev.customerAddress;
        const nextRep = incoming.representativeName?.trim() || prev.representativeName;
        const nextRepTitle = incoming.representativeTitle?.trim() || prev.representativeTitle;
        const nextRepIdCard = incoming.representativeIdCard?.trim() || prev.representativeIdCard;
        const nextRepIdDate = incoming.representativeIdDate?.trim() || prev.representativeIdDate;
        const nextRepIdPlace = incoming.representativeIdPlace?.trim() || prev.representativeIdPlace;
        const nextPhone = incoming.customerPhone?.trim() || prev.customerPhone;
        const nextEmail = incoming.customerEmail?.trim() || prev.customerEmail;
        const nextWebsite = incoming.customerWebsite?.trim() || prev.customerWebsite;
        const nextBankAcc = incoming.customerBankAccount?.trim() || prev.customerBankAccount;
        const nextBankName = incoming.customerBankName?.trim() || prev.customerBankName;
        const nextBizLic = incoming.businessLicenseNo?.trim() || prev.businessLicenseNo;
        const nextAuthDoc = incoming.authorizationDoc?.trim() || prev.authorizationDoc;
        const nextCategory = incoming.customerCategory || prev.customerCategory;

        const merged: SavedCustomerEntry = {
          ...prev,
          customerName: incoming.customerName.trim() || prev.customerName,
          taxId: incoming.taxId.trim() || prev.taxId,
          ...(nextAddr ? { customerAddress: nextAddr } : {}),
          ...(nextRep ? { representativeName: nextRep } : {}),
          ...(nextRepTitle ? { representativeTitle: nextRepTitle } : {}),
          ...(nextRepIdCard ? { representativeIdCard: nextRepIdCard } : {}),
          ...(nextRepIdDate ? { representativeIdDate: nextRepIdDate } : {}),
          ...(nextRepIdPlace ? { representativeIdPlace: nextRepIdPlace } : {}),
          ...(nextPhone ? { customerPhone: nextPhone } : {}),
          ...(nextEmail ? { customerEmail: nextEmail } : {}),
          ...(nextWebsite ? { customerWebsite: nextWebsite } : {}),
          ...(nextBankAcc ? { customerBankAccount: nextBankAcc } : {}),
          ...(nextBankName ? { customerBankName: nextBankName } : {}),
          ...(nextBizLic ? { businessLicenseNo: nextBizLic } : {}),
          ...(nextAuthDoc ? { authorizationDoc: nextAuthDoc } : {}),
          ...(nextCategory ? { customerCategory: nextCategory } : {}),
          note: incoming.note !== undefined ? incoming.note : prev.note,
          attachments: mergedAtts.slice(0, 6),
          updatedAt: nowIso,
        };
        nextSaved = currentSavedCustomers.map((c, idx) => (idx === existingIdx ? merged : c));
      } else {
        nextSaved = [incoming, ...currentSavedCustomers];
      }

      const changedFields: Partial<UserAccountData> = { savedCustomers: nextSaved };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }

    case 'deleteSavedCustomer': {
      const nextSaved = currentSavedCustomers.filter((c) => c.id !== mutation.customerId);
      const changedFields: Partial<UserAccountData> = { savedCustomers: nextSaved };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: nextSaved.length !== currentSavedCustomers.length,
      };
    }

    case 'updateFields': {
      const changedFields: Partial<UserAccountData> = { ...mutation.fields };
      return {
        next: { ...base, ...changedFields, updatedAt: nowIso },
        changedFields,
        hasChanges: true,
      };
    }
  }
}

function applyMutationBatch(
  base: UserAccountData,
  mutations: WorkspaceMutation[],
  nowIso: string
): { next: UserAccountData; changedFields: Partial<UserAccountData>; hasChanges: boolean } {
  let acc = base;
  let mergedFields: Partial<UserAccountData> = {};
  let anyChanged = false;

  for (const m of mutations) {
    const res = applySingleMutation(acc, m, nowIso);
    if (res.hasChanges) {
      const auditEntry = buildMutationAuditEntry(acc, m, res, nowIso);
      const nextLogs = appendAuditEntryToList(res.next.auditLogs, auditEntry);
      acc = {
        ...res.next,
        ...(auditEntry ? { auditLogs: nextLogs } : {}),
      };
      anyChanged = true;
      mergedFields = {
        ...mergedFields,
        ...res.changedFields,
        ...(auditEntry ? { auditLogs: nextLogs } : {}),
      };
    } else {
      acc = res.next;
    }
  }

  return { next: acc, changedFields: mergedFields, hasChanges: anyChanged };
}

export interface MutateWorkspaceResult {
  localSaved: boolean;
  cloudSynced: boolean;
  data?: UserAccountData;
  error?: string;
}

export async function mutateUserWorkspace(
  username: string,
  mutation: WorkspaceMutation,
  fallbackDisplayName?: string
): Promise<MutateWorkspaceResult> {
  const uname = username.trim().toLowerCase();
  if (!uname) return { localSaved: false, cloudSynced: false };

  const nowIso = new Date().toISOString();
  const store = getLocalUsersStore();
  const localBase = normalizeUserAccount(uname, {
    ...(store[uname] || {}),
    displayName: store[uname]?.displayName || fallbackDisplayName || uname,
  });

  const localApplied = applyMutationBatch(localBase, [mutation], nowIso);
  store[uname] = localApplied.next;
  setLocalUsersStore(store);

  const queueStore = getPendingQueueStore();
  const existingQueue = Array.isArray(queueStore[uname]) ? queueStore[uname] : [];
  const batchToSync = [...existingQueue, mutation];

  if (!db) {
    queueStore[uname] = batchToSync;
    setPendingQueueStore(queueStore);
    return {
      localSaved: true,
      cloudSynced: false,
      data: localApplied.next,
      error: 'Firestore chưa được khởi tạo.',
    };
  }

  try {
    await ensureAuthSignedIn();
    const docRef = getUserDocRef(uname);

    const txResult = await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const serverBase = snap.exists()
        ? normalizeUserAccount(uname, snap.data() as Partial<UserAccountData>)
        : localBase;

      const applied = applyMutationBatch(serverBase, batchToSync, nowIso);
      if (applied.hasChanges) {
        tx.set(
          docRef,
          {
            ...applied.changedFields,
            username: uname,
            ...(snap.exists() ? {} : { displayName: serverBase.displayName }),
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
      return applied.next;
    });

    // Clear pending queue & update local cache with merged server state
    const latestQueue = getPendingQueueStore();
    if (latestQueue[uname]) {
      delete latestQueue[uname];
      setPendingQueueStore(latestQueue);
    }

    const freshLocalStore = getLocalUsersStore();
    freshLocalStore[uname] = txResult;
    setLocalUsersStore(freshLocalStore);

    return { localSaved: true, cloudSynced: true, data: txResult };
  } catch (err) {
    console.warn('Firestore atomic sync queued offline:', err);
    const latestQueue = getPendingQueueStore();
    latestQueue[uname] = [...(Array.isArray(latestQueue[uname]) ? latestQueue[uname] : []), mutation];
    setPendingQueueStore(latestQueue);

    return {
      localSaved: true,
      cloudSynced: false,
      data: localApplied.next,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function flushPendingWorkspaceMutations(
  username: string
): Promise<{ flushed: boolean; cloudSynced: boolean; data?: UserAccountData }> {
  const uname = username.trim().toLowerCase();
  if (!uname || !db) return { flushed: false, cloudSynced: Boolean(db) };

  const queueStore = getPendingQueueStore();
  const pending = Array.isArray(queueStore[uname]) ? queueStore[uname] : [];
  if (pending.length === 0) return { flushed: false, cloudSynced: true };

  const nowIso = new Date().toISOString();
  try {
    await ensureAuthSignedIn();
    const docRef = getUserDocRef(uname);
    const localStore = getLocalUsersStore();
    const localFallback = normalizeUserAccount(uname, localStore[uname]);

    const txResult = await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const serverBase = snap.exists()
        ? normalizeUserAccount(uname, snap.data() as Partial<UserAccountData>)
        : localFallback;

      const applied = applyMutationBatch(serverBase, pending, nowIso);
      if (applied.hasChanges) {
        tx.set(
          docRef,
          {
            ...applied.changedFields,
            username: uname,
            updatedAt: nowIso,
          },
          { merge: true }
        );
      }
      return applied.next;
    });

    const latestQueue = getPendingQueueStore();
    delete latestQueue[uname];
    setPendingQueueStore(latestQueue);

    const updatedLocalStore = getLocalUsersStore();
    updatedLocalStore[uname] = txResult;
    setLocalUsersStore(updatedLocalStore);

    return { flushed: true, cloudSynced: true, data: txResult };
  } catch (err) {
    console.warn('Pending queue flush retry failed:', err);
    return { flushed: false, cloudSynced: false };
  }
}

export async function fetchLatestUserFromServer(
  username: string
): Promise<UserAccountData | null> {
  const uname = username.trim().toLowerCase();
  if (!uname || !db) return null;

  try {
    await ensureAuthSignedIn();
    if (hasPendingWorkspaceMutations(uname)) {
      const flushed = await flushPendingWorkspaceMutations(uname);
      if (flushed.cloudSynced && flushed.data) {
        return flushed.data;
      }
    }

    const snap = await getDocFresh(getUserDocRef(uname));
    if (!snap.exists()) return null;

    const remoteData = normalizeUserAccount(uname, snap.data() as Partial<UserAccountData>);
    const store = getLocalUsersStore();
    store[uname] = {
      ...(store[uname] || {}),
      ...remoteData,
      username: uname,
    };
    setLocalUsersStore(store);
    return remoteData;
  } catch (err) {
    console.warn('Fetch latest user from server warning:', err);
    return null;
  }
}

export async function ensureDefaultAdminAccount(): Promise<void> {
  const defaultAdminProfile = createDefaultProfile({
    employeeCode: 'ADMIN-VNPT',
    phoneNumber: ADMIN_SUPPORT_PHONE,
    jobTitle: 'Quản trị hệ thống',
    workplace: 'Trung tâm Kinh doanh VNPT',
  });

  if (db) {
    try {
      await ensureAuthSignedIn();
      const adminRef = getUserDocRef('admin');
      const snap = await getDocFresh(adminRef);
      if (!snap.exists()) {
        await setDoc(adminRef, {
          username: 'admin',
          displayName: 'Quản Trị Viên Hệ Thống',
          password: 'admin',
          role: 'admin',
          mustChangePassword: false,
          failedLoginAttempts: 0,
          isLocked: false,
          ...defaultAdminProfile,
          records: [],
          services: [...DEFAULT_SERVICES],
          docStatuses: [...DEFAULT_DOC_STATUSES],
          lockedPeriods: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (e) {
      console.warn('Ensure admin account firestore skipped:', e);
    }
  }

  const store = getLocalUsersStore();
  if (!store['admin']) {
    store['admin'] = {
      username: 'admin',
      displayName: 'Quản Trị Viên Hệ Thống',
      password: 'admin',
      role: 'admin',
      mustChangePassword: false,
      failedLoginAttempts: 0,
      isLocked: false,
      ...defaultAdminProfile,
      records: [],
      services: [...DEFAULT_SERVICES],
      docStatuses: [...DEFAULT_DOC_STATUSES],
      lockedPeriods: {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setLocalUsersStore(store);
  }
}

export async function fetchUserByUsername(username: string): Promise<UserAccountData | null> {
  const uname = username.trim().toLowerCase();
  if (!uname) return null;
  let userData: UserAccountData | null = null;

  if (db) {
    for (let attempt = 0; attempt < 2 && !userData; attempt += 1) {
      try {
        await ensureAuthSignedIn();
        if (hasPendingWorkspaceMutations(uname)) {
          const flushed = await flushPendingWorkspaceMutations(uname);
          if (flushed.cloudSynced && flushed.data) {
            return flushed.data;
          }
        }
        const snap = await getDocFresh(getUserDocRef(uname));
        if (snap.exists()) {
          userData = snap.data() as UserAccountData;
          const store = getLocalUsersStore();
          store[uname] = {
            ...(store[uname] || {}),
            ...userData,
            username: uname,
          };
          setLocalUsersStore(store);
          break;
        }
        // Document genuinely does not exist in Firestore; no need to retry
        break;
      } catch (err) {
        if (attempt === 0) {
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }
        console.warn('Firestore login lookup fallback:', err);
      }
    }
  }

  if (!userData) {
    const store = getLocalUsersStore();
    userData = store[uname] || null;
  }

  return userData;
}

export interface SaveUserDataResult {
  localSaved: boolean;
  cloudSynced: boolean;
  error?: string;
}

export async function saveFullUserData(
  username: string,
  data: Partial<UserAccountData>
): Promise<SaveUserDataResult> {
  const uname = username.trim().toLowerCase();
  if (!uname) return { localSaved: false, cloudSynced: false };

  const store = getLocalUsersStore();
  const existing = store[uname] || ({ username: uname } as UserAccountData);
  const merged = {
    ...existing,
    ...data,
    username: uname,
    updatedAt: new Date().toISOString(),
  } as UserAccountData;

  store[uname] = merged;
  setLocalUsersStore(store);

  if (!db) {
    return { localSaved: true, cloudSynced: false, error: 'Firestore chưa được khởi tạo.' };
  }

  try {
    await ensureAuthSignedIn();
    await setDoc(
      getUserDocRef(uname),
      {
        ...data,
        username: uname,
        updatedAt: new Date().toISOString(),
      },
      { merge: true }
    );
    return { localSaved: true, cloudSynced: true };
  } catch (err) {
    console.warn('Firestore save warning:', err);
    return {
      localSaved: true,
      cloudSynced: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function appendAuditLog(
  targetUsername: string,
  entryInput: Omit<AuditLogEntry, 'id' | 'timestamp'> & { id?: string; timestamp?: string }
): Promise<void> {
  const uname = targetUsername.trim().toLowerCase();
  if (!uname) return;

  const entry: AuditLogEntry = {
    id: entryInput.id || makeAuditId(),
    timestamp: entryInput.timestamp || new Date().toISOString(),
    actorUsername: entryInput.actorUsername.trim().toLowerCase(),
    actorDisplayName: entryInput.actorDisplayName,
    targetUsername: entryInput.targetUsername.trim().toLowerCase(),
    ...(entryInput.targetDisplayName ? { targetDisplayName: entryInput.targetDisplayName } : {}),
    category: entryInput.category,
    action: entryInput.action,
    summary: entryInput.summary,
    ...(entryInput.details ? { details: entryInput.details } : {}),
  };

  const store = getLocalUsersStore();
  const localUser = store[uname];
  if (localUser) {
    store[uname] = {
      ...localUser,
      auditLogs: appendAuditEntryToList(localUser.auditLogs, entry),
    };
    setLocalUsersStore(store);
  }

  if (!db) return;
  try {
    await ensureAuthSignedIn();
    const docRef = getUserDocRef(uname);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists()) return;
      const serverData = snap.data() as Partial<UserAccountData>;
      const nextLogs = appendAuditEntryToList(serverData.auditLogs, entry);
      tx.set(docRef, { auditLogs: nextLogs }, { merge: true });
      const freshStore = getLocalUsersStore();
      if (freshStore[uname]) {
        freshStore[uname] = { ...freshStore[uname], auditLogs: nextLogs };
        setLocalUsersStore(freshStore);
      }
    });
  } catch (err) {
    console.warn('Append audit log fallback:', err);
  }
}

export async function clearAuditLogsForAccounts(
  usernames: string[],
  olderThanDays?: number
): Promise<void> {
  const cutoffMs =
    typeof olderThanDays === 'number' && olderThanDays > 0
      ? Date.now() - olderThanDays * 24 * 60 * 60 * 1000
      : null;

  const filterLogs = (logs?: AuditLogEntry[]): AuditLogEntry[] => {
    const arr = Array.isArray(logs) ? logs : [];
    if (cutoffMs === null) return [];
    return arr.filter((item) => {
      const ms = new Date(item.timestamp).getTime();
      return Number.isFinite(ms) && ms >= cutoffMs;
    });
  };

  const cleanUsernames = Array.from(
    new Set(usernames.map((u) => u.trim().toLowerCase()).filter(Boolean))
  );

  const store = getLocalUsersStore();
  let localChanged = false;
  cleanUsernames.forEach((uname) => {
    if (store[uname]) {
      store[uname] = {
        ...store[uname],
        auditLogs: filterLogs(store[uname].auditLogs),
      };
      localChanged = true;
    }
  });
  if (localChanged) setLocalUsersStore(store);

  if (!db) return;
  await ensureAuthSignedIn();
  for (const uname of cleanUsernames) {
    try {
      const docRef = getUserDocRef(uname);
      await runTransaction(db, async (tx) => {
        const snap = await tx.get(docRef);
        if (!snap.exists()) return;
        const serverData = snap.data() as Partial<UserAccountData>;
        tx.set(docRef, { auditLogs: filterLogs(serverData.auditLogs) }, { merge: true });
      });
    } catch (err) {
      console.warn(`Clear audit logs failed for ${uname}:`, err);
    }
  }
}

export function subscribeUserAccount(
  username: string,
  onData: (data: UserAccountData, meta: { fromCache: boolean; hasPendingWrites: boolean }) => void,
  onError?: (err: unknown) => void
): () => void {
  const uname = username.trim().toLowerCase();
  if (!db || !uname) return () => {};

  let unsubFirestore: (() => void) | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let retryAttempt = 0;
  let cancelled = false;

  const cleanupSnapshot = () => {
    if (unsubFirestore) {
      unsubFirestore();
      unsubFirestore = null;
    }
  };

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (cancelled) return;
    clearRetryTimer();
    const delay = Math.min(20000, 2000 * Math.pow(2, retryAttempt));
    retryAttempt = Math.min(retryAttempt + 1, 4);
    retryTimer = setTimeout(() => {
      if (!cancelled) {
        void attachListener();
      }
    }, delay);
  };

  const attachListener = async () => {
    if (cancelled || !db) return;
    cleanupSnapshot();
    clearRetryTimer();

    await ensureAuthSignedIn();
    if (cancelled || !db) return;

    try {
      unsubFirestore = onSnapshot(
        getUserDocRef(uname),
        (snap) => {
          if (cancelled || !snap.exists()) return;
          retryAttempt = 0;

          const remoteData = {
            ...(snap.data() as UserAccountData),
            username: uname,
          };

          if (!snap.metadata.hasPendingWrites && !hasPendingWorkspaceMutations(uname)) {
            const store = getLocalUsersStore();
            store[uname] = {
              ...(store[uname] || {}),
              ...remoteData,
              username: uname,
            };
            setLocalUsersStore(store);
          }

          onData(remoteData, {
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
          });
        },
        (err) => {
          console.warn('Firestore realtime subscription warning, reconnecting:', err);
          cleanupSnapshot();
          if (onError) onError(err);
          scheduleReconnect();
        }
      );
    } catch (err) {
      console.warn('Firestore realtime setup warning, reconnecting:', err);
      if (onError) onError(err);
      scheduleReconnect();
    }
  };

  const handleOnline = () => {
    if (cancelled) return;
    retryAttempt = 0;
    if (!unsubFirestore) {
      void attachListener();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('online', handleOnline);
  }

  void attachListener();

  return () => {
    cancelled = true;
    clearRetryTimer();
    cleanupSnapshot();
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', handleOnline);
    }
  };
}

export async function countActiveRegularUsers(): Promise<number> {
  const usernames = new Set<string>();
  const now = Date.now();

  if (db) {
    try {
      await ensureAuthSignedIn();
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'users');
      const snap = await getDocsFresh(colRef);
      snap.forEach((d) => {
        const data = (d.data() || {}) as Partial<UserAccountData>;
        const uname = (data.username || d.id || '').toLowerCase();
        if (!uname || uname === 'admin' || data.role === 'admin') return;
        if (data.deletedAt && now - new Date(data.deletedAt).getTime() < DELETED_USER_TTL_MS) return;
        if (!data.deletedAt) usernames.add(uname);
      });
    } catch (e) {
      console.warn('Quota firestore check fallback:', e);
    }
  }

  const store = getLocalUsersStore();
  Object.keys(store).forEach((k) => {
    const data = store[k] || ({} as Partial<UserAccountData>);
    const uname = k.toLowerCase();
    if (!uname || uname === 'admin' || data.role === 'admin') return;
    if (!data.deletedAt) usernames.add(uname);
  });

  return usernames.size;
}

export async function listAllAdminMembers(): Promise<UserAccountData[]> {
  const membersMap = new Map<string, UserAccountData>();
  const now = Date.now();

  if (db) {
    try {
      await ensureAuthSignedIn();
      const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'users');
      const snap = await getDocsFresh(colRef);
      for (const d of snap.docs) {
        const data = (d.data() || {}) as Partial<UserAccountData>;
        const uname = (data.username || d.id || '').toLowerCase();
        if (!uname) continue;
        if (data.deletedAt && now - new Date(data.deletedAt).getTime() >= DELETED_USER_TTL_MS) {
          try {
            await deleteDoc(getUserDocRef(uname));
          } catch {
            // ignore
          }
          continue;
        }
        membersMap.set(uname, {
          username: uname,
          displayName: data.displayName || uname,
          role: uname === 'admin' ? 'admin' : data.role || 'member',
          records: Array.isArray(data.records) ? data.records : [],
          trashedRecords: Array.isArray(data.trashedRecords) ? data.trashedRecords : [],
          services: Array.isArray(data.services) ? data.services : [...DEFAULT_SERVICES],
          docStatuses: Array.isArray(data.docStatuses) ? data.docStatuses : [...DEFAULT_DOC_STATUSES],
          lockedPeriods: data.lockedPeriods || {},
          ...(typeof data.monthlyTarget === 'number' && data.monthlyTarget > 0
            ? { monthlyTarget: Math.round(data.monthlyTarget) }
            : {}),
          employeeCode: data.employeeCode || '',
          phoneNumber: normalizePhoneVN(data.phoneNumber || ''),
          jobTitle: data.jobTitle || '',
          workplace: data.workplace || '',
          unitHeader: data.unitHeader || DEFAULT_UNIT_HEADER,
          approverTitle: data.approverTitle || 'Xác nhận của Quản lý / Kế toán',
          approverJobTitle: data.approverJobTitle || '',
          approverName: data.approverName || '',
          preparerSignatureDataUrl: data.preparerSignatureDataUrl || '',
          preparerSignatureSigned: Boolean(data.preparerSignatureSigned),
          lastActiveAt: data.lastActiveAt || '',
          sessionStartedAt: data.sessionStartedAt || '',
          failedLoginAttempts: Number(data.failedLoginAttempts) || 0,
          isLocked: Boolean(data.isLocked),
          lockedAt: data.lockedAt || '',
          lockedUntil: data.lockedUntil || '',
          deletedAt: data.deletedAt || null,
          auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
        });
      }
    } catch (err) {
      console.warn('Firestore list members fallback:', err);
    }
  }

  const store = getLocalUsersStore();
  let localDirty = false;
  Object.keys(store).forEach((k) => {
    const data = store[k] || ({} as Partial<UserAccountData>);
    const uname = k.toLowerCase();
    if (!uname) return;
    if (data.deletedAt && now - new Date(data.deletedAt).getTime() >= DELETED_USER_TTL_MS) {
      delete store[k];
      localDirty = true;
      return;
    }
    if (!membersMap.has(uname)) {
      membersMap.set(uname, {
        username: uname,
        displayName: data.displayName || uname,
        role: uname === 'admin' ? 'admin' : data.role || 'member',
        records: Array.isArray(data.records) ? data.records : [],
        trashedRecords: Array.isArray(data.trashedRecords) ? data.trashedRecords : [],
        services: Array.isArray(data.services) ? data.services : [...DEFAULT_SERVICES],
        docStatuses: Array.isArray(data.docStatuses) ? data.docStatuses : [...DEFAULT_DOC_STATUSES],
        lockedPeriods: data.lockedPeriods || {},
        ...(typeof data.monthlyTarget === 'number' && data.monthlyTarget > 0
          ? { monthlyTarget: Math.round(data.monthlyTarget) }
          : {}),
        employeeCode: data.employeeCode || '',
        phoneNumber: normalizePhoneVN(data.phoneNumber || ''),
        jobTitle: data.jobTitle || '',
        workplace: data.workplace || '',
        unitHeader: data.unitHeader || DEFAULT_UNIT_HEADER,
        approverTitle: data.approverTitle || 'Xác nhận của Quản lý / Kế toán',
        approverJobTitle: data.approverJobTitle || '',
        approverName: data.approverName || '',
        preparerSignatureDataUrl: data.preparerSignatureDataUrl || '',
        preparerSignatureSigned: Boolean(data.preparerSignatureSigned),
        lastActiveAt: data.lastActiveAt || '',
        sessionStartedAt: data.sessionStartedAt || '',
        failedLoginAttempts: Number(data.failedLoginAttempts) || 0,
        isLocked: Boolean(data.isLocked),
        lockedAt: data.lockedAt || '',
        lockedUntil: data.lockedUntil || '',
        deletedAt: data.deletedAt || null,
        auditLogs: Array.isArray(data.auditLogs) ? data.auditLogs : [],
      });
    }
  });
  if (localDirty) setLocalUsersStore(store);

  return Array.from(membersMap.values()).sort((a, b) => {
    if (a.username === 'admin') return -1;
    if (b.username === 'admin') return 1;
    return a.username.localeCompare(b.username);
  });
}

export async function findActiveUsersByPhone(rawPhone: string): Promise<UserAccountData[]> {
  const targetPhone = normalizePhoneVN(rawPhone);
  if (!targetPhone) return [];
  await ensureDefaultAdminAccount();
  await ensureAuthSignedIn();
  const allUsers = await listAllAdminMembers();
  return allUsers.filter(
    (u) => !u.deletedAt && normalizePhoneVN(u.phoneNumber || '') === targetPhone
  );
}

export async function getOrCreateDemoAccount(): Promise<UserAccountData> {
  const demoUser = 'kinhdoanh_vnpt';
  const demoDisplay = 'Nhân Viên Kinh Doanh Mẫu';
  const demoProfile = createDefaultProfile({
    employeeCode: 'VNP00168',
    phoneNumber: '0918000168',
    jobTitle: 'Chuyên viên Kinh doanh Giải pháp CNTT',
    workplace: 'VNPT Ngã Năm - Viễn Thông Cần Thơ',
    unitHeader: DEFAULT_UNIT_HEADER,
  });

  await ensureAuthSignedIn();
  if (db) {
    try {
      const userDocRef = getUserDocRef(demoUser);
      const snap = await getDocFresh(userDocRef);
      if (snap.exists()) {
        return snap.data() as UserAccountData;
      }
      const initRecs = createSampleRecords().sort(compareRecordsByContractDateAsc);
      const newDemo: UserAccountData = {
        username: demoUser,
        displayName: demoDisplay,
        password: '1234',
        ...demoProfile,
        records: initRecs,
        services: [...DEFAULT_SERVICES],
        docStatuses: [...DEFAULT_DOC_STATUSES],
        lockedPeriods: {},
        googleClientId: '',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await setDoc(userDocRef, newDemo);
      return newDemo;
    } catch (err) {
      console.warn('Demo login firestore fallback:', err);
    }
  }

  const store = getLocalUsersStore();
  const d: UserAccountData = store[demoUser] || {
    username: demoUser,
    displayName: demoDisplay,
    password: '1234',
    ...demoProfile,
    records: createSampleRecords().sort(compareRecordsByContractDateAsc),
    services: [...DEFAULT_SERVICES],
    docStatuses: [...DEFAULT_DOC_STATUSES],
    lockedPeriods: {},
    googleClientId: '',
  };
  store[demoUser] = d;
  setLocalUsersStore(store);
  return d;
}

export type UserCloudSubcollection = 'generatedContracts' | 'wordTemplates' | 'quotes';

export async function saveUserSubDoc(
  username: string,
  subcollection: UserCloudSubcollection,
  docId: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const uname = username.trim().toLowerCase();
  if (!db || !uname || !docId) return false;
  try {
    await ensureAuthSignedIn();
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'users', uname, subcollection, docId);
    await setDoc(ref, payload, { merge: true });
    return true;
  } catch (err) {
    console.warn(`Firestore saveUserSubDoc (${subcollection}/${docId}) fallback:`, err);
    return false;
  }
}

export async function listUserSubDocs<T>(
  username: string,
  subcollection: UserCloudSubcollection
): Promise<T[] | null> {
  const uname = username.trim().toLowerCase();
  if (!db || !uname) return null;
  try {
    await ensureAuthSignedIn();
    const colRef = collection(db, 'artifacts', appId, 'public', 'data', 'users', uname, subcollection);
    const snap = await getDocsFresh(colRef);
    return snap.docs.map((d) => ({ ...(d.data() as Record<string, unknown>), id: d.id } as T));
  } catch (err) {
    console.warn(`Firestore listUserSubDocs (${subcollection}) fallback:`, err);
    return null;
  }
}

export async function getUserSubDoc<T>(
  username: string,
  subcollection: UserCloudSubcollection,
  docId: string
): Promise<T | null> {
  const uname = username.trim().toLowerCase();
  if (!db || !uname || !docId) return null;
  try {
    await ensureAuthSignedIn();
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'users', uname, subcollection, docId);
    const snap = await getDocFresh(ref);
    if (!snap.exists()) return null;
    return { ...(snap.data() as Record<string, unknown>), id: snap.id } as T;
  } catch (err) {
    console.warn(`Firestore getUserSubDoc (${subcollection}/${docId}) fallback:`, err);
    return null;
  }
}

export async function deleteUserSubDoc(
  username: string,
  subcollection: UserCloudSubcollection,
  docId: string
): Promise<boolean> {
  const uname = username.trim().toLowerCase();
  if (!db || !uname || !docId) return false;
  try {
    await ensureAuthSignedIn();
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'users', uname, subcollection, docId);
    await deleteDoc(ref);
    return true;
  } catch (err) {
    console.warn(`Firestore deleteUserSubDoc (${subcollection}/${docId}) fallback:`, err);
    return false;
  }
}

export async function syncUserCloudMetaArray<T>(
  username: string,
  fieldName: 'generatedContractsMeta' | 'wordTemplatesMeta' | 'quotesMeta',
  items: T[]
): Promise<boolean> {
  const uname = username.trim().toLowerCase();
  if (!db || !uname) return false;
  try {
    await ensureAuthSignedIn();
    await setDoc(getUserDocRef(uname), { [fieldName]: items }, { merge: true });
    return true;
  } catch (err) {
    console.warn(`Firestore syncUserCloudMetaArray (${fieldName}) fallback:`, err);
    return false;
  }
}

export async function getUserCloudMetaArray<T>(
  username: string,
  fieldName: 'generatedContractsMeta' | 'wordTemplatesMeta' | 'quotesMeta'
): Promise<T[] | null> {
  const uname = username.trim().toLowerCase();
  if (!db || !uname) return null;
  try {
    await ensureAuthSignedIn();
    const snap = await getDocFresh(getUserDocRef(uname));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    return Array.isArray(data?.[fieldName]) ? (data[fieldName] as T[]) : [];
  } catch (err) {
    console.warn(`Firestore getUserCloudMetaArray (${fieldName}) fallback:`, err);
    return null;
  }
}

export interface CloudDriveSettings {
  linkedEmail: string;
  autoSaveEnabled: boolean;
  autoBackupOnLogin: boolean;
  organizeByMonthAndService?: boolean;
  folderId?: string;
  folderName?: string;
  folderWebViewLink?: string;
  updatedAt: string;
}

export async function getCloudDriveSettings(): Promise<CloudDriveSettings | null> {
  if (!db) return null;
  try {
    await ensureAuthSignedIn();
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'appConfig', 'googleDrive');
    const snap = await getDocFresh(ref);
    if (!snap.exists()) return null;
    const data = snap.data() as Partial<CloudDriveSettings>;
    return {
      linkedEmail: String(data.linkedEmail || '').trim(),
      autoSaveEnabled: data.autoSaveEnabled !== false,
      autoBackupOnLogin: data.autoBackupOnLogin !== false,
      organizeByMonthAndService: data.organizeByMonthAndService !== false,
      ...(data.folderId ? { folderId: String(data.folderId) } : {}),
      ...(data.folderName ? { folderName: String(data.folderName) } : {}),
      ...(data.folderWebViewLink ? { folderWebViewLink: String(data.folderWebViewLink) } : {}),
      updatedAt: String(data.updatedAt || new Date().toISOString()),
    };
  } catch (err) {
    console.warn('Firestore getCloudDriveSettings fallback:', err);
    return null;
  }
}

export async function saveCloudDriveSettings(
  settings: CloudDriveSettings
): Promise<boolean> {
  if (!db) return false;
  try {
    await ensureAuthSignedIn();
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'appConfig', 'googleDrive');
    await setDoc(ref, settings, { merge: false });
    return true;
  } catch (err) {
    console.warn('Firestore saveCloudDriveSettings fallback:', err);
    return false;
  }
}
