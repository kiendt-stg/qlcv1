import {
  deleteUserSubDoc,
  getUserCloudMetaArray,
  getUserSubDoc,
  listUserSubDocs,
  safeStorage,
  saveUserSubDoc,
  syncUserCloudMetaArray,
} from '../services/storage';
import { CustomWordDocKind } from './wordTemplateStore';

export interface DraftContractSnapshot {
  customerAddress?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  customerPhone?: string;
  customerEmail?: string;
  customerWebsite?: string;
  customerBankAccount?: string;
  customerBankName?: string;
  businessLicenseNo?: string;
  authorizationDoc?: string;
  customerCategory?: 'ORG' | 'INDIVIDUAL_IN_ORG' | 'INDIVIDUAL';
  registrationType?: 'NEW' | 'RENEW';
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  services?: string[];
  serviceQty?: number;
  packageName?: string;
  cycleMonths?: number;
  feePreTax?: number;
  taxRatePct?: number;
  serviceTaxOverride?: number;
  equipmentFee?: number;
  equipmentQty?: number;
  preferredTemplateId?: string;
}

export interface GeneratedContractMeta {
  id: string;
  ownerUsername: string;
  recordId: string;
  displayName: string; // Định dạng chuẩn: yyddmm- tên khách hàng
  fileName: string;
  docKind: CustomWordDocKind;
  contractDateISO: string;
  contractNumber: string;
  customerName: string;
  taxId: string;
  serviceName: string;
  packageName: string;
  feeAfterTax: number;
  templateName: string;
  sizeBytes: number;
  isPreSignDraft?: boolean;
  convertedRecordId?: string;
  draftSnapshot?: DraftContractSnapshot;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveFolderPath?: string;
  createdAt: string;
  updatedAt: string;
}

interface StoredGeneratedContractRecord extends GeneratedContractMeta {
  binary: ArrayBuffer;
}

interface CloudGeneratedContractDoc extends GeneratedContractMeta {
  binaryBase64?: string;
}

const IDB_NAME = 'vnpt_generated_contracts_idb';
const IDB_VERSION = 1;
const STORE_NAME = 'contracts';
const META_STORAGE_PREFIX = 'vnpt_gdoc_meta_v1_';
const BIN_STORAGE_PREFIX = 'vnpt_gdoc_bin_v1_';
export const MAX_GENERATED_CONTRACT_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_INLINE_CLOUD_BIN_BYTES = 650 * 1024; // ~888 KB base64, an toàn dưới giới hạn 1MB Firestore/localStorage

function normalizeOwner(username?: string): string {
  return String(username || 'default').trim().toLowerCase() || 'default';
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToArrayBuffer(b64: string): ArrayBuffer {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Tạo tên chuẩn theo định dạng: yyddmm- tên khách hàng
 * Ví dụ: ngày 2026-12-09 + "CÔNG TY TNHH ABC" -> "260912- CÔNG TY TNHH ABC"
 */
export function formatGeneratedContractName(
  dateISO: string,
  customerName: string
): string {
  const match = String(dateISO || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  const now = new Date();
  const yy = match ? match[1].slice(-2) : String(now.getFullYear()).slice(-2);
  const mm = match ? match[2] : String(now.getMonth() + 1).padStart(2, '0');
  const dd = match ? match[3] : String(now.getDate()).padStart(2, '0');

  const cleanCustomer = String(customerName || '')
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return `${yy}${dd}${mm}- ${cleanCustomer || 'Khách hàng'}`;
}

export function buildGeneratedDocxFileName(
  dateISO: string,
  customerName: string,
  docKind: CustomWordDocKind = 'CONTRACT'
): string {
  const baseName = formatGeneratedContractName(dateISO, customerName);
  if (docKind === 'HANDOVER') return `${baseName} (BB bàn giao).docx`;
  if (docKind === 'LIQUIDATION') return `${baseName} (BB thanh lý).docx`;
  if (docKind === 'APPENDIX') return `${baseName} (Phụ lục).docx`;
  if (docKind === 'DRAFT_INVOICE') return `${baseName} (Hoa don nhap).docx`;
  return `${baseName}.docx`;
}

function openContractsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB.'));
      return;
    }
    const request = window.indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('ownerUsername', 'ownerUsername', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error || new Error('Không thể mở kho lưu trữ hợp đồng đã tạo.'));
  });
}

