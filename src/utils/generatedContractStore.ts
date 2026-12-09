import { CustomWordDocKind } from './wordTemplateStore';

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
  createdAt: string;
  updatedAt: string;
}

interface StoredGeneratedContractRecord extends GeneratedContractMeta {
  binary: ArrayBuffer;
}

const IDB_NAME = 'vnpt_generated_contracts_idb';
const IDB_VERSION = 1;
const STORE_NAME = 'contracts';
export const MAX_GENERATED_CONTRACT_BYTES = 25 * 1024 * 1024; // 25 MB

function normalizeOwner(username?: string): string {
  return String(username || 'default').trim().toLowerCase() || 'default';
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
  if (docKind === 'APPENDIX') return `${baseName} (Phụ lục).docx`;
  return `${baseName}.docx`;
}

function openContractsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !window.indexedDB) {
      reject(new Error('Trình duyệt không hỗ trợ IndexedDB để lưu hợp đồng đã tạo.'));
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

function stripBinary(record: StoredGeneratedContractRecord): GeneratedContractMeta {
  const { binary: _binary, ...meta } = record;
  return meta;
}

export async function listGeneratedContracts(
  ownerUsername?: string
): Promise<GeneratedContractMeta[]> {
  const owner = normalizeOwner(ownerUsername);
  const db = await openContractsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('ownerUsername');
    const req = index.getAll(owner);
    req.onsuccess = () => {
      const rows = (req.result || []) as StoredGeneratedContractRecord[];
      const metas = rows
        .map(stripBinary)
        .sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
      resolve(metas);
    };
    req.onerror = () =>
      reject(req.error || new Error('Không thể đọc danh sách hợp đồng đã tạo.'));
  });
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
  binary: ArrayBuffer;
}): Promise<GeneratedContractMeta> {
  if (input.sizeBytes > MAX_GENERATED_CONTRACT_BYTES) {
    throw new Error('File hợp đồng vượt quá giới hạn 25 MB.');
  }

  const owner = normalizeOwner(input.ownerUsername);
  const db = await openContractsDb();

  // Nếu đã có file cùng recordId + docKind của người dùng thì cập nhật bản mới nhất để danh sách gọn gàng
  const existingForSameRecord = await new Promise<StoredGeneratedContractRecord | null>(
    (resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('ownerUsername');
      const req = index.getAll(owner);
      req.onsuccess = () => {
        const rows = (req.result || []) as StoredGeneratedContractRecord[];
        const found = rows.find(
          (item) =>
            input.recordId &&
            item.recordId === input.recordId &&
            item.docKind === input.docKind
        );
        resolve(found || null);
      };
      req.onerror = () => resolve(null);
    }
  );

  const now = new Date().toISOString();
  const cleanDisplay =
    input.displayName.trim() ||
    formatGeneratedContractName(input.contractDateISO, input.customerName);
  const cleanFileName = input.fileName.trim() || `${cleanDisplay}.docx`;

  const record: StoredGeneratedContractRecord = {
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
    binary: input.binary,
    createdAt: existingForSameRecord?.createdAt || now,
    updatedAt: now,
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve(stripBinary(record));
    req.onerror = () =>
      reject(req.error || new Error('Không thể lưu hợp đồng đã tạo vào trình duyệt.'));
  });
}

export async function getGeneratedContractBinary(
  id: string
): Promise<{ meta: GeneratedContractMeta; binary: ArrayBuffer } | null> {
  const db = await openContractsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const rec = req.result as StoredGeneratedContractRecord | undefined;
      if (!rec) {
        resolve(null);
        return;
      }
      resolve({
        meta: stripBinary(rec),
        binary: rec.binary,
      });
    };
    req.onerror = () =>
      reject(req.error || new Error('Không thể đọc dữ liệu file hợp đồng đã tạo.'));
  });
}

export async function renameGeneratedContract(
  id: string,
  nextDisplayName: string
): Promise<GeneratedContractMeta | null> {
  const cleanName = nextDisplayName
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanName) return null;

  const db = await openContractsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(id);
    getReq.onsuccess = () => {
      const rec = getReq.result as StoredGeneratedContractRecord | undefined;
      if (!rec) {
        resolve(null);
        return;
      }
      const updated: StoredGeneratedContractRecord = {
        ...rec,
        displayName: cleanName,
        fileName: `${cleanName}.docx`,
        updatedAt: new Date().toISOString(),
      };
      const putReq = store.put(updated);
      putReq.onsuccess = () => resolve(stripBinary(updated));
      putReq.onerror = () =>
        reject(putReq.error || new Error('Không thể đổi tên hợp đồng đã tạo.'));
    };
    getReq.onerror = () =>
      reject(getReq.error || new Error('Không thể tìm thấy hợp đồng để đổi tên.'));
  });
}

export async function deleteGeneratedContract(id: string): Promise<void> {
  const db = await openContractsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () =>
      reject(req.error || new Error('Không thể xóa hợp đồng khỏi danh sách.'));
  });
}
