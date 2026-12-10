import {
  deleteUserSubDoc,
  getUserCloudMetaArray,
  getUserSubDoc,
  listUserSubDocs,
  safeStorage,
  saveUserSubDoc,
  syncUserCloudMetaArray,
} from '../services/storage';

export type QuoteFileExt = 'pdf' | 'docx' | 'doc' | 'xlsx' | 'xls' | 'image' | 'other';

export interface QuoteTemplateMeta {
  id: string;
  ownerUsername: string;
  name: string;
  serviceName: string; // 'ALL' or specific VNPT service name
  packageName: string;
  cycleMonths?: number;
  feePreTax?: number;
  equipmentFee?: number;
  equipmentQty?: number;
  fileName: string;
  mimeType: string;
  fileExt: QuoteFileExt;
  sizeBytes: number;
  note?: string;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuoteConversionPrefill {
  quoteId: string;
  name: string;
  serviceName: string;
  packageName: string;
  cycleMonths?: number;
  feePreTax?: number;
  equipmentFee?: number;
  equipmentQty?: number;
  note?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

interface StoredQuoteRecord extends QuoteTemplateMeta {
  binary: ArrayBuffer;
}

interface CloudQuoteDoc extends QuoteTemplateMeta {
  binaryBase64?: string;
}

const IDB_NAME = 'vnpt_quotes_idb';
const IDB_VERSION = 1;
const STORE_NAME = 'quotes';
const META_STORAGE_PREFIX = 'vnpt_quote_meta_v1_';
const BIN_STORAGE_PREFIX = 'vnpt_quote_bin_v1_';
export const MAX_QUOTE_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_INLINE_CLOUD_BIN_BYTES = 650 * 1024; // Safe under Firestore 1 MiB limit

function normalizeOwner(username?: string): string {
  return String(username || 'default').trim().toLowerCase() || 'default';
}

export function detectQuoteFileExt(fileName: string, mimeType = ''): QuoteFileExt {
  const lower = String(fileName || '').trim().toLowerCase();
  const mime = String(mimeType || '').trim().toLowerCase();
  if (lower.endsWith('.pdf') || mime === 'application/pdf') return 'pdf';
  if (lower.endsWith('.docx') || mime.includes('wordprocessingml')) return 'docx';
  if (lower.endsWith('.doc') || mime === 'application/msword') return 'doc';
  if (lower.endsWith('.xlsx') || mime.includes('spreadsheetml')) return 'xlsx';
  if (lower.endsWith('.xls') || mime === 'application/vnd.ms-excel') return 'xls';
  if (
    /\.(png|jpe?g|webp|gif|bmp)$/i.test(lower) ||
    mime.startsWith('image/')
  ) {
    return 'image';
  }
  return 'other';
}

export function guessQuoteMimeType(fileName: string, providedMime = ''): string {
  if (providedMime && providedMime !== 'application/octet-stream') return providedMime;
  const ext = detectQuoteFileExt(fileName, providedMime);
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'docx') {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (ext === 'doc') return 'application/msword';
  if (ext === 'xlsx') {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'image') {
    return /\.png$/i.test(fileName)
      ? 'image/png'
      : /\.webp$/i.test(fileName)
      ? 'image/webp'
      : 'image/jpeg';
  }
  return 'application/octet-stream';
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

function openQuotesDb(): Promise<IDBDatabase> {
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
      reject(request.error || new Error('Không thể mở kho lưu trữ báo giá.'));
  });
}

function stripBinary(record: StoredQuoteRecord | CloudQuoteDoc | QuoteTemplateMeta): QuoteTemplateMeta {
  const rec = record as Partial<StoredQuoteRecord & CloudQuoteDoc>;
  const fileName = String(rec.fileName || '');
  const mimeType = guessQuoteMimeType(fileName, String(rec.mimeType || ''));
  return {
    id: String(rec.id || ''),
    ownerUsername: normalizeOwner(rec.ownerUsername),
    name: String(rec.name || fileName || 'Báo giá mẫu'),
    serviceName: String(rec.serviceName || 'ALL'),
    packageName: String(rec.packageName || ''),
    ...(rec.cycleMonths !== undefined && Number.isFinite(Number(rec.cycleMonths))
      ? { cycleMonths: Math.max(0, Math.round(Number(rec.cycleMonths))) }
      : {}),
    ...(rec.feePreTax !== undefined && Number.isFinite(Number(rec.feePreTax)) && Number(rec.feePreTax) > 0
      ? { feePreTax: Number(rec.feePreTax) }
      : {}),
    ...(rec.equipmentFee !== undefined && Number.isFinite(Number(rec.equipmentFee)) && Number(rec.equipmentFee) > 0
      ? { equipmentFee: Number(rec.equipmentFee) }
      : {}),
    ...(rec.equipmentQty !== undefined && Number.isFinite(Number(rec.equipmentQty)) && Number(rec.equipmentQty) > 0
      ? { equipmentQty: Math.round(Number(rec.equipmentQty)) }
      : {}),
    fileName,
    mimeType,
    fileExt: rec.fileExt || detectQuoteFileExt(fileName, mimeType),
    sizeBytes: Number(rec.sizeBytes) || 0,
    ...(rec.note ? { note: String(rec.note) } : {}),
    isDefault: Boolean(rec.isDefault),
    createdAt: String(rec.createdAt || new Date().toISOString()),
    updatedAt: String(rec.updatedAt || rec.createdAt || new Date().toISOString()),
  };
}

function readLocalMetaList(owner: string): QuoteTemplateMeta[] {
  try {
    const raw = safeStorage.getItem(`${META_STORAGE_PREFIX}${owner}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((m) => stripBinary(m)) : [];
  } catch {
    return [];
  }
}

function writeLocalMetaList(owner: string, list: QuoteTemplateMeta[]): void {
  try {
    const sorted = [...list].sort((a, b) => {
      if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
      return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
    });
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
    // fallback if localStorage quota exceeded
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

async function idbGetAllByOwner(owner: string): Promise<StoredQuoteRecord[]> {
  try {
    const db = await openQuotesDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('ownerUsername');
      const req = index.getAll(owner);
      req.onsuccess = () => resolve((req.result || []) as StoredQuoteRecord[]);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function idbGetById(id: string): Promise<StoredQuoteRecord | null> {
  try {
    const db = await openQuotesDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredQuoteRecord | undefined) || null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbPutRecord(record: StoredQuoteRecord): Promise<void> {
  try {
    const db = await openQuotesDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
    });
  } catch {
    // ignore IDB failures
  }
}

async function idbDeleteById(id: string): Promise<void> {
  try {
    const db = await openQuotesDb();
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

export async function listQuotes(ownerUsername?: string): Promise<QuoteTemplateMeta[]> {
  const owner = normalizeOwner(ownerUsername);
  const merged = new Map<string, QuoteTemplateMeta>();

  const upsertIntoMap = (meta: QuoteTemplateMeta) => {
    const prev = merged.get(meta.id);
    if (!prev || (meta.updatedAt || meta.createdAt) >= (prev.updatedAt || prev.createdAt)) {
      merged.set(meta.id, meta);
    }
  };

  readLocalMetaList(owner).forEach(upsertIntoMap);

  const idbRows = await idbGetAllByOwner(owner);
  idbRows.forEach((row) => upsertIntoMap(stripBinary(row)));

  if (owner && owner !== 'default') {
    const [cloudDocs, cloudMetaArray] = await Promise.all([
      listUserSubDocs<CloudQuoteDoc>(owner, 'quotes'),
      getUserCloudMetaArray<QuoteTemplateMeta>(owner, 'quotesMeta'),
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

  const finalList = Array.from(merged.values()).sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
  });
  writeLocalMetaList(owner, finalList);
  return finalList;
}

export async function saveQuote(input: {
  id?: string;
  ownerUsername?: string;
  name: string;
  serviceName: string;
  packageName?: string;
  cycleMonths?: number;
  feePreTax?: number;
  equipmentFee?: number;
  equipmentQty?: number;
  fileName: string;
  mimeType?: string;
  sizeBytes: number;
  note?: string;
  isDefault?: boolean;
  binary: ArrayBuffer;
}): Promise<QuoteTemplateMeta> {
  if (input.sizeBytes > MAX_QUOTE_FILE_BYTES) {
    throw new Error('File báo giá vượt quá giới hạn 25 MB.');
  }

  const owner = normalizeOwner(input.ownerUsername);
  const existingMetaMap = new Map<string, QuoteTemplateMeta>();
  readLocalMetaList(owner).forEach((m) => existingMetaMap.set(m.id, m));
  const idbRows = await idbGetAllByOwner(owner);
  idbRows.forEach((r) => existingMetaMap.set(r.id, stripBinary(r)));

  const now = new Date().toISOString();
  const cleanFileName = input.fileName.trim() || 'BaoGia';
  const cleanMime = guessQuoteMimeType(cleanFileName, input.mimeType || '');
  const cleanExt = detectQuoteFileExt(cleanFileName, cleanMime);
  const cleanService = input.serviceName.trim() || 'ALL';
  const cleanName =
    input.name.trim() || cleanFileName.replace(/\.(docx?|pdf|xlsx?|png|jpe?g|webp)$/i, '').trim() || cleanFileName;

  const meta: QuoteTemplateMeta = {
    id: input.id || `quote_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    ownerUsername: owner,
    name: cleanName,
    serviceName: cleanService,
    packageName: (input.packageName || '').trim(),
    ...(input.cycleMonths !== undefined && Number.isFinite(input.cycleMonths) && input.cycleMonths >= 0
      ? { cycleMonths: Math.round(input.cycleMonths) }
      : {}),
    ...(input.feePreTax !== undefined && Number.isFinite(input.feePreTax) && input.feePreTax > 0
      ? { feePreTax: input.feePreTax }
      : {}),
    ...(input.equipmentFee !== undefined && Number.isFinite(input.equipmentFee) && input.equipmentFee > 0
      ? { equipmentFee: input.equipmentFee }
      : {}),
    ...(input.equipmentQty !== undefined && Number.isFinite(input.equipmentQty) && input.equipmentQty > 0
      ? { equipmentQty: Math.round(input.equipmentQty) }
      : {}),
    fileName: cleanFileName,
    mimeType: cleanMime,
    fileExt: cleanExt,
    sizeBytes: input.sizeBytes,
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    isDefault: Boolean(input.isDefault),
    createdAt: now,
    updatedAt: now,
  };

  if (meta.isDefault) {
    for (const [key, item] of existingMetaMap.entries()) {
      if (item.id !== meta.id && item.serviceName === cleanService && item.isDefault) {
        const demoted: QuoteTemplateMeta = { ...item, isDefault: false, updatedAt: now };
        existingMetaMap.set(key, demoted);
        const existingIdb = idbRows.find((r) => r.id === item.id);
        if (existingIdb) {
          await idbPutRecord({ ...demoted, binary: existingIdb.binary });
        }
        if (owner && owner !== 'default') {
          void saveUserSubDoc(owner, 'quotes', demoted.id, demoted as unknown as Record<string, unknown>);
        }
      }
    }
  }

  await idbPutRecord({ ...meta, binary: input.binary });
  writeLocalBinary(meta.id, input.binary);
  existingMetaMap.set(meta.id, meta);

  const nextMetaList = Array.from(existingMetaMap.values()).sort((a, b) => {
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
  });
  writeLocalMetaList(owner, nextMetaList);

  if (owner && owner !== 'default') {
    const cloudPayload: Record<string, unknown> = {
      ...meta,
      ...(input.binary.byteLength <= MAX_INLINE_CLOUD_BIN_BYTES
        ? { binaryBase64: arrayBufferToBase64(input.binary) }
        : {}),
    };
    await Promise.all([
      saveUserSubDoc(owner, 'quotes', meta.id, cloudPayload),
      syncUserCloudMetaArray(owner, 'quotesMeta', nextMetaList),
    ]);
  }

  return meta;
}

export async function updateQuoteMeta(
  id: string,
  patch: {
    name: string;
    serviceName: string;
    packageName?: string;
    cycleMonths?: number;
    feePreTax?: number;
    equipmentFee?: number;
    equipmentQty?: number;
    note?: string;
  },
  ownerUsername?: string
): Promise<QuoteTemplateMeta | null> {
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);
  const localList = readLocalMetaList(owner);
  const targetMeta = existing ? stripBinary(existing) : localList.find((m) => m.id === id) || null;
  if (!targetMeta) return null;

  const updatedMeta: QuoteTemplateMeta = stripBinary({
    ...targetMeta,
    name: patch.name.trim() || targetMeta.name,
    serviceName: patch.serviceName.trim() || 'ALL',
    packageName: (patch.packageName || '').trim(),
    cycleMonths:
      patch.cycleMonths !== undefined && Number.isFinite(patch.cycleMonths) && patch.cycleMonths >= 0
        ? Math.round(patch.cycleMonths)
        : undefined,
    feePreTax:
      patch.feePreTax !== undefined && Number.isFinite(patch.feePreTax) && patch.feePreTax > 0
        ? patch.feePreTax
        : undefined,
    equipmentFee:
      patch.equipmentFee !== undefined && Number.isFinite(patch.equipmentFee) && patch.equipmentFee > 0
        ? patch.equipmentFee
        : undefined,
    equipmentQty:
      patch.equipmentQty !== undefined && Number.isFinite(patch.equipmentQty) && patch.equipmentQty > 0
        ? Math.round(patch.equipmentQty)
        : undefined,
    note: patch.note?.trim() || undefined,
    updatedAt: new Date().toISOString(),
  });

  if (existing) {
    await idbPutRecord({ ...updatedMeta, binary: existing.binary });
  }
  const nextList = localList.some((m) => m.id === id)
    ? localList.map((m) => (m.id === id ? updatedMeta : m))
    : [updatedMeta, ...localList];
  writeLocalMetaList(owner, nextList);

  if (owner && owner !== 'default') {
    await Promise.all([
      saveUserSubDoc(owner, 'quotes', id, updatedMeta as unknown as Record<string, unknown>),
      syncUserCloudMetaArray(owner, 'quotesMeta', nextList),
    ]);
  }

  return updatedMeta;
}

export async function setQuoteAsDefault(
  id: string,
  ownerUsername?: string
): Promise<void> {
  const existing = await idbGetById(id);
  const owner = normalizeOwner(ownerUsername || existing?.ownerUsername);
  const localList = readLocalMetaList(owner);
  const idbRows = await idbGetAllByOwner(owner);
  const merged = new Map<string, QuoteTemplateMeta>();
  localList.forEach((m) => merged.set(m.id, m));
  idbRows.forEach((r) => merged.set(r.id, stripBinary(r)));

  const target = merged.get(id);
  if (!target) return;

  const now = new Date().toISOString();
  const nextList: QuoteTemplateMeta[] = [];
  for (const item of merged.values()) {
    if (item.id === id) {
      const updated = { ...item, isDefault: true, updatedAt: now };
      nextList.push(updated);
      const idbRow = idbRows.find((r) => r.id === item.id);
      if (idbRow) await idbPutRecord({ ...updated, binary: idbRow.binary });
      if (owner && owner !== 'default') {
        void saveUserSubDoc(owner, 'quotes', updated.id, updated as unknown as Record<string, unknown>);
      }
    } else if (item.serviceName === target.serviceName && item.isDefault) {
      const updated = { ...item, isDefault: false, updatedAt: now };
      nextList.push(updated);
      const idbRow = idbRows.find((r) => r.id === item.id);
      if (idbRow) await idbPutRecord({ ...updated, binary: idbRow.binary });
      if (owner && owner !== 'default') {
        void saveUserSubDoc(owner, 'quotes', updated.id, updated as unknown as Record<string, unknown>);
      }
    } else {
      nextList.push(item);
    }
  }

  writeLocalMetaList(owner, nextList);
  if (owner && owner !== 'default') {
    await syncUserCloudMetaArray(owner, 'quotesMeta', nextList);
  }
}

export async function getQuoteBinary(
  id: string,
  ownerUsername?: string
): Promise<{ meta: QuoteTemplateMeta; binary: ArrayBuffer } | null> {
  const idbRec = await idbGetById(id);
  if (idbRec && idbRec.binary) {
    return { meta: stripBinary(idbRec), binary: idbRec.binary };
  }

  const normalizedOwnerHint = ownerUsername ? normalizeOwner(ownerUsername) : '';
  const localMeta = normalizedOwnerHint
    ? readLocalMetaList(normalizedOwnerHint).find((m) => m.id === id) || null
    : null;
  const resolvedOwner = normalizedOwnerHint || localMeta?.ownerUsername || '';

  const localBin = readLocalBinary(id);
  if (localBin && localMeta) {
    await idbPutRecord({ ...localMeta, binary: localBin });
    return { meta: localMeta, binary: localBin };
  }

  if (resolvedOwner && resolvedOwner !== 'default') {
    const cloudDoc = await getUserSubDoc<CloudQuoteDoc>(resolvedOwner, 'quotes', id);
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

export async function deleteQuote(id: string, ownerUsername?: string): Promise<void> {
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
      deleteUserSubDoc(owner, 'quotes', id),
      syncUserCloudMetaArray(owner, 'quotesMeta', nextList),
    ]);
  }
}

export function sortQuotesForServices(
  quotes: QuoteTemplateMeta[],
  selectedServices: string[]
): QuoteTemplateMeta[] {
  const normalized = selectedServices.map((s) => s.trim().toLowerCase()).filter(Boolean);
  return [...quotes].sort((a, b) => {
    const aSvc = a.serviceName.trim().toLowerCase();
    const bSvc = b.serviceName.trim().toLowerCase();
    const aRank = normalized.includes(aSvc) ? 2 : aSvc === 'all' ? 1 : 0;
    const bRank = normalized.includes(bSvc) ? 2 : bSvc === 'all' ? 1 : 0;
    if (aRank !== bRank) return bRank - aRank;
    if (a.isDefault !== b.isDefault) return a.isDefault ? -1 : 1;
    return (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt);
  });
}