function stripBinary(record: StoredGeneratedContractRecord | CloudGeneratedContractDoc): GeneratedContractMeta {
  const rec = record as Partial<StoredGeneratedContractRecord & CloudGeneratedContractDoc>;
  return {
    id: String(rec.id || ''),
    ownerUsername: normalizeOwner(rec.ownerUsername),
    recordId: String(rec.recordId || ''),
    displayName: String(rec.displayName || ''),
    fileName: String(rec.fileName || ''),
    docKind: (rec.docKind || 'CONTRACT') as CustomWordDocKind,
    contractDateISO: String(rec.contractDateISO || ''),
    contractNumber: String(rec.contractNumber || ''),
    customerName: String(rec.customerName || ''),
    taxId: String(rec.taxId || ''),
    serviceName: String(rec.serviceName || ''),
    packageName: String(rec.packageName || ''),
    feeAfterTax: Number.isFinite(Number(rec.feeAfterTax)) ? Number(rec.feeAfterTax) : 0,
    templateName: String(rec.templateName || 'Mẫu hệ thống VNPT'),
    sizeBytes: Number(rec.sizeBytes) || 0,
    ...(rec.isPreSignDraft ? { isPreSignDraft: true } : {}),
    ...(rec.convertedRecordId ? { convertedRecordId: String(rec.convertedRecordId) } : {}),
    ...(rec.draftSnapshot ? { draftSnapshot: rec.draftSnapshot } : {}),
    ...(rec.driveFileId ? { driveFileId: String(rec.driveFileId) } : {}),
    ...(rec.driveWebViewLink ? { driveWebViewLink: String(rec.driveWebViewLink) } : {}),
    createdAt: String(rec.createdAt || new Date().toISOString()),
    updatedAt: String(rec.updatedAt || rec.createdAt || new Date().toISOString()),
  };
}

function readLocalMetaList(owner: string): GeneratedContractMeta[] {
  try {
    const raw = safeStorage.getItem(`${META_STORAGE_PREFIX}${owner}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((m) => stripBinary(m)) : [];
  } catch {
    return [];
  }
}

function writeLocalMetaList(owner: string, list: GeneratedContractMeta[]): void {
  try {
    const sorted = [...list].sort((a, b) =>
      (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
    );
    safeStorage.setItem(`${META_STORAGE_PREFIX}${owner}`, JSON.stringify(sorted));
  } catch {
    // ignore quota issues
  }
}

function writeLocalBinary(id: string, binary: ArrayBuffer): void {
  if (binary.byteLength > MAX_INLINE_CLOUD_BIN_BYTES) return;
  try {
    safeStorage.setItem(`${BIN_STORAGE_PREFIX}${id}`, arrayBufferToBase64(binary));
  } catch {
    // localStorage quota full - IndexedDB & Firestore still retain binary
  }
}

function readLocalBinary(id: string): ArrayBuffer | null {
  try {
    const b64 = safeStorage.getItem(`${BIN_STORAGE_PREFIX}${id}`);
    if (!b64) return null;
    return base64ToArrayBuffer(b64);
  } catch {
    return null;
  }
}

async function idbGetAllByOwner(owner: string): Promise<StoredGeneratedContractRecord[]> {
  try {
    const db = await openContractsDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('ownerUsername');
      const req = index.getAll(owner);
      req.onsuccess = () => resolve((req.result || []) as StoredGeneratedContractRecord[]);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbGetById(id: string): Promise<StoredGeneratedContractRecord | null> {
  try {
    const db = await openContractsDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredGeneratedContractRecord | undefined) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPutRecord(record: StoredGeneratedContractRecord): Promise<void> {
  try {
    const db = await openContractsDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore IDB failures if fallback storage exists
  }
}

async function idbDeleteById(id: string): Promise<void> {
  try {
    const db = await openContractsDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export async function listGeneratedContracts(
  ownerUsername?: string
): Promise<GeneratedContractMeta[]> {
  const owner = normalizeOwner(ownerUsername);
  const merged = new Map<string, GeneratedContractMeta>();

  const upsertIntoMap = (meta: GeneratedContractMeta) => {
    const prev = merged.get(meta.id);
    if (!prev || (meta.updatedAt || meta.createdAt) >= (prev.updatedAt || prev.createdAt)) {
      merged.set(meta.id, meta);
    }
  };

  // 1. LocalStorage metadata index (survives IndexedDB wipe/restart)
  readLocalMetaList(owner).forEach(upsertIntoMap);

  // 2. IndexedDB records
  const idbRows = await idbGetAllByOwner(owner);
  idbRows.forEach((row) => upsertIntoMap(stripBinary(row)));

  // 3. Firestore subcollection + cloud metadata mirror
  if (owner && owner !== 'default') {
    const [cloudDocs, cloudMetaArray] = await Promise.all([
      listUserSubDocs<CloudGeneratedContractDoc>(owner, 'generatedContracts'),
      getUserCloudMetaArray<GeneratedContractMeta>(owner, 'generatedContractsMeta'),
    ]);

    if (Array.isArray(cloudMetaArray)) {
      cloudMetaArray.forEach((m) => upsertIntoMap(stripBinary(m)));
    }

    if (Array.isArray(cloudDocs)) {
      for (const cd of cloudDocs) {
        const cleanMeta = stripBinary(cd);
        upsertIntoMap(cleanMeta);
        if (cd.binaryBase64) {
          const existingIdb = idbRows.find((r) => r.id === cd.id);
          if (!existingIdb) {
            try {
              const binary = base64ToArrayBuffer(cd.binaryBase64);
              writeLocalBinary(cd.id, binary);
              await idbPutRecord({ ...cleanMeta, binary });
            } catch {
              // ignore malformed base64
            }
          }
        }
      }
    }
  }

  const finalList = Array.from(merged.values()).sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );
  writeLocalMetaList(owner, finalList);
  return finalList;
}

export async function saveGeneratedContract(input: {
  id?: string;
  ownerUsername?: string;
  recordId: string;
  displayName: string;
  fileName: string;
  docKind: CustomWordDocKind;
  contractDateISO: string;
  contractNumber: string;
  customerName: string;
  taxId: string;
  serviceName: string;
  packageName: string;
  feeAfterTax: number;
  templateName: string;
  sizeBytes: number;
  isPreSignDraft?: boolean;
  convertedRecordId?: string;
  draftSnapshot?: DraftContractSnapshot;
  driveFileId?: string;
  driveWebViewLink?: string;
  driveFolderPath?: string;
  binary: ArrayBuffer;
}): Promise<GeneratedContractMeta> {
  if (input.sizeBytes > MAX_GENERATED_CONTRACT_BYTES) {
    throw new Error('File hợp đồng vượt quá giới hạn 25 MB.');
  }

  const owner = normalizeOwner(input.ownerUsername);
  const existingList = readLocalMetaList(owner);
  const idbRows = await idbGetAllByOwner(owner);
  const mergedMetaMap = new Map<string, GeneratedContractMeta>();
  existingList.forEach((m) => mergedMetaMap.set(m.id, m));
  idbRows.forEach((r) => mergedMetaMap.set(r.id, stripBinary(r)));

  const isDraftCustomer = String(input.recordId || '').startsWith('draft_customer_');
  const existingForSameRecord = !isDraftCustomer
    ? Array.from(mergedMetaMap.values()).find(
        (item) =>
          input.recordId &&
          item.recordId === input.recordId &&
          item.docKind === input.docKind
      ) || null
    : null;

  const now = new Date().toISOString();
  const cleanDisplay =
    input.displayName.trim() ||
    formatGeneratedContractName(input.contractDateISO, input.customerName);
  const cleanFileName = input.fileName.trim() || `${cleanDisplay}.docx`;

  const resolvedDriveFileId = input.driveFileId || existingForSameRecord?.driveFileId;
  const resolvedDriveWebViewLink =
    input.driveWebViewLink || existingForSameRecord?.driveWebViewLink;
  const resolvedDriveFolderPath =
    input.driveFolderPath || existingForSameRecord?.driveFolderPath;

  const meta: GeneratedContractMeta = {
    id:
      input.id ||
      existingForSameRecord?.id ||
      `gdoc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ownerUsername: owner,
    recordId: input.recordId,
    displayName: cleanDisplay,
    fileName: cleanFileName,
    docKind: input.docKind,
    contractDateISO: input.contractDateISO,
    contractNumber: input.contractNumber,
    customerName: input.customerName,
    taxId: input.taxId,
    serviceName: input.serviceName,
    packageName: input.packageName,
    feeAfterTax: Number.isFinite(input.feeAfterTax) ? input.feeAfterTax : 0,
    templateName: input.templateName || 'Mẫu hệ thống VNPT',
    sizeBytes: input.sizeBytes,
    ...(input.isPreSignDraft ?? isDraftCustomer ? { isPreSignDraft: true } : {}),
    ...(input.convertedRecordId || existingForSameRecord?.convertedRecordId
      ? { convertedRecordId: input.convertedRecordId || existingForSameRecord?.convertedRecordId }
      : {}),
    ...(input.draftSnapshot ? { draftSnapshot: input.draftSnapshot } : {}),
    ...(resolvedDriveFileId ? { driveFileId: resolvedDriveFileId } : {}),
    ...(resolvedDriveWebViewLink ? { driveWebViewLink: resolvedDriveWebViewLink } : {}),
    ...(resolvedDriveFolderPath ? { driveFolderPath: resolvedDriveFolderPath } : {}),
    createdAt: existingForSameRecord?.createdAt || now,
    updatedAt: now,
  };

  // 1. Save locally (IndexedDB + localStorage)
  await idbPutRecord({ ...meta, binary: input.binary });
  writeLocalBinary(meta.id, input.binary);
  mergedMetaMap.set(meta.id, meta);
  const nextMetaList = Array.from(mergedMetaMap.values()).sort((a, b) =>
    (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt)
  );
  writeLocalMetaList(owner, nextMetaList);

  // 2. Sync to Firebase Firestore (non-blocking if offline, awaited so it flushes before browser closes)
  if (owner && owner !== 'default') {
    const cloudPayload: Record<string, unknown> = {
      ...meta,
      ...(input.binary.byteLength <= MAX_INLINE_CLOUD_BIN_BYTES
        ? { binaryBase64: arrayBufferToBase64(input.binary) }
        : {}),
    };
    await Promise.all([
      saveUserSubDoc(owner, 'generatedContracts', meta.id, cloudPayload),
      syncUserCloudMetaArray(owner, 'generatedContractsMeta', nextMetaList),
    ]);
  }

  return meta;
}

export async function getGeneratedContractBinary(
  id: string,
  ownerUsername?: string
): Promise<{ meta: GeneratedContractMeta; binary: ArrayBuffer } | null> {
  // 1. IndexedDB
  const idbRec = await idbGetById(id);
  if (idbRec && idbRec.binary) {
    return {
      meta: stripBinary(idbRec),
      binary: idbRec.binary,
    };
  }

  const normalizedOwnerHint = ownerUsername ? normalizeOwner(ownerUsername) : '';
  const localMeta = normalizedOwnerHint
    ? readLocalMetaList(normalizedOwnerHint).find((m) => m.id === id) || null
    : null;
  const resolvedOwner = normalizedOwnerHint || localMeta?.ownerUsername || '';

  // 2. localStorage binary fallback
  const localBin = readLocalBinary(id);
  if (localBin && localMeta) {
    await idbPutRecord({ ...localMeta, binary: localBin });
    return { meta: localMeta, binary: localBin };
  }

  // 3. Firestore subcollection fallback
  if (resolvedOwner && resolvedOwner !== 'default') {
    const cloudDoc = await getUserSubDoc<CloudGeneratedContractDoc>(
      resolvedOwner,
      'generatedContracts',
      id
    );
    if (cloudDoc && cloudDoc.binaryBase64) {
      const binary = base64ToArrayBuffer(cloudDoc.binaryBase64);
      const cleanMeta = stripBinary(cloudDoc);
      await idbPutRecord({ ...cleanMeta, binary });
      writeLocalBinary(id, binary);
      return { meta: cleanMeta, binary };
    }
  }

  return null;
}

export async function renameGeneratedContract(
  id: string,
  nextDisplayName: string,
  ownerUsername?: string
): Promise<GeneratedContractMeta | null> {
  const cleanName = nextDisplayName
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanName) return null;

  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);
  const localList = readLocalMetaList(owner);
  const targetMeta = existing ? stripBinary(existing) : localList.find((m) => m.id === id) || null;
  if (!targetMeta) return null;

  const updatedMeta: GeneratedContractMeta = {
    ...targetMeta,
    displayName: cleanName,
    fileName: `${cleanName}.docx`,
    updatedAt: new Date().toISOString(),
  };

  if (existing) {
    await idbPutRecord({ ...updatedMeta, binary: existing.binary });
  }
  const nextList = localList.some((m) => m.id === id)
    ? localList.map((m) => (m.id === id ? updatedMeta : m))
    : [updatedMeta, ...localList];
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      saveUserSubDoc(owner, 'generatedContracts', id, updatedMeta as unknown as Record<string, unknown>),
      syncUserCloudMetaArray(owner, 'generatedContractsMeta', nextList),
    ]);
  }

  return updatedMeta;
}

export async function markGeneratedContractConverted(
  id: string,
  officialRecordId: string,
  ownerUsername?: string
): Promise<GeneratedContractMeta | null> {
  if (!id || !officialRecordId) return null;
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);
  const localList = readLocalMetaList(owner);
  const targetMeta = existing ? stripBinary(existing) : localList.find((m) => m.id === id) || null;
  if (!targetMeta) return null;

  const updatedMeta: GeneratedContractMeta = {
    ...targetMeta,
    convertedRecordId: officialRecordId,
    updatedAt: new Date().toISOString(),
  };

  if (existing) {
    await idbPutRecord({ ...updatedMeta, binary: existing.binary });
  }
  const nextList = localList.some((m) => m.id === id)
    ? localList.map((m) => (m.id === id ? updatedMeta : m))
    : [updatedMeta, ...localList];
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      saveUserSubDoc(owner, 'generatedContracts', id, updatedMeta as unknown as Record<string, unknown>),
      syncUserCloudMetaArray(owner, 'generatedContractsMeta', nextList),
    ]);
  }

  return updatedMeta;
}

export async function updateGeneratedContractDriveInfo(
  id: string,
  driveInfo: { driveFileId: string; driveWebViewLink: string; driveFolderPath?: string },
  ownerUsername?: string
): Promise<GeneratedContractMeta | null> {
  if (!id || !driveInfo.driveFileId) return null;
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);
  const localList = readLocalMetaList(owner);
  const targetMeta = existing ? stripBinary(existing) : localList.find((m) => m.id === id) || null;
  if (!targetMeta) return null;

  const updatedMeta: GeneratedContractMeta = {
    ...targetMeta,
    driveFileId: driveInfo.driveFileId,
    driveWebViewLink: driveInfo.driveWebViewLink,
    ...(driveInfo.driveFolderPath ? { driveFolderPath: driveInfo.driveFolderPath } : {}),
    updatedAt: new Date().toISOString(),
  };

  if (existing) {
    await idbPutRecord({ ...updatedMeta, binary: existing.binary });
  }
  const nextList = localList.some((m) => m.id === id)
    ? localList.map((m) => (m.id === id ? updatedMeta : m))
    : [updatedMeta, ...localList];
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      saveUserSubDoc(owner, 'generatedContracts', id, updatedMeta as unknown as Record<string, unknown>),
      syncUserCloudMetaArray(owner, 'generatedContractsMeta', nextList),
    ]);
  }

  return updatedMeta;
}

export async function updateGeneratedContractNumber(
  id: string,
  nextContractNumber: string,
  ownerUsername?: string
): Promise<GeneratedContractMeta | null> {
  if (!id) return null;
  const cleanNumber = String(nextContractNumber || '').trim();
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);
  const localList = readLocalMetaList(owner);
  const targetMeta = existing ? stripBinary(existing) : localList.find((m) => m.id === id) || null;
  if (!targetMeta) return null;

  const updatedMeta: GeneratedContractMeta = {
    ...targetMeta,
    contractNumber: cleanNumber,
    updatedAt: new Date().toISOString(),
  };

  if (existing) {
    await idbPutRecord({ ...updatedMeta, binary: existing.binary });
  }
  const nextList = localList.some((m) => m.id === id)
    ? localList.map((m) => (m.id === id ? updatedMeta : m))
    : [updatedMeta, ...localList];
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      saveUserSubDoc(owner, 'generatedContracts', id, updatedMeta as unknown as Record<string, unknown>),
      syncUserCloudMetaArray(owner, 'generatedContractsMeta', nextList),
    ]);
  }

  return updatedMeta;
}

export async function deleteGeneratedContract(
  id: string,
  ownerUsername?: string
): Promise<void> {
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);

  await idbDeleteById(id);
  try {
    safeStorage.removeItem(`${BIN_STORAGE_PREFIX}${id}`);
  } catch {
    // ignore
  }

  const nextList = readLocalMetaList(owner).filter((m) => m.id !== id);
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      deleteUserSubDoc(owner, 'generatedContracts', id),
      syncUserCloudMetaArray(owner, 'generatedContractsMeta', nextList),
    ]);
  }
}
