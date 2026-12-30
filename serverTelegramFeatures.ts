import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import Docxtemplater from "docxtemplater";
import PizZip from "pizzip";
import QRCode from "qrcode";
import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  WidthType,
} from "docx";
import {
  type CompactContractRecord,
  type ProjectWorkspaceData,
  buildTelegramMenuKeyboard,
  computeRecordMetricsServer,
  computeRenewalInfoServer,
  getVietnamNowInfo,
  invalidateProjectCache,
  sanitizeCompactRecord,
  summarizePeriodServer,
} from "./serverTelegramProjectQa.ts";

const FIRESTORE_PROJECT_ID = "congviec-f0f8c";
const FIRESTORE_APP_ID = "vnpt-worklog-payroll-app";
const FIRESTORE_USERS_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/artifacts/${FIRESTORE_APP_ID}/public/data/users`;

export const SHB_BANK_QR_CONFIG = {
  bankCode: "SHB",
  bankName: "Ngân hàng TMCP Sài Gòn - Hà Nội (SHB)",
  bankBin: "970443",
  accountNo: "177667788",
  accountName: "DOAN TRUNG KIEN",
} as const;

export interface QuotePackageSummaryItem {
  quoteName?: string;
  serviceName?: string;
  packageName?: string;
  cycleMonths?: number;
  feePreTax?: number;
  equipmentFee?: number;
  equipmentQty?: number;
  note?: string;
}

export interface FullUserProfileServer {
  displayName?: string;
  employeeCode?: string;
  phoneNumber?: string;
  jobTitle?: string;
  workplace?: string;
  unitHeader?: string;
  approverTitle?: string;
  approverJobTitle?: string;
  approverName?: string;
}

export interface WordTemplateDocServer {
  id: string;
  name: string;
  serviceName: string;
  docKind: string;
  delimiterMode: "single" | "double" | "none";
  isDefault?: boolean;
  binaryBase64?: string;
  updatedAt?: string;
}

export interface TelegramContractDraftInput {
  id?: string;
  customerName: string;
  taxId: string;
  customerAddress?: string;
  representativeName?: string;
  representativeTitle?: string;
  representativeIdCard?: string;
  representativeIdDate?: string;
  representativeIdPlace?: string;
  phone?: string;
  email?: string;
  customerCategory?: "ORG" | "INDIVIDUAL_IN_ORG" | "INDIVIDUAL";
  registrationType?: "NEW" | "RENEW";
  handoverContactName?: string;
  handoverContactTitle?: string;
  handoverContactIdCard?: string;
  handoverContactIdDate?: string;
  handoverContactPhone?: string;
  handoverContactEmail?: string;
  services: string[];
  serviceName: string;
  packageName: string;
  cycleMonths: number;
  serviceQty?: number;
  feePreTax: number;
  equipmentFee: number;
  equipmentQty: number;
  contractDate?: string;
  contractNumber?: string;
  paymentCode?: string;
  subscriberCode?: string;
  invoiceDate?: string;
  invoiceNo?: string;
  paymentDate?: string;
  note?: string;
}

export interface ParsedReceiptExtract {
  docKind: "UNC" | "INVOICE" | "UNKNOWN";
  amount: number;
  dateISO: string;
  invoiceNo: string;
  paymentCode: string;
  payerName: string;
  taxId: string;
  transferNote: string;
  summary: string;
}

export interface ExtractedCustomerProfile {
  customerName: string;
  taxId: string;
  customerAddress: string;
  representativeName: string;
  representativeTitle: string;
  representativeIdCard: string;
  representativeIdDate: string;
  representativeIdPlace: string;
  customerPhone: string;
  customerEmail: string;
  customerCategory: "ORG" | "INDIVIDUAL_IN_ORG" | "INDIVIDUAL";
  note: string;
}

// ==================== SHARED FORMATTING & ESCAPING ====================

export function escapeHtmlServer(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(Math.round(amount || 0))}đ`;
}

function formatNumberNoUnit(n: number): string {
  return new Intl.NumberFormat("vi-VN").format(Math.round(n || 0));
}

function formatDateVn(iso?: string): string {
  if (!iso) return "";
  const parts = String(iso).trim().split("-");
  if (parts.length !== 3) return String(iso);
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function normalizeTextLoose(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function normalizeUnitHeaderServer(raw?: string): string {
  const s = String(raw || "").trim();
  return s ? s.toUpperCase() : "VIỄN THÔNG TỈNH / THÀNH PHỐ";
}

function numberToVietnameseCurrencyWordsServer(amount: number): string {
  const n = Math.round(Math.abs(amount || 0));
  if (n === 0) return "Không đồng";
  const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
  const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

  const readGroup = (group: number, isFirstGroup: boolean): string => {
    const hundred = Math.floor(group / 100);
    const ten = Math.floor((group % 100) / 10);
    const one = group % 10;
    const parts: string[] = [];

    if (hundred > 0 || !isFirstGroup) {
      parts.push(`${digits[hundred]} trăm`);
    }
    if (ten > 1) {
      parts.push(`${digits[ten]} mươi`);
      if (one === 1) parts.push("mốt");
      else if (one === 5) parts.push("lăm");
      else if (one > 0) parts.push(digits[one]);
    } else if (ten === 1) {
      parts.push("mười");
      if (one === 5) parts.push("lăm");
      else if (one > 0) parts.push(digits[one]);
    } else if (one > 0) {
      if (hundred > 0 || !isFirstGroup) parts.push("lẻ");
      parts.push(digits[one]);
    }
    return parts.join(" ").trim();
  };

  const groups: number[] = [];
  let rem = n;
  while (rem > 0) {
    groups.push(rem % 1000);
    rem = Math.floor(rem / 1000);
  }

  const out: string[] = [];
  for (let i = groups.length - 1; i >= 0; i -= 1) {
    const g = groups[i];
    if (g === 0) continue;
    const isFirst = out.length === 0;
    const text = readGroup(g, isFirst);
    if (text) {
      out.push(`${text}${units[i] ? ` ${units[i]}` : ""}`.trim());
    }
  }
  const joined = out.join(" ").replace(/\s+/g, " ").trim();
  return `${joined.charAt(0).toUpperCase()}${joined.slice(1)} đồng chẵn./.`;
}

// ==================== FIRESTORE REST READ / ATOMIC WRITE HELPERS ====================

interface FirestoreRestValue {
  stringValue?: string;
  integerValue?: string | number;
  doubleValue?: number;
  booleanValue?: boolean;
  nullValue?: null;
  timestampValue?: string;
  arrayValue?: { values?: FirestoreRestValue[] };
  mapValue?: { fields?: Record<string, FirestoreRestValue> };
}

interface FirestoreRestDoc {
  name?: string;
  fields?: Record<string, FirestoreRestValue>;
  updateTime?: string;
}

function decodeFirestoreValue(val: FirestoreRestValue | undefined): unknown {
  if (!val || typeof val !== "object") return undefined;
  if ("stringValue" in val) return val.stringValue ?? "";
  if ("integerValue" in val) return Number(val.integerValue) || 0;
  if ("doubleValue" in val) return Number(val.doubleValue) || 0;
  if ("booleanValue" in val) return Boolean(val.booleanValue);
  if ("nullValue" in val) return null;
  if ("timestampValue" in val) return val.timestampValue ?? "";
  if ("arrayValue" in val) {
    const vals = Array.isArray(val.arrayValue?.values) ? val.arrayValue!.values : [];
    return vals.map((item) => decodeFirestoreValue(item));
  }
  if ("mapValue" in val) {
    return decodeFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

function decodeFirestoreFields(
  fields: Record<string, FirestoreRestValue> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!fields || typeof fields !== "object") return out;
  for (const [k, v] of Object.entries(fields)) {
    out[k] = decodeFirestoreValue(v);
  }
  return out;
}

function encodeFirestoreValue(val: unknown): FirestoreRestValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === "boolean") return { booleanValue: val };
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return { integerValue: "0" };
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === "string") return { stringValue: val };
  if (Array.isArray(val)) {
    return {
      arrayValue: {
        values: val
          .filter((item) => item !== undefined)
          .map((item) => encodeFirestoreValue(item)),
      },
    };
  }
  if (typeof val === "object") {
    const fields: Record<string, FirestoreRestValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v === undefined) continue;
      fields[k] = encodeFirestoreValue(v);
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

export async function fetchFullUserDocFromFirestore(username: string): Promise<{
  data: Record<string, unknown>;
  updateTime: string;
} | null> {
  const uname = String(username || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,64}$/.test(uname)) return null;
  try {
    const resp = await fetch(`${FIRESTORE_USERS_URL}/${encodeURIComponent(uname)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return null;
    const docJson = (await resp.json().catch(() => null)) as FirestoreRestDoc | null;
    if (!docJson?.fields) return null;
    return {
      data: decodeFirestoreFields(docJson.fields),
      updateTime: String(docJson.updateTime || ""),
    };
  } catch {
    return null;
  }
}

export interface ActiveMemberFirestoreSummary {
  username: string;
  displayName: string;
  monthlyTarget: number;
  records: Array<Record<string, unknown>>;
}

export async function listAllActiveMemberDocsFromFirestore(): Promise<
  ActiveMemberFirestoreSummary[]
> {
  try {
    const resp = await fetch(`${FIRESTORE_USERS_URL}?pageSize=100`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return [];
    const json = (await resp.json().catch(() => null)) as {
      documents?: FirestoreRestDoc[];
    } | null;
    const docs = Array.isArray(json?.documents) ? json.documents : [];
    const out: ActiveMemberFirestoreSummary[] = [];

    for (const d of docs) {
      if (!d?.fields || !d.name) continue;
      const segs = d.name.split("/");
      const rawUsername = decodeURIComponent(segs[segs.length - 1] || "")
        .trim()
        .toLowerCase();
      if (!rawUsername || rawUsername === "admin") continue;

      const decoded = decodeFirestoreFields(d.fields);
      if (decoded.deletedAt) continue;
      if (String(decoded.role || "").toLowerCase() === "admin") continue;

      const profile =
        decoded.profile && typeof decoded.profile === "object"
          ? (decoded.profile as Record<string, unknown>)
          : {};
      const displayName =
        String(profile.displayName || decoded.displayName || rawUsername).trim() || rawUsername;
      const monthlyTarget = Number(decoded.monthlyTarget) || 0;
      const records = Array.isArray(decoded.records)
        ? (decoded.records as Array<Record<string, unknown>>)
        : [];

      out.push({
        username: rawUsername,
        displayName,
        monthlyTarget,
        records,
      });
    }

    return out.sort((a, b) => a.username.localeCompare(b.username));
  } catch {
    return [];
  }
}

async function patchUserFieldsToFirestore(
  username: string,
  fieldsToPatch: Record<string, unknown>,
  expectedUpdateTime?: string
): Promise<{ ok: boolean; conflict?: boolean; error?: string }> {
  const uname = String(username || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,64}$/.test(uname)) {
    return { ok: false, error: "Tên tài khoản không hợp lệ." };
  }

  const fieldKeys = Object.keys(fieldsToPatch);
  if (fieldKeys.length === 0) return { ok: true };

  const params = new URLSearchParams();
  for (const k of fieldKeys) {
    params.append("updateMask.fieldPaths", k);
  }
  if (expectedUpdateTime) {
    params.set("currentDocument.updateTime", expectedUpdateTime);
  }

  const encodedFields: Record<string, FirestoreRestValue> = {};
  for (const [k, v] of Object.entries(fieldsToPatch)) {
    encodedFields[k] = encodeFirestoreValue(v);
  }

  const resp = await fetch(
    `${FIRESTORE_USERS_URL}/${encodeURIComponent(uname)}?${params.toString()}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ fields: encodedFields }),
      signal: AbortSignal.timeout(10000),
    }
  );

  if (resp.status === 409 || resp.status === 412) {
    return { ok: false, conflict: true, error: "Dữ liệu vừa thay đổi, đang thử lại..." };
  }
  if (!resp.ok) {
    const errText = await resp.text().catch(() => "");
    return { ok: false, error: errText || `Firestore HTTP ${resp.status}` };
  }
  invalidateProjectCache(uname);
  return { ok: true };
}

function buildServerAuditLog(
  username: string,
  displayName: string,
  category: "contract" | "payment" | "config",
  action: string,
  summary: string,
  details?: string
) {
  return {
    id: `aud_tg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    actorUsername: username,
    actorDisplayName: displayName || username,
    targetUsername: username,
    targetDisplayName: displayName || username,
    category,
    action,
    summary,
    ...(details ? { details } : {}),
  };
}

export async function updateRecordBillingOrPaymentInFirestore(params: {
  username: string;
  recordId: string;
  mode: "PAY" | "INVOICE";
  dateISO: string;
  invoiceNo?: string;
}): Promise<{
  ok: boolean;
  customerName?: string;
  amountAfterTax?: number;
  error?: string;
}> {
  const { username, recordId, mode, dateISO, invoiceNo } = params;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore(username);
    if (!loaded) {
      return { ok: false, error: "Không đọc được dữ liệu tài khoản từ Firestore." };
    }

    const records = Array.isArray(loaded.data.records)
      ? (loaded.data.records as Array<Record<string, unknown>>)
      : [];
    const idx = records.findIndex((r) => String(r?.id || "") === recordId);
    if (idx < 0) {
      return { ok: false, error: "Không tìm thấy hợp đồng này trên hệ thống." };
    }

    const target = { ...records[idx] };
    const nowIso = new Date().toISOString();
    const customerName = String(target.customerName || target.taxId || "Khách hàng");
    const targetMetrics = computeRecordMetricsServer(
      sanitizeCompactRecord(target) || (target as Partial<CompactContractRecord>),
      "ALL"
    );
    const amountAfterTax = targetMetrics.feeAfterTax;

    if (mode === "PAY") {
      target.paymentDate = dateISO;
      if (!String(target.invoiceDate || "").trim()) {
        target.invoiceDate = dateISO;
      }
      target.updatedAt = nowIso;
    } else {
      target.invoiceDate = dateISO;
      if (invoiceNo && invoiceNo.trim()) {
        target.invoiceNo = invoiceNo.trim();
      }
      target.updatedAt = nowIso;
    }

    const nextRecords = records.map((r, i) => (i === idx ? target : r));
    const prevLogs = Array.isArray(loaded.data.auditLogs)
      ? (loaded.data.auditLogs as Array<Record<string, unknown>>)
      : [];
    const displayName = String(loaded.data.displayName || username);
    const auditEntry = buildServerAuditLog(
      username,
      displayName,
      mode === "PAY" ? "payment" : "contract",
      mode === "PAY" ? "Xác nhận thu tiền qua Telegram" : "Cập nhật xuất hóa đơn qua Telegram",
      mode === "PAY"
        ? `${customerName}: Đã thu tiền ngày ${formatDateVn(dateISO)} (${formatVnd(amountAfterTax)})`
        : `${customerName}: Đã xuất HĐ ngày ${formatDateVn(dateISO)}${
            invoiceNo ? ` (Số ${invoiceNo})` : ""
          }`
    );
    const nextLogs = [auditEntry, ...prevLogs].slice(0, 120);

    const patchRes = await patchUserFieldsToFirestore(
      username,
      {
        records: nextRecords,
        auditLogs: nextLogs,
        updatedAt: nowIso,
      },
      loaded.updateTime
    );

    if (patchRes.conflict) continue;
    if (!patchRes.ok) return { ok: false, error: patchRes.error };

    return {
      ok: true,
      customerName,
      amountAfterTax,
    };
  }
  return { ok: false, error: "Xung đột cập nhật đồng thời, vui lòng thử lại." };
}

export async function upsertSavedCustomerInFirestore(
  username: string,
  profile: ExtractedCustomerProfile
): Promise<{ ok: boolean; isNew: boolean; totalCustomers: number; error?: string }> {
  const cleanName = profile.customerName.trim();
  const cleanTax = profile.taxId.trim();
  if (!cleanName && !cleanTax) {
    return { ok: false, isNew: false, totalCustomers: 0, error: "Thiếu tên khách hàng và MST/CCCD." };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore(username);
    if (!loaded) {
      return { ok: false, isNew: false, totalCustomers: 0, error: "Không đọc được Firestore." };
    }

    const list = Array.isArray(loaded.data.savedCustomers)
      ? (loaded.data.savedCustomers as Array<Record<string, unknown>>)
      : [];
    const nowIso = new Date().toISOString();

    const normTax = cleanTax.replace(/[\s-]+/g, "").toLowerCase();
    const normName = cleanName.toLowerCase();

    const existingIdx = list.findIndex((c) => {
      const cTax = String(c?.taxId || "").replace(/[\s-]+/g, "").toLowerCase();
      const cName = String(c?.customerName || "").trim().toLowerCase();
      if (normTax && cTax && normTax === cTax) return true;
      if (normName && cName && normName === cName) return true;
      return false;
    });

    const isNew = existingIdx < 0;
    const prev = existingIdx >= 0 ? list[existingIdx] : {};
    const entry: Record<string, unknown> = {
      ...prev,
      id: String(prev.id || `cust_tg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`),
      customerName: cleanName || String(prev.customerName || cleanTax),
      taxId: cleanTax || String(prev.taxId || ""),
      ...(profile.customerAddress || prev.customerAddress
        ? { customerAddress: profile.customerAddress || prev.customerAddress }
        : {}),
      ...(profile.representativeName || prev.representativeName
        ? { representativeName: profile.representativeName || prev.representativeName }
        : {}),
      ...(profile.representativeTitle || prev.representativeTitle
        ? { representativeTitle: profile.representativeTitle || prev.representativeTitle }
        : {}),
      ...(profile.representativeIdCard || prev.representativeIdCard
        ? { representativeIdCard: profile.representativeIdCard || prev.representativeIdCard }
        : {}),
      ...(profile.representativeIdDate || prev.representativeIdDate
        ? { representativeIdDate: profile.representativeIdDate || prev.representativeIdDate }
        : {}),
      ...(profile.representativeIdPlace || prev.representativeIdPlace
        ? { representativeIdPlace: profile.representativeIdPlace || prev.representativeIdPlace }
        : {}),
      ...(profile.customerPhone || prev.customerPhone
        ? { customerPhone: profile.customerPhone || prev.customerPhone }
        : {}),
      ...(profile.customerEmail || prev.customerEmail
        ? { customerEmail: profile.customerEmail || prev.customerEmail }
        : {}),
      customerCategory:
        profile.customerCategory ||
        (prev.customerCategory as ExtractedCustomerProfile["customerCategory"]) ||
        (/^\d{12}$/.test(normTax) ? "INDIVIDUAL" : "ORG"),
      ...(profile.note || prev.note ? { note: profile.note || prev.note } : {}),
      createdAt: String(prev.createdAt || nowIso),
      updatedAt: nowIso,
    };

    const nextList = isNew
      ? [entry, ...list]
      : list.map((item, i) => (i === existingIdx ? entry : item));

    const prevLogs = Array.isArray(loaded.data.auditLogs)
      ? (loaded.data.auditLogs as Array<Record<string, unknown>>)
      : [];
    const displayName = String(loaded.data.displayName || username);
    const auditEntry = buildServerAuditLog(
      username,
      displayName,
      "config",
      isNew ? "Lưu khách hàng mới từ Telegram" : "Cập nhật danh bạ KH từ Telegram",
      `${entry.customerName}${entry.taxId ? ` (${entry.taxId})` : ""}`
    );
    const nextLogs = [auditEntry, ...prevLogs].slice(0, 120);

    const patchRes = await patchUserFieldsToFirestore(
      username,
      {
        savedCustomers: nextList,
        auditLogs: nextLogs,
        updatedAt: nowIso,
      },
      loaded.updateTime
    );

    if (patchRes.conflict) continue;
    if (!patchRes.ok) {
      return { ok: false, isNew: false, totalCustomers: 0, error: patchRes.error };
    }
    return { ok: true, isNew, totalCustomers: nextList.length };
  }

  return { ok: false, isNew: false, totalCustomers: 0, error: "Xung đột cập nhật Firestore." };
}

export interface TelegramMorningDigestCloudConfig {
  enabled: boolean;
  hourVN: number;
  minuteVN: number;
  lastSentByChat: Record<string, string>;
}

export function sanitizeMorningDigestCloudConfig(
  raw?: Partial<TelegramMorningDigestCloudConfig> | null
): TelegramMorningDigestCloudConfig {
  const h = Number(raw?.hourVN);
  const m = Number(raw?.minuteVN);
  const lastSentByChat: Record<string, string> = {};
  if (raw?.lastSentByChat && typeof raw.lastSentByChat === "object") {
    for (const [k, v] of Object.entries(raw.lastSentByChat)) {
      if (/^-?\d+$/.test(k) && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
        lastSentByChat[k] = v;
      }
    }
  }
  return {
    enabled: raw?.enabled !== undefined ? Boolean(raw.enabled) : true,
    hourVN: Number.isFinite(h) && h >= 0 && h <= 23 ? Math.round(h) : 8,
    minuteVN: Number.isFinite(m) && m >= 0 && m <= 59 ? Math.round(m) : 0,
    lastSentByChat,
  };
}

export async function fetchMorningDigestConfigFromFirestore(
  username: string
): Promise<TelegramMorningDigestCloudConfig | null> {
  const loaded = await fetchFullUserDocFromFirestore(username);
  if (!loaded) return null;
  const raw =
    loaded.data.telegramMorningDigest && typeof loaded.data.telegramMorningDigest === "object"
      ? (loaded.data.telegramMorningDigest as Partial<TelegramMorningDigestCloudConfig>)
      : undefined;
  return sanitizeMorningDigestCloudConfig(raw);
}

export async function saveMorningDigestConfigToFirestore(
  username: string,
  patch: Partial<TelegramMorningDigestCloudConfig>
): Promise<TelegramMorningDigestCloudConfig | null> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore(username);
    if (!loaded) return null;
    const prevRaw =
      loaded.data.telegramMorningDigest && typeof loaded.data.telegramMorningDigest === "object"
        ? (loaded.data.telegramMorningDigest as Partial<TelegramMorningDigestCloudConfig>)
        : {};
    const merged = sanitizeMorningDigestCloudConfig({
      ...prevRaw,
      ...patch,
      lastSentByChat: {
        ...(prevRaw.lastSentByChat || {}),
        ...(patch.lastSentByChat || {}),
      },
    });
    const res = await patchUserFieldsToFirestore(
      username,
      { telegramMorningDigest: merged },
      loaded.updateTime
    );
    if (res.conflict) continue;
    if (!res.ok) return null;
    return merged;
  }
  return null;
}

export interface TelegramPairedChatCloudEntry {
  chatId: string;
  title: string;
  username?: string;
  pairedAt: string;
  ownerUsername?: string;
}

function sanitizePairedTelegramChatsList(raw: unknown): TelegramPairedChatCloudEntry[] {
  if (!Array.isArray(raw)) return [];
  const byId = new Map<string, TelegramPairedChatCloudEntry>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const chatId = String(rec.chatId || "").trim();
    if (!/^-?\d{3,24}$/.test(chatId)) continue;
    const ownerRaw = String(rec.ownerUsername || "").trim().toLowerCase();
    const ownerUsername = /^[a-z0-9._-]{1,64}$/.test(ownerRaw) ? ownerRaw : "";
    byId.set(chatId, {
      chatId,
      title: String(rec.title || `Chat ${chatId}`).trim().slice(0, 120),
      ...(String(rec.username || "").trim()
        ? { username: String(rec.username || "").trim().slice(0, 80) }
        : {}),
      pairedAt: String(rec.pairedAt || new Date().toISOString()).trim(),
      ...(ownerUsername ? { ownerUsername } : {}),
    });
  }
  return Array.from(byId.values()).slice(0, 50);
}

export async function fetchPairedTelegramChatsFromFirestore(
  extraUsernames: string[] = []
): Promise<TelegramPairedChatCloudEntry[]> {
  const targets = Array.from(
    new Set(
      ["admin", ...extraUsernames]
        .map((u) => String(u || "").trim().toLowerCase())
        .filter((u) => /^[a-z0-9._-]{1,64}$/.test(u))
    )
  );
  const merged = new Map<string, TelegramPairedChatCloudEntry>();
  for (const uname of targets) {
    const loaded = await fetchFullUserDocFromFirestore(uname).catch(() => null);
    if (!loaded) continue;
    const list = sanitizePairedTelegramChatsList(loaded.data.pairedTelegramChats);
    for (const chat of list) {
      if (!merged.has(chat.chatId)) {
        merged.set(chat.chatId, chat);
      } else {
        const existing = merged.get(chat.chatId)!;
        if (!existing.ownerUsername && chat.ownerUsername) {
          merged.set(chat.chatId, { ...existing, ownerUsername: chat.ownerUsername });
        }
      }
    }
  }
  return Array.from(merged.values()).slice(0, 50);
}

export async function savePairedTelegramChatsToFirestore(
  chats: TelegramPairedChatCloudEntry[],
  username = "admin"
): Promise<boolean> {
  const cleanUser = String(username || "admin").trim().toLowerCase();
  const normalized = sanitizePairedTelegramChatsList(chats);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore(cleanUser).catch(() => null);
    if (!loaded) return false;
    const res = await patchUserFieldsToFirestore(
      cleanUser,
      { pairedTelegramChats: normalized },
      loaded.updateTime
    );
    if (res.conflict) continue;
    return res.ok;
  }
  return false;
}

export const MORNING_DIGEST_WINDOW_MINUTES = 240;

export async function claimMorningDigestSlotInFirestore(params: {
  username: string;
  chatId: string;
  todayISO: string;
  dayOfWeek: number;
  timeVN: string;
  fallbackConfig?: Partial<TelegramMorningDigestCloudConfig>;
}): Promise<{
  claimed: boolean;
  config: TelegramMorningDigestCloudConfig;
  reason: string;
}> {
  const { username, chatId, todayISO, dayOfWeek, timeVN, fallbackConfig } = params;
  const fallback = sanitizeMorningDigestCloudConfig(fallbackConfig);

  // Chỉ chạy Thứ 2 đến Thứ 6 (dayOfWeek: 1..5; nghỉ Thứ 7 = 6 và Chủ nhật = 0)
  if (dayOfWeek < 1 || dayOfWeek > 5) {
    return { claimed: false, config: fallback, reason: "weekend_skipped" };
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore(username);
    if (!loaded) {
      return { claimed: false, config: fallback, reason: "firestore_unavailable" };
    }

    const remoteRaw =
      loaded.data.telegramMorningDigest && typeof loaded.data.telegramMorningDigest === "object"
        ? (loaded.data.telegramMorningDigest as Partial<TelegramMorningDigestCloudConfig>)
        : fallback;
    const remoteCfg = sanitizeMorningDigestCloudConfig(remoteRaw);

    if (!remoteCfg.enabled) {
      return { claimed: false, config: remoteCfg, reason: "disabled" };
    }

    const [hStr, mStr] = timeVN.split(":");
    const nowMinutes = (Number(hStr) || 0) * 60 + (Number(mStr) || 0);
    const targetMinutes = remoteCfg.hourVN * 60 + remoteCfg.minuteVN;
    const windowEndMinutes = Math.min(24 * 60, targetMinutes + MORNING_DIGEST_WINDOW_MINUTES);
    if (nowMinutes < targetMinutes || nowMinutes >= windowEndMinutes) {
      return { claimed: false, config: remoteCfg, reason: "outside_window" };
    }

    if (remoteCfg.lastSentByChat[chatId] === todayISO) {
      return { claimed: false, config: remoteCfg, reason: "already_sent_today" };
    }

    const nextCfg = sanitizeMorningDigestCloudConfig({
      ...remoteCfg,
      lastSentByChat: {
        ...remoteCfg.lastSentByChat,
        [chatId]: todayISO,
      },
    });

    const patchRes = await patchUserFieldsToFirestore(
      username,
      { telegramMorningDigest: nextCfg },
      loaded.updateTime
    );
    if (patchRes.conflict) {
      continue;
    }
    if (!patchRes.ok) {
      return { claimed: false, config: remoteCfg, reason: "firestore_patch_failed" };
    }
    return { claimed: true, config: nextCfg, reason: "claimed" };
  }

  return { claimed: false, config: fallback, reason: "conflict_lost" };
}

export async function releaseMorningDigestSlotInFirestore(params: {
  username: string;
  chatId: string;
  todayISO: string;
}): Promise<boolean> {
  const { username, chatId, todayISO } = params;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore(username).catch(() => null);
    if (!loaded) return false;
    const remoteRaw =
      loaded.data.telegramMorningDigest && typeof loaded.data.telegramMorningDigest === "object"
        ? (loaded.data.telegramMorningDigest as Partial<TelegramMorningDigestCloudConfig>)
        : {};
    const remoteCfg = sanitizeMorningDigestCloudConfig(remoteRaw);
    if (remoteCfg.lastSentByChat[chatId] !== todayISO) return true;
    const nextLastSent = { ...remoteCfg.lastSentByChat };
    delete nextLastSent[chatId];
    const nextCfg = sanitizeMorningDigestCloudConfig({
      ...remoteCfg,
      lastSentByChat: nextLastSent,
    });
    const res = await patchUserFieldsToFirestore(
      username,
      { telegramMorningDigest: nextCfg },
      loaded.updateTime
    );
    if (res.conflict) continue;
    return res.ok;
  }
  return false;
}

export interface TelegramPollLockState {
  nextOffset: number;
  recentUpdateIds: number[];
  recentMsgKeys: string[];
  updatedAt: string;
}

function sanitizeTelegramPollLock(raw: unknown): TelegramPollLockState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const nextOffset = Math.max(0, Math.floor(Number(obj.nextOffset) || 0));
  const recentUpdateIds = Array.isArray(obj.recentUpdateIds)
    ? Array.from(
        new Set(
          obj.recentUpdateIds
            .map((x) => Math.floor(Number(x) || 0))
            .filter((n) => n > 0)
        )
      ).slice(-120)
    : [];
  const recentMsgKeys = Array.isArray(obj.recentMsgKeys)
    ? Array.from(
        new Set(
          obj.recentMsgKeys
            .map((x) => String(x || "").trim())
            .filter(Boolean)
        )
      ).slice(-120)
    : [];
  return {
    nextOffset,
    recentUpdateIds,
    recentMsgKeys,
    updatedAt: String(obj.updatedAt || ""),
  };
}

export async function fetchTelegramPollOffsetFromFirestore(): Promise<number> {
  const loaded = await fetchFullUserDocFromFirestore("admin").catch(() => null);
  if (!loaded) return 0;
  return sanitizeTelegramPollLock(loaded.data.telegramPollLock).nextOffset;
}

export async function claimTelegramUpdateInFirestore(params: {
  updateId: number;
  dedupKey?: string;
}): Promise<{ claimed: boolean; nextOffset: number; reason: string }> {
  const { updateId, dedupKey = "" } = params;
  const cleanKey = String(dedupKey || "").trim();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore("admin").catch(() => null);
    if (!loaded) {
      return { claimed: true, nextOffset: updateId + 1, reason: "firestore_unavailable" };
    }

    const lock = sanitizeTelegramPollLock(loaded.data.telegramPollLock);
    if (lock.recentUpdateIds.includes(updateId)) {
      return { claimed: false, nextOffset: lock.nextOffset, reason: "duplicate_update_id" };
    }
    if (cleanKey && lock.recentMsgKeys.includes(cleanKey)) {
      return { claimed: false, nextOffset: lock.nextOffset, reason: "duplicate_msg_key" };
    }

    const nextUpdateIds = [...lock.recentUpdateIds, updateId].slice(-120);
    const nextMsgKeys = cleanKey
      ? [...lock.recentMsgKeys, cleanKey].slice(-120)
      : lock.recentMsgKeys;
    const nextOffset = Math.max(lock.nextOffset, updateId + 1);
    const nextLock: TelegramPollLockState = {
      nextOffset,
      recentUpdateIds: nextUpdateIds,
      recentMsgKeys: nextMsgKeys,
      updatedAt: new Date().toISOString(),
    };

    const patchRes = await patchUserFieldsToFirestore(
      "admin",
      { telegramPollLock: nextLock },
      loaded.updateTime
    );
    if (patchRes.conflict) {
      await new Promise((r) => setTimeout(r, 40 + attempt * 35));
      continue;
    }
    if (!patchRes.ok) {
      return { claimed: true, nextOffset, reason: "firestore_patch_failed" };
    }
    return { claimed: true, nextOffset, reason: "claimed" };
  }

  return { claimed: false, nextOffset: updateId + 1, reason: "conflict_lost" };
}

export async function claimPeriodicReportSlotInFirestore(params: {
  mode: "weekly" | "monthly";
  periodKey: string;
}): Promise<{ claimed: boolean; reason: string }> {
  const { mode, periodKey } = params;
  const fieldKey = mode === "weekly" ? "lastWeeklySentKey" : "lastMonthlySentKey";

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore("admin").catch(() => null);
    if (!loaded) return { claimed: true, reason: "firestore_unavailable" };

    const raw =
      loaded.data.telegramPeriodicReport && typeof loaded.data.telegramPeriodicReport === "object"
        ? (loaded.data.telegramPeriodicReport as Record<string, unknown>)
        : {};
    if (String(raw[fieldKey] || "").trim() === periodKey) {
      return { claimed: false, reason: "already_sent" };
    }
    const nextVal = {
      ...raw,
      [fieldKey]: periodKey,
      updatedAt: new Date().toISOString(),
    };
    const patchRes = await patchUserFieldsToFirestore(
      "admin",
      { telegramPeriodicReport: nextVal },
      loaded.updateTime
    );
    if (patchRes.conflict) continue;
    if (!patchRes.ok) return { claimed: true, reason: "firestore_patch_failed" };
    return { claimed: true, reason: "claimed" };
  }
  return { claimed: false, reason: "conflict_lost" };
}

export async function fetchCustomPresetsFromFirestore(): Promise<unknown[] | null> {
  const loaded = await fetchFullUserDocFromFirestore("admin").catch(() => null);
  if (!loaded) return null;
  return Array.isArray(loaded.data.telegramCustomPresets)
    ? loaded.data.telegramCustomPresets
    : null;
}

export async function saveCustomPresetsToFirestore(presets: unknown[]): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const loaded = await fetchFullUserDocFromFirestore("admin").catch(() => null);
    if (!loaded) return false;
    const patchRes = await patchUserFieldsToFirestore(
      "admin",
      { telegramCustomPresets: presets },
      loaded.updateTime
    );
    if (patchRes.conflict) continue;
    return patchRes.ok;
  }
  return false;
}


export async function fetchUserQuotesFromFirestore(
  username: string
): Promise<QuotePackageSummaryItem[]> {
  const uname = String(username || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,64}$/.test(uname)) return [];
  try {
    const resp = await fetch(
      `${FIRESTORE_USERS_URL}/${encodeURIComponent(uname)}/quotes?pageSize=30`,
      { method: "GET", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(7000) }
    );
    if (!resp.ok) return [];
    const json = (await resp.json().catch(() => null)) as {
      documents?: FirestoreRestDoc[];
    } | null;
    const docs = Array.isArray(json?.documents) ? json!.documents : [];
    const out: QuotePackageSummaryItem[] = [];
    for (const d of docs) {
      const dec = decodeFirestoreFields(d.fields);
      const quoteName = String(dec.name || "").trim();
      const quoteSvc = String(dec.serviceName || "ALL").trim();
      const pkgs = Array.isArray(dec.packages) ? dec.packages : [];
      for (const rawPkg of pkgs) {
        if (!rawPkg || typeof rawPkg !== "object") continue;
        const p = rawPkg as Record<string, unknown>;
        const pkgName = String(p.packageName || "").trim();
        if (!pkgName) continue;
        const svc =
          String(p.serviceName || "").trim() && String(p.serviceName) !== "ALL"
            ? String(p.serviceName).trim()
            : quoteSvc !== "ALL"
              ? quoteSvc
              : "";
        out.push({
          quoteName,
          serviceName: svc,
          packageName: pkgName,
          cycleMonths: Math.max(0, Math.round(Number(p.cycleMonths) || 0)),
          feePreTax: Math.max(0, Math.round(Number(p.feePreTax) || 0)),
          equipmentFee: Math.max(0, Math.round(Number(p.equipmentFee) || 0)),
          equipmentQty: Math.max(0, Math.round(Number(p.equipmentQty) || 0)),
          ...(p.note ? { note: String(p.note).trim() } : {}),
        });
      }
    }
    return out;
  } catch {
    return [];
  }
}

export async function fetchUserWordTemplatesFromFirestore(
  username: string
): Promise<WordTemplateDocServer[]> {
  const uname = String(username || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,64}$/.test(uname)) return [];
  try {
    const resp = await fetch(
      `${FIRESTORE_USERS_URL}/${encodeURIComponent(uname)}/wordTemplates?pageSize=30`,
      { method: "GET", headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000) }
    );
    if (!resp.ok) return [];
    const json = (await resp.json().catch(() => null)) as {
      documents?: FirestoreRestDoc[];
    } | null;
    const docs = Array.isArray(json?.documents) ? json!.documents : [];
    const out: WordTemplateDocServer[] = [];
    for (const d of docs) {
      const dec = decodeFirestoreFields(d.fields);
      if (!dec.binaryBase64) continue;
      out.push({
        id: String(dec.id || ""),
        name: String(dec.name || "Mẫu Word"),
        serviceName: String(dec.serviceName || "ALL"),
        docKind: String(dec.docKind || "CONTRACT"),
        delimiterMode:
          dec.delimiterMode === "double"
            ? "double"
            : dec.delimiterMode === "none"
              ? "none"
              : "single",
        isDefault: Boolean(dec.isDefault),
        binaryBase64: String(dec.binaryBase64),
        updatedAt: String(dec.updatedAt || ""),
      });
    }
    return out;
  } catch {
    return [];
  }
}

// ==================== FEATURE 1: WORD (.DOCX) CONTRACT GENERATION ====================

function buildGeneratedDocxFileNameServer(dateISO: string, customerName: string): string {
  const nowInfo = getVietnamNowInfo();
  const target = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO : nowInfo.todayISO;
  const [yyyy, mm, dd] = target.split("-");
  const cleanCust = String(customerName || "")
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
  return `${yyyy.slice(-2)}${dd}${mm}- ${cleanCust || "Hop dong VNPT"}.docx`;
}

function sanitizeVietQrTextServer(input: string, maxLen = 50): string {
  if (!input) return "";
  return String(input)
    .replace(/Đ/g, "D")
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s/._-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function chooseBestWordTemplate(
  templates: WordTemplateDocServer[],
  services: string[],
  packageName: string
): WordTemplateDocServer | null {
  const contractTpls = templates.filter(
    (t) => (t.docKind || "CONTRACT").toUpperCase() === "CONTRACT" && t.binaryBase64
  );
  if (contractTpls.length === 0) return null;

  const svcNeedles = [...services, packageName]
    .map((s) => normalizeTextLoose(s))
    .filter(Boolean);

  const scored = contractTpls.map((tpl) => {
    const tSvc = normalizeTextLoose(tpl.serviceName);
    const tName = normalizeTextLoose(tpl.name);
    let score = tpl.isDefault ? 10 : 0;
    if (tSvc === "all") {
      score += 5;
    } else {
      for (const n of svcNeedles) {
        if (n === tSvc) score += 100;
        else if (n.includes(tSvc) || tSvc.includes(n)) score += 60;
        else if (tName.includes(n) || n.includes(tName)) score += 35;
      }
      if (svcNeedles.some((x) => x.includes("invoice") || x.includes("hoa don")) && (tSvc.includes("inv") || tName.includes("inv"))) {
        score += 55;
      }
      if (svcNeedles.some((x) => x.includes("smartca")) && (tSvc.includes("smartca") || tName.includes("smartca"))) {
        score += 75;
      } else if (svcNeedles.some((x) => x.includes("vnpt-ca") || x.includes("cks") || x.includes("chu ky so")) && (tSvc.includes("ca") || tName.includes("ca"))) {
        score += 45;
      }
    }
    return { tpl, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].score > 0 ? scored[0].tpl : contractTpls[0];
}

function computeExpiryVn(contractDateISO: string, cycleMonths: number): string {
  if (!contractDateISO || cycleMonths <= 0) return "";
  const parts = contractDateISO.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
  const d = new Date(Date.UTC(parts[0], parts[1] - 1 + cycleMonths, parts[2]));
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${d.getUTCFullYear()}`;
}

function buildMergePayloadServer(
  draft: TelegramContractDraftInput,
  profile: FullUserProfileServer,
  username: string
): Record<string, unknown> {
  const nowInfo = getVietnamNowInfo();
  const docDate = draft.contractDate || nowInfo.todayISO;
  const parts = docDate.split("-");
  const day = parts[2] || nowInfo.todayISO.slice(8, 10);
  const month = parts[1] || nowInfo.todayISO.slice(5, 7);
  const year = parts[0] || nowInfo.todayISO.slice(0, 4);
  const dateVN = formatDateVn(docDate);
  const datePhrase = `ngày ${day} tháng ${month} năm ${year}`;

  const feePreTax = Math.max(0, Math.round(Number(draft.feePreTax) || 0));
  const equipFeePreTax = Math.max(0, Math.round(Number(draft.equipmentFee) || 0));
  const equipQty = Math.max(0, Math.round(Number(draft.equipmentQty) || 0));
  const svcQty = Math.max(1, Math.round(Number(draft.serviceQty) || 1));
  const serviceVat = Math.round(feePreTax * 0.08);
  const equipVat = Math.round(equipFeePreTax * 0.08);
  const serviceAfterTax = feePreTax + serviceVat;
  const equipAfterTax = equipFeePreTax + equipVat;
  const totalPreTax = feePreTax + equipFeePreTax;
  const totalVat = serviceVat + equipVat;
  const feeAfterTax = serviceAfterTax + equipAfterTax;

  const serviceText =
    draft.services.length > 0 ? draft.services.join(", ") : draft.serviceName || "Dịch vụ VNPT";
  const cycleNum = Math.max(0, Math.round(Number(draft.cycleMonths) || 0));
  const cycleText = cycleNum > 0 ? `${cycleNum} tháng` : "Theo gói cước";
  const svcUnitPreTax = Math.round(feePreTax / svcQty);
  const equipUnitPreTax = equipFeePreTax > 0 ? Math.round(equipFeePreTax / (equipQty || 1)) : 0;

  const dsHangMuc: Array<Record<string, unknown>> = [
    {
      stt: 1,
      ten: draft.packageName ? `${serviceText} (${draft.packageName})` : serviceText,
      dvt: cycleNum > 0 ? `${cycleNum} tháng` : "Gói",
      so_luong: svcQty,
      don_gia: formatNumberNoUnit(svcUnitPreTax),
      thanh_tien: formatNumberNoUnit(feePreTax),
      tien_vat: formatNumberNoUnit(serviceVat),
      cong: formatNumberNoUnit(serviceAfterTax),
      ghi_chu: draft.paymentCode || "",
    },
  ];
  if (equipFeePreTax > 0 || equipQty > 0) {
    dsHangMuc.push({
      stt: 2,
      ten: "Thiết bị / USB Token đi kèm",
      dvt: "Cái",
      so_luong: equipQty || 1,
      don_gia: formatNumberNoUnit(equipUnitPreTax),
      thanh_tien: formatNumberNoUnit(equipFeePreTax),
      tien_vat: formatNumberNoUnit(equipVat),
      cong: formatNumberNoUnit(equipAfterTax),
      ghi_chu: "",
    });
  }

  const creatorName = profile.displayName || username || "Chuyên viên Kinh doanh VNPT";
  const sideBRep = profile.approverName?.trim() || creatorName;
  const sideBTitle =
    profile.approverJobTitle?.trim() || profile.jobTitle?.trim() || "Đại diện được ủy quyền";
  const unitHeader = normalizeUnitHeaderServer(profile.unitHeader);
  const transferRef = sanitizeVietQrTextServer(
    `${draft.paymentCode || draft.subscriberCode || draft.taxId || "VNPT"} ${
      draft.invoiceNo ? `HD ${draft.invoiceNo}` : ""
    }`,
    50
  );
  const moneyWords = numberToVietnameseCurrencyWordsServer(feeAfterTax);
  const customerNameRaw = (draft.customerName || "").trim();
  const taxIdClean = (draft.taxId || "").trim();
  const category =
    draft.customerCategory || (/^\d{12}$/.test(taxIdClean) ? "INDIVIDUAL" : "ORG");
  const regType = draft.registrationType || "NEW";
  const isSmartCa = `${serviceText} ${draft.packageName}`.toLowerCase().includes("smartca");
  const pkgLower = (draft.packageName || "").toLowerCase();
  const box = (checked: boolean) => (checked ? "☑" : "☐");

  const docNumber =
    draft.contractNumber ||
    `${year.slice(-2)}${month}${day}-VNPT/${sanitizeVietQrTextServer(taxIdClean || "HD", 12)}`;

  const handoverName = (draft.handoverContactName || draft.representativeName || "").trim();
  const handoverTitle = (draft.handoverContactTitle || draft.representativeTitle || "").trim();
  const handoverIdCard = (draft.handoverContactIdCard || draft.representativeIdCard || "").trim();
  const handoverIdDate = (draft.handoverContactIdDate || draft.representativeIdDate || "").trim();
  const handoverPhone = (draft.handoverContactPhone || draft.phone || "").trim();
  const handoverEmail = (draft.handoverContactEmail || draft.email || "").trim();

  const bm02Row = {
    ho_ten: handoverName || customerNameRaw,
    dia_chi: draft.customerAddress || "",
    chuc_vu: handoverTitle || (category === "INDIVIDUAL" ? "Cá nhân" : ""),
    cccd: handoverIdCard || taxIdClean,
    quoc_tich: "Việt Nam",
    ngay_cap: handoverIdDate,
    noi_cap: draft.representativeIdPlace || "",
    sdt: handoverPhone,
    email: handoverEmail,
  };

  return {
    ten_khach_hang: customerNameRaw,
    ten_khach_hang_hoa: customerNameRaw.toUpperCase(),
    khach_hang: customerNameRaw,
    mst: taxIdClean,
    ma_so_thue: taxIdClean,
    cccd: draft.representativeIdCard || taxIdClean,
    mst_cccd: taxIdClean,
    dia_chi: draft.customerAddress || "",
    dia_chi_kh: draft.customerAddress || "",
    nguoi_dai_dien: draft.representativeName || "",
    dai_dien_a: draft.representativeName || "",
    chuc_vu: draft.representativeTitle || "",
    chuc_vu_a: draft.representativeTitle || "",
    cccd_dai_dien: draft.representativeIdCard || "",
    so_cccd_dai_dien: draft.representativeIdCard || "",
    ngay_cap_cccd: draft.representativeIdDate || "",
    ngay_cap: draft.representativeIdDate || "",
    noi_cap_cccd: draft.representativeIdPlace || "",
    noi_cap: draft.representativeIdPlace || "",
    sdt_kh: draft.phone || "",
    dien_thoai_kh: draft.phone || "",
    sdt_a: draft.phone || "",
    email_kh: draft.email || "",
    email_a: draft.email || "",
    ten_dau_moi: handoverName,
    chuc_vu_dau_moi: handoverTitle,
    cccd_dau_moi: handoverIdCard,
    so_cccd_dau_moi: handoverIdCard,
    ngay_cap_cccd_dau_moi: handoverIdDate,
    sdt_dau_moi: handoverPhone,
    email_dau_moi: handoverEmail,

    tick_to_chuc: box(category === "ORG"),
    tick_ca_nhan_tc: box(category === "INDIVIDUAL_IN_ORG"),
    tick_ca_nhan: box(category === "INDIVIDUAL"),
    tick_cap_moi: box(regType === "NEW"),
    tick_gia_han: box(regType === "RENEW"),
    tick_1_nam: box(cycleNum === 12),
    tick_2_nam: box(cycleNum === 24),
    tick_3_nam: box(cycleNum === 36),
    tick_thang_khac: box(cycleNum > 0 && cycleNum !== 12 && cycleNum !== 24 && cycleNum !== 36),
    so_thang_khac:
      cycleNum > 0 && cycleNum !== 12 && cycleNum !== 24 && cycleNum !== 36
        ? String(cycleNum)
        : "......",
    tick_vnpt_ca: box(!isSmartCa),
    tick_smartca: box(isSmartCa),
    tick_vnpt_tao_khoa: box(!isSmartCa),
    tick_kh_tu_tao: box(false),
    tick_smartca_cb: box(isSmartCa && pkgLower.includes("cơ bản")),
    tick_smartca_nc: box(isSmartCa && pkgLower.includes("nâng cao")),
    tick_smartca_tc_cb: box(isSmartCa && category !== "INDIVIDUAL" && pkgLower.includes("cơ bản")),
    tick_smartca_tc_nc: box(isSmartCa && category !== "INDIVIDUAL" && pkgLower.includes("nâng cao")),
    tick_smartca_cn_cb: box(isSmartCa && category === "INDIVIDUAL" && pkgLower.includes("cơ bản")),
    tick_smartca_cn_nc: box(isSmartCa && category === "INDIVIDUAL" && pkgLower.includes("nâng cao")),
    tick_smartca_1lan: box(
      isSmartCa && (pkgLower.includes("1 lần") || pkgLower.includes("01 lần"))
    ),

    cts_ho_ten: bm02Row.ho_ten,
    cts_dia_chi: bm02Row.dia_chi,
    cts_chuc_vu: bm02Row.chuc_vu,
    cts_cccd: bm02Row.cccd,
    cts_quoc_tich: bm02Row.quoc_tich,
    cts_ngay_cap: bm02Row.ngay_cap,
    cts_noi_cap: bm02Row.noi_cap,
    cts_sdt: bm02Row.sdt,
    cts_email: bm02Row.email,
    ds_ca_nhan_cts: [bm02Row],

    so_hop_dong: docNumber,
    so_van_ban: docNumber,
    ngay_lap: dateVN,
    ngay: day,
    thang: month,
    nam: year,
    dia_danh: "",
    ngay_thang_nam: datePhrase,
    dich_vu: serviceText,
    goi_cuoc: draft.packageName || "",
    ma_thue_bao: draft.subscriberCode || "",
    ma_thanh_toan: draft.paymentCode || "",
    chu_ky: cycleText,
    so_thang: cycleNum,
    so_luong_dv: svcQty,
    so_luong: svcQty,
    don_gia_dv: formatVnd(svcUnitPreTax),
    don_gia_dv_so: formatNumberNoUnit(svcUnitPreTax),
    don_gia: formatNumberNoUnit(svcUnitPreTax),
    ngay_het_han: computeExpiryVn(docDate, cycleNum),
    han_su_dung: computeExpiryVn(docDate, cycleNum),
    ghi_chu: draft.note || "",
    ghi_chu_hd: draft.note || "",

    tien_truoc_thue: formatVnd(feePreTax),
    tien_truoc_thue_so: formatNumberNoUnit(feePreTax),
    phi_dv: formatVnd(feePreTax),
    phi_dich_vu: formatVnd(feePreTax),
    phi_thiet_bi: equipFeePreTax > 0 ? formatVnd(equipFeePreTax) : "",
    phi_thiet_bi_so: equipFeePreTax > 0 ? formatNumberNoUnit(equipFeePreTax) : "",
    don_gia_tb_so: equipFeePreTax > 0 ? formatNumberNoUnit(equipUnitPreTax) : "",
    so_luong_thiet_bi: equipQty > 0 ? equipQty : "",
    tien_vat_dv: formatVnd(serviceVat),
    tien_vat_dv_so: formatNumberNoUnit(serviceVat),
    tong_dv_sau_thue: formatVnd(serviceAfterTax),
    tong_dv_sau_thue_so: formatNumberNoUnit(serviceAfterTax),
    tien_vat_tb: equipFeePreTax > 0 ? formatVnd(equipVat) : "",
    tien_vat_tb_so: equipFeePreTax > 0 ? formatNumberNoUnit(equipVat) : "",
    tong_tb_sau_thue: equipFeePreTax > 0 ? formatVnd(equipAfterTax) : "",
    tong_tb_sau_thue_so: equipFeePreTax > 0 ? formatNumberNoUnit(equipAfterTax) : "",
    tong_truoc_thue: formatVnd(totalPreTax),
    tong_truoc_thue_so: formatNumberNoUnit(totalPreTax),
    tien_vat: formatVnd(totalVat),
    tien_vat_so: formatNumberNoUnit(totalVat),
    vat: formatVnd(totalVat),
    thue_vat: formatVnd(totalVat),
    tong_sau_thue: formatVnd(feeAfterTax),
    tong_sau_thue_so: formatNumberNoUnit(feeAfterTax),
    tong_tien: formatVnd(feeAfterTax),
    thanh_tien: formatVnd(feeAfterTax),
    tien_bang_chu: moneyWords,
    bang_chu: moneyWords,
    so_hoa_don: draft.invoiceNo || "",
    ngay_hoa_don: draft.invoiceDate ? formatDateVn(draft.invoiceDate) : "",
    ngay_thanh_toan: draft.paymentDate ? formatDateVn(draft.paymentDate) : "",
    noi_dung_ck: transferRef,
    stk_vnpt: SHB_BANK_QR_CONFIG.accountNo,
    ngan_hang_vnpt: SHB_BANK_QR_CONFIG.bankName,
    chu_tk_vnpt: SHB_BANK_QR_CONFIG.accountName,
    ds_hang_muc: dsHangMuc,
    hang_muc: dsHangMuc,

    don_vi: unitHeader,
    noi_lam_viec: profile.workplace || "",
    nguoi_lap: creatorName,
    ten_nv: creatorName,
    ma_nv: profile.employeeCode || "",
    chuc_danh_nv: profile.jobTitle || "Chuyên viên Kinh doanh",
    sdt_nv: profile.phoneNumber || "",
    nguoi_ky_b: sideBRep,
    dai_dien_b: sideBRep,
    chuc_vu_ky_b: sideBTitle,
    chuc_vu_b: sideBTitle,
  };
}

async function generateFallbackContractDocxBuffer(
  draft: TelegramContractDraftInput,
  mergeData: Record<string, unknown>
): Promise<Buffer> {
  const mkRun = (text: string, opts?: { bold?: boolean; italics?: boolean; size?: number; color?: string }) =>
    new TextRun({
      text,
      font: "Times New Roman",
      size: opts?.size ?? 25,
      bold: opts?.bold,
      italics: opts?.italics,
      color: opts?.color ?? "0F172A",
    });

  const mkPara = (runs: TextRun | TextRun[], center = false, after = 70) =>
    new Paragraph({
      alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
      spacing: { after, line: 276 },
      children: Array.isArray(runs) ? runs : [runs],
    });

  const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: "64748B" };
  const borders = { top: cellBorder, bottom: cellBorder, left: cellBorder, right: cellBorder };
  const rows = [
    new TableRow({
      tableHeader: true,
      children: ["Nội dung dịch vụ", "Chu kỳ", "Trước thuế", "VAT 8%", "Thành tiền"].map(
        (title, idx) =>
          new TableCell({
            borders,
            shading: { type: ShadingType.CLEAR, color: "auto", fill: "E2E8F0" },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            children: [
              mkPara(mkRun(title, { bold: true, size: 22 }), idx >= 1 && idx <= 1, 0),
            ],
          })
      ),
    }),
    new TableRow({
      children: [
        new TableCell({
          borders,
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [
            mkPara(
              mkRun(
                `${String(mergeData.dich_vu)}${
                  draft.packageName ? ` (${draft.packageName})` : ""
                }`,
                { bold: true, size: 22 }
              ),
              false,
              0
            ),
          ],
        }),
        new TableCell({
          borders,
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [mkPara(mkRun(String(mergeData.chu_ky), { size: 22 }), true, 0)],
        }),
        new TableCell({
          borders,
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [mkPara(mkRun(String(mergeData.tong_truoc_thue), { size: 22 }), false, 0)],
        }),
        new TableCell({
          borders,
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [mkPara(mkRun(String(mergeData.tien_vat), { size: 22 }), false, 0)],
        }),
        new TableCell({
          borders,
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          children: [
            mkPara(
              mkRun(String(mergeData.tong_sau_thue), { bold: true, size: 22, color: "005AAB" }),
              false,
              0
            ),
          ],
        }),
      ],
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, bottom: 1134, left: 1417, right: 1134 },
          },
        },
        children: [
          mkPara(mkRun(String(mergeData.don_vi), { bold: true, size: 23, color: "005AAB" }), true, 30),
          mkPara(mkRun("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", { bold: true, size: 23 }), true, 30),
          mkPara(mkRun("Độc lập - Tự do - Hạnh phúc", { bold: true, size: 23 }), true, 120),
          mkPara(
            mkRun("HỢP ĐỒNG CUNG CẤP DỊCH VỤ VIỄN THÔNG - CNTT VNPT", {
              bold: true,
              size: 28,
            }),
            true,
            40
          ),
          mkPara(
            mkRun(`Số: ${String(mergeData.so_hop_dong)}  •  ${String(mergeData.ngay_thang_nam)}`, {
              italics: true,
              size: 23,
            }),
            true,
            140
          ),
          mkPara(mkRun("BÊN A (KHÁCH HÀNG):", { bold: true, size: 25, color: "005AAB" }), false, 50),
          mkPara(mkRun(`• Tên đơn vị / KH: ${String(mergeData.ten_khach_hang_hoa)}`, { bold: true })),
          mkPara(mkRun(`• Mã số thuế / CCCD: ${String(mergeData.mst)}`)),
          mkPara(mkRun(`• Địa chỉ: ${String(mergeData.dia_chi) || "......................................"}`)),
          mkPara(
            mkRun(
              `• Đại diện: ${String(mergeData.nguoi_dai_dien) || "........................"} — Chức vụ: ${
                String(mergeData.chuc_vu) || "............"
              }`
            )
          ),
          mkPara(
            mkRun(
              `• Điện thoại / Email: ${
                [mergeData.sdt_kh, mergeData.email_kh].filter(Boolean).join(" • ") || "...................."
              }`
            ),
            false,
            100
          ),
          mkPara(mkRun("BÊN B (VNPT):", { bold: true, size: 25, color: "005AAB" }), false, 50),
          mkPara(mkRun(`• Đơn vị: ${String(mergeData.don_vi)}`, { bold: true })),
          mkPara(
            mkRun(
              `• Chuyên viên phụ trách: ${String(mergeData.nguoi_lap)}${
                mergeData.sdt_nv ? ` — ĐT: ${String(mergeData.sdt_nv)}` : ""
              }`
            )
          ),
          mkPara(
            mkRun(
              `• Tài khoản thanh toán: ${SHB_BANK_QR_CONFIG.accountNo} (${SHB_BANK_QR_CONFIG.bankName} - ${SHB_BANK_QR_CONFIG.accountName})`
            ),
            false,
            120
          ),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            layout: TableLayoutType.FIXED,
            rows,
          }),
          mkPara(
            [
              mkRun("Số tiền bằng chữ: ", { bold: true, size: 24 }),
              mkRun(String(mergeData.tien_bang_chu), { bold: true, italics: true, size: 24 }),
            ],
            false,
            140
          ),
          mkPara(
            mkRun(
              "Hai bên cam kết thực hiện đúng các điều khoản cung cấp, nghiệm thu và thanh toán dịch vụ theo quy định pháp luật hiện hành."
            ),
            false,
            240
          ),
          mkPara(
            mkRun("ĐẠI DIỆN BÊN A                                                  ĐẠI DIỆN BÊN B", {
              bold: true,
              size: 24,
            }),
            true,
            0
          ),
        ],
      },
    ],
  });
  return Packer.toBuffer(doc);
}

export async function generateTelegramContractDocx(params: {
  ownerUsername: string;
  draft: TelegramContractDraftInput;
}): Promise<{ buffer: Buffer; fileName: string; templateName: string }> {
  const { ownerUsername, draft } = params;
  const [userDoc, templates] = await Promise.all([
    fetchFullUserDocFromFirestore(ownerUsername),
    fetchUserWordTemplatesFromFirestore(ownerUsername),
  ]);

  const profile: FullUserProfileServer = userDoc
    ? {
        displayName: String(userDoc.data.displayName || ownerUsername),
        employeeCode: String(userDoc.data.employeeCode || ""),
        phoneNumber: String(userDoc.data.phoneNumber || ""),
        jobTitle: String(userDoc.data.jobTitle || ""),
        workplace: String(userDoc.data.workplace || ""),
        unitHeader: String(userDoc.data.unitHeader || ""),
        approverTitle: String(userDoc.data.approverTitle || ""),
        approverJobTitle: String(userDoc.data.approverJobTitle || ""),
        approverName: String(userDoc.data.approverName || ""),
      }
    : { displayName: ownerUsername };

  const mergeData = buildMergePayloadServer(draft, profile, ownerUsername);
  const fileName = buildGeneratedDocxFileNameServer(
    draft.contractDate || getVietnamNowInfo().todayISO,
    draft.customerName || draft.taxId
  );

  const chosenTpl = chooseBestWordTemplate(templates, draft.services, draft.packageName);
  if (chosenTpl?.binaryBase64) {
    try {
      const tplBuf = Buffer.from(chosenTpl.binaryBase64, "base64");
      const zip = new PizZip(tplBuf);
      if (chosenTpl.delimiterMode === "none") {
        const outBuf = zip.generate({ type: "nodebuffer" }) as Buffer;
        return { buffer: outBuf, fileName, templateName: chosenTpl.name };
      }
      const doc = new Docxtemplater(zip, {
        paragraphLoop: true,
        linebreaks: true,
        delimiters:
          chosenTpl.delimiterMode === "double"
            ? { start: "{{", end: "}}" }
            : { start: "{", end: "}" },
        nullGetter: () => "",
      });
      doc.render(mergeData);
      const outBuf = doc.getZip().generate({ type: "nodebuffer" }) as Buffer;
      return { buffer: outBuf, fileName, templateName: chosenTpl.name };
    } catch (err) {
      console.warn("[Telegram Word] Custom template merge failed, falling back:", err);
    }
  }

  const fallbackBuf = await generateFallbackContractDocxBuffer(draft, mergeData);
  return {
    buffer: fallbackBuf,
    fileName,
    templateName: "Mẫu chuẩn hệ thống VNPT",
  };
}

// ==================== FEATURE 2: QUICK QUOTE & VIETQR IMAGE ====================

export async function formatTelegramQuoteReply(params: {
  query: string;
  ownerUsername?: string;
  memoryPackages?: QuotePackageSummaryItem[];
  appBaseUrl?: string;
}): Promise<{ html: string }> {
  const { query, ownerUsername, memoryPackages = [] } = params;
  const firestorePkgs = ownerUsername ? await fetchUserQuotesFromFirestore(ownerUsername) : [];

  const dedup = new Map<string, QuotePackageSummaryItem>();
  for (const p of [...firestorePkgs, ...memoryPackages]) {
    if (!p?.packageName) continue;
    const k = `${p.serviceName || ""}::${p.packageName}`.toLowerCase();
    if (!dedup.has(k)) dedup.set(k, p);
  }
  const allPackages = Array.from(dedup.values());

  if (allPackages.length === 0) {
    return {
      html:
        `📭 Hiện chưa có bảng báo giá nào được tải lên hệ thống.\n` +
        `Bạn hãy vào mục <b>Bảng báo giá</b> trên web app tải file báo giá lên để Bot tự tra giá nhanh trên Telegram!`,
    };
  }

  const cleanQ = normalizeTextLoose(
    query
      .replace(/(?:báo\s*giá|bao\s*gia|giá\s*gói|gia\s*goi|gói\s*cước|xin\s*giá|cho\s*hỏi\s*giá)/gi, "")
      .trim()
  );

  const tokens = cleanQ
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2)
    .map((t) => (t === "cks" ? "ca" : t === "hddt" ? "invoice" : t));

  const scored = allPackages.map((pkg) => {
    const hay = normalizeTextLoose(
      `${pkg.quoteName || ""} ${pkg.serviceName || ""} ${pkg.packageName || ""} ${pkg.note || ""}`
    );
    let score = 0;
    if (tokens.length === 0) score = 1;
    for (const tok of tokens) {
      if (hay.includes(tok)) score += 10;
    }
    return { pkg, score };
  });

  const hits = scored
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map((x) => x.pkg);

  if (hits.length === 0) {
    const sampleNames = Array.from(
      new Set(allPackages.map((p) => p.serviceName || p.quoteName || "").filter(Boolean))
    ).slice(0, 5);
    return {
      html:
        `🔎 Không tìm thấy gói cước khớp với <b>"${escapeHtmlServer(query)}"</b>.\n\n` +
        `Các nhóm báo giá hiện có: <b>${escapeHtmlServer(sampleNames.join(", "))}</b>\n` +
        `Ví dụ gõ: <code>/baogia CKS 3 năm</code> hoặc <code>/baogia hóa đơn</code>`,
    };
  }

  const cards = hits.map((pkg, idx) => {
    const feePre = Math.max(0, Number(pkg.feePreTax) || 0);
    const eqFee = Math.max(0, Number(pkg.equipmentFee) || 0);
    const cyc = Math.max(0, Number(pkg.cycleMonths) || 0);
    const preTax = feePre + eqFee;
    const vat8 = Math.round(feePre * 0.08) + Math.round(eqFee * 0.08);
    const total8 = preTax + vat8;
    const cycleLabel = cyc > 0 ? `${cyc} tháng` : "Theo gói";
    return (
      `${idx + 1}. <b>${escapeHtmlServer(pkg.packageName || "")}</b>` +
      (pkg.serviceName ? ` <i>(${escapeHtmlServer(pkg.serviceName)})</i>` : "") +
      `\n   • Chu kỳ: <b>${cycleLabel}</b>` +
      `\n   • Giá dịch vụ trước thuế: <b>${formatVnd(feePre)}</b>` +
      (eqFee > 0 ? `\n   • Thiết bị/Token: <b>${formatVnd(eqFee)}</b>` : "") +
      `\n   • Tổng cộng sau VAT (8%): <b>${formatVnd(total8)}</b>` +
      (pkg.note ? `\n   • Ghi chú: <i>${escapeHtmlServer(pkg.note)}</i>` : "")
    );
  });

  const html =
    `🏷️ <b>BÁO GIÁ NHANH DỊCH VỤ VNPT</b>` +
    (cleanQ ? ` — <i>"${escapeHtmlServer(query)}"</i>` : "") +
    `\n\n${cards.join("\n\n")}\n\n` +
    `<i>(Chuyển tiếp hoặc copy gửi trực tiếp cho khách hàng trên Zalo)</i>`;

  return { html };
}

function tlv(tag: string, value: string): string {
  return `${tag}${String(value.length).padStart(2, "0")}${value}`;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i += 1) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j += 1) {
      crc = (crc & 0x8000) !== 0 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

export function buildVietQrPayloadServer(params: {
  amount?: number;
  addInfo?: string;
}): string {
  const cleanAmount = Math.max(0, Math.round(Number(params.amount) || 0));
  const cleanInfo = sanitizeVietQrTextServer(params.addInfo || "", 50);

  const beneficiaryOrg = tlv("00", SHB_BANK_QR_CONFIG.bankBin) + tlv("01", SHB_BANK_QR_CONFIG.accountNo);
  const merchantAccountInfo =
    tlv("00", "A000000727") + tlv("01", beneficiaryOrg) + tlv("02", "QRIBFTTA");

  let payload = "";
  payload += tlv("00", "01");
  payload += tlv("01", cleanAmount > 0 ? "12" : "11");
  payload += tlv("38", merchantAccountInfo);
  payload += tlv("53", "704");
  if (cleanAmount > 0) {
    payload += tlv("54", String(cleanAmount));
  }
  payload += tlv("58", "VN");
  if (cleanInfo) {
    payload += tlv("62", tlv("08", cleanInfo));
  }
  const withCrcHeader = `${payload}6304`;
  return `${withCrcHeader}${crc16Ccitt(withCrcHeader)}`;
}

export async function generateTelegramVietQrPhoto(params: {
  customerName: string;
  amountAfterTax: number;
  paymentCode?: string;
  invoiceNo?: string;
  serviceLabel?: string;
}): Promise<{ pngBuffer: Buffer; captionHtml: string; transferRef: string }> {
  const transferRef = sanitizeVietQrTextServer(
    `${params.paymentCode || params.customerName || "VNPT"}${
      params.invoiceNo ? ` HD ${params.invoiceNo}` : ""
    }`,
    50
  );
  const qrPayload = buildVietQrPayloadServer({
    amount: params.amountAfterTax,
    addInfo: transferRef,
  });

  const pngBuffer = await QRCode.toBuffer(qrPayload, {
    type: "png",
    width: 560,
    margin: 2,
    errorCorrectionLevel: "M",
  });

  const captionHtml =
    `💳 <b>MÃ QR THANH TOÁN VIETQR</b>\n` +
    `• Khách hàng: <b>${escapeHtmlServer(params.customerName || "Quý khách hàng")}</b>\n` +
    (params.serviceLabel ? `• Dịch vụ: ${escapeHtmlServer(params.serviceLabel)}\n` : "") +
    (params.amountAfterTax > 0
      ? `• Số tiền: <b>${formatVnd(params.amountAfterTax)}</b>\n`
      : "") +
    `• Ngân hàng: <b>${SHB_BANK_QR_CONFIG.bankCode}</b> — STK: <code>${SHB_BANK_QR_CONFIG.accountNo}</code>\n` +
    `• Chủ TK: <b>${SHB_BANK_QR_CONFIG.accountName}</b>\n` +
    `• Nội dung CK: <code>${escapeHtmlServer(transferRef)}</code>`;

  return { pngBuffer, captionHtml, transferRef };
}

// ==================== FEATURE 3: UNC / INVOICE OCR & RECORD MATCHING ====================

export async function parsePaymentOrInvoiceReceiptWithGemini(
  ai: GoogleGenAI,
  input: { text?: string; base64Data?: string; mimeType?: string }
): Promise<ParsedReceiptExtract> {
  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
  if (input.base64Data && input.mimeType) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.base64Data } });
  }
  parts.push({
    text:
      `Đọc chứng từ thanh toán (Ủy nhiệm chi / Biến động số dư / Chuyển khoản) hoặc Hóa đơn GTGT điện tử VNPT.\n` +
      (input.text ? `Ghi chú đính kèm: "${input.text}"\n` : "") +
      `Trả về JSON chính xác:\n` +
      `- docKind: "UNC" (chuyển khoản/biên lai thu tiền) hoặc "INVOICE" (hóa đơn GTGT) hoặc "UNKNOWN"\n` +
      `- amount: tổng tiền thanh toán (số nguyên VNĐ, 0 nếu không rõ)\n` +
      `- dateISO: ngày giao dịch hoặc ngày xuất hóa đơn dạng YYYY-MM-DD (để rỗng nếu không có)\n` +
      `- invoiceNo: số hóa đơn (nếu là hóa đơn hoặc ghi trong nội dung CK)\n` +
      `- paymentCode: mã thanh toán / mã thuê bao VNPT nếu thấy\n` +
      `- payerName: tên công ty / người chuyển / người mua hàng\n` +
      `- taxId: mã số thuế doanh nghiệp nếu thấy\n` +
      `- transferNote: nội dung chuyển khoản nguyên văn\n` +
      `- summary: tóm tắt ngắn 1 câu`,
  });

  const attempts = [
    { model: "gemini-4-hydrogen", useThinking: true },
    { model: "gemini-3.5-flash-lite", useThinking: false },
  ];

  let lastErr: unknown = null;
  for (const att of attempts) {
    try {
      const resp = await ai.models.generateContent({
        model: att.model,
        contents: { parts },
        config: {
          ...(att.useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              docKind: { type: Type.STRING, enum: ["UNC", "INVOICE", "UNKNOWN"] },
              amount: { type: Type.NUMBER },
              dateISO: { type: Type.STRING },
              invoiceNo: { type: Type.STRING },
              paymentCode: { type: Type.STRING },
              payerName: { type: Type.STRING },
              taxId: { type: Type.STRING },
              transferNote: { type: Type.STRING },
              summary: { type: Type.STRING },
            },
            required: ["docKind", "amount"],
          },
        },
      });
      const p = JSON.parse(resp.text || "{}") as Partial<ParsedReceiptExtract>;
      return {
        docKind: p.docKind === "INVOICE" ? "INVOICE" : p.docKind === "UNC" ? "UNC" : "UNKNOWN",
        amount: Math.max(0, Math.round(Number(p.amount) || 0)),
        dateISO: String(p.dateISO || "").trim(),
        invoiceNo: String(p.invoiceNo || "").trim(),
        paymentCode: String(p.paymentCode || "").trim(),
        payerName: String(p.payerName || "").trim(),
        taxId: String(p.taxId || "").trim(),
        transferNote: String(p.transferNote || "").trim(),
        summary: String(p.summary || "").trim(),
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}

export function matchReceiptToProjectRecords(
  extracted: ParsedReceiptExtract,
  records: CompactContractRecord[]
): Array<{ record: CompactContractRecord; score: number; reason: string; afterTax: number }> {
  const mode = extracted.docKind === "INVOICE" ? "INVOICE" : "PAY";
  const candidates = records.filter((r) => {
    if (mode === "INVOICE") return !String(r.invoiceDate || "").trim();
    return !String(r.paymentDate || "").trim();
  });
  const pool = candidates.length > 0 ? candidates : records;

  const normPayer = normalizeTextLoose(extracted.payerName);
  const normNote = normalizeTextLoose(extracted.transferNote);
  const normTax = extracted.taxId.replace(/[\s-]+/g, "").toLowerCase();
  const normPayCode = normalizeTextLoose(extracted.paymentCode);

  const scored = pool.map((r) => {
    const recMetrics = computeRecordMetricsServer(r, "ALL");
    const afterTax = recMetrics.feeAfterTax;
    const preTax = recMetrics.feePreTax + recMetrics.equipFeePreTax;
    let score = 0;
    const reasons: string[] = [];

    const rTax = String(r.taxId || "").replace(/[\s-]+/g, "").toLowerCase();
    const rName = normalizeTextLoose(r.customerName);
    const rPay = normalizeTextLoose(r.paymentCode);
    const rSub = normalizeTextLoose(r.subscriberCode);

    if (normTax && rTax && normTax === rTax) {
      score += 120;
      reasons.push("khớp MST");
    }
    if (normPayCode && (rPay === normPayCode || rSub === normPayCode)) {
      score += 110;
      reasons.push("khớp mã TT/TB");
    } else if (rPay && rPay.length >= 4 && normNote.includes(rPay)) {
      score += 95;
      reasons.push("nội dung CK có mã TT");
    }
    if (extracted.amount > 0) {
      if (Math.abs(afterTax - extracted.amount) <= 500) {
        score += 80;
        reasons.push("khớp chính xác số tiền sau thuế");
      } else if (Math.abs(preTax - extracted.amount) <= 500) {
        score += 65;
        reasons.push("khớp số tiền trước thuế");
      }
    }
    if (normPayer && rName) {
      const payerWords = normPayer
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !["cong", "ty", "tnhh", "co", "phan"].includes(w));
      const matchedWords = payerWords.filter((w) => rName.includes(w));
      if (matchedWords.length >= 2) {
        score += 55;
        reasons.push("khớp tên khách hàng");
      } else if (matchedWords.length === 1) {
        score += 25;
      }
    }
    return {
      record: r,
      score,
      reason: reasons.join(", ") || "gần khớp",
      afterTax,
    };
  });

  return scored
    .filter((s) => s.score >= 40)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

// ==================== FEATURE 4: VOICE NOTE TRANSCRIPTION ====================

export async function transcribeTelegramVoiceWithGemini(
  ai: GoogleGenAI,
  audioBase64: string,
  mimeType: string
): Promise<string> {
  const promptText =
    `Hãy chép lời (transcribe) chính xác đoạn ghi âm tiếng Việt của nhân viên kinh doanh VNPT dưới đây.\n` +
    `Giữ nguyên các thuật ngữ, mã số thuế, số điện thoại, tên gói cước nếu nghe thấy (VD: VNPT-CA, SmartCA, HĐĐT, BHXH, KPI, MST, CKS, tạo hợp đồng...).\n` +
    `Chỉ trả về nguyên văn câu nói bằng tiếng Việt sạch, KHÔNG thêm bình luận hay mở đầu.`;

  const audioPart = {
    inlineData: {
      mimeType: mimeType || "audio/ogg",
      data: audioBase64,
    },
  };

  const modelsToTry = ["gemini-3.5-transcribe", "gemini-4-hydrogen", "gemini-3.5-flash-lite"];
  let lastErr: unknown = null;
  for (const model of modelsToTry) {
    try {
      const resp = await ai.models.generateContent({
        model,
        contents: { parts: [audioPart, { text: promptText }] },
        ...(model === "gemini-4-hydrogen"
          ? { config: { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } }
          : {}),
      });
      const text = String(resp.text || "").trim();
      if (text) return text;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Không nhận dạng được nội dung ghi âm.");
}

// ==================== FEATURE 5: CUSTOMER REMINDER MESSAGE WRITER ====================

export function buildCustomerReminderMessage(params: {
  record: CompactContractRecord;
  kind: "DEBT" | "RENEWAL";
}): { html: string } {
  const { record, kind } = params;
  const cust = record.customerName || record.taxId || "Quý khách hàng";
  const svc = record.services.join(", ") || record.service || "dịch vụ VNPT";
  const afterTax = computeRecordMetricsServer(record, "ALL").feeAfterTax;
  const ref = sanitizeVietQrTextServer(
    `${record.paymentCode || record.customerName || "VNPT"}${
      record.invoiceNo ? ` HD ${record.invoiceNo}` : ""
    }`,
    50
  );

  if (kind === "DEBT") {
    const copyText =
      `Dạ em chào Anh/Chị ${cust}. Em bên VNPT xin gửi thông tin đối soát thanh toán gói ${svc}` +
      (record.packageName ? ` (${record.packageName})` : "") +
      (record.invoiceNo ? `, hóa đơn số ${record.invoiceNo}` : "") +
      (record.invoiceDate ? ` ngày ${formatDateVn(record.invoiceDate)}` : "") +
      ` với tổng số tiền ${formatVnd(afterTax)}.\n` +
      `Anh/Chị hỗ trợ chuyển khoản giúp em theo thông tin:\n` +
      `- Ngân hàng: ${SHB_BANK_QR_CONFIG.bankName}\n` +
      `- Số tài khoản: ${SHB_BANK_QR_CONFIG.accountNo}\n` +
      `- Chủ tài khoản: ${SHB_BANK_QR_CONFIG.accountName}\n` +
      `- Nội dung CK: ${ref}\n` +
      `Em cảm ơn Anh/Chị nhiều ạ!`;

    return {
      html:
        `✉️ <b>MẪU TIN NHẮC THANH TOÁN (Chạm để copy gửi Zalo)</b>\n\n` +
        `<code>${escapeHtmlServer(copyText)}</code>`,
    };
  }

  const expiry = computeExpiryVn(record.contractDate, Number(record.cycleMonths) || 0);
  const copyText =
    `Dạ em chào Anh/Chị ${cust}. Em bên VNPT xin thông báo gói dịch vụ ${svc}` +
    (record.packageName ? ` (${record.packageName})` : "") +
    (expiry ? ` của đơn vị mình sắp/đã đến hạn vào ngày ${expiry}` : " của đơn vị mình chuẩn bị đến hạn gia hạn") +
    `.\nĐể tránh gián đoạn việc xuất hóa đơn/ký số, Anh/Chị phản hồi giúp em để em làm thủ tục gia hạn kịp thời và áp dụng ưu đãi mới nhất cho mình nhé. Em cảm ơn Anh/Chị!`;

  return {
    html:
      `✉️ <b>MẪU TIN NHẮC GIA HẠN (Chạm để copy gửi Zalo)</b>\n\n` +
      `<code>${escapeHtmlServer(copyText)}</code>`,
  };
}

// ==================== FEATURE 6: MORNING DIGEST BRIEFING ====================

export function buildMorningDigestReply(
  projectData: ProjectWorkspaceData,
  appBaseUrl?: string
): { html: string; replyMarkup: ReturnType<typeof buildTelegramMenuKeyboard> } {
  const nowInfo = getVietnamNowInfo();
  const currentMonth = nowInfo.currentMonth;
  const target = projectData.monthlyTarget || 30_000_000;

  const monthSum = summarizePeriodServer(projectData.records, currentMonth);
  const allSum = summarizePeriodServer(projectData.records, "ALL");
  const monthPreTax = monthSum.totalFeePreTax;
  const monthBilledCount = monthSum.billedCount;
  const kpiPct = target > 0 ? Math.round((monthPreTax / target) * 1000) / 10 : 0;

  const unpaid = projectData.records
    .filter((r) => Boolean(r.invoiceDate?.trim()) && !r.paymentDate?.trim())
    .sort((a, b) => (a.invoiceDate || "").localeCompare(b.invoiceDate || ""));
  const unpaidTotal = allSum.unpaidBilledAfterTax;

  const expiring = projectData.records
    .map((r) => ({ r, ren: computeRenewalInfoServer(r, nowInfo.todayISO) }))
    .filter((x) => x.ren.status === "EXPIRED" || x.ren.status === "EXPIRING_60")
    .sort((a, b) => (a.ren.daysLeft ?? 9999) - (b.ren.daysLeft ?? 9999));

  const unbilledCount = allSum.unbilledCount;

  const expLines =
    expiring.length > 0
      ? expiring
          .slice(0, 3)
          .map(
            (x, i) =>
              `   ${i + 1}. <b>${escapeHtmlServer(x.r.customerName || x.r.taxId)}</b> — ${
                x.ren.status === "EXPIRED"
                  ? `🔴 quá hạn ${Math.abs(x.ren.daysLeft || 0)}n`
                  : `🟠 còn ${x.ren.daysLeft}n (${x.ren.expiryVN})`
              }`
          )
          .join("\n")
      : "   ✅ Không có HĐ hết hạn gấp trong 60 ngày tới.";

  const debtLines =
    unpaid.length > 0
      ? unpaid
          .slice(0, 3)
          .map((r, i) => {
            const amt = computeRecordMetricsServer(r, "ALL").feeAfterTax;
            return `   ${i + 1}. <b>${escapeHtmlServer(r.customerName || r.taxId)}</b> — <b>${formatVnd(
              amt
            )}</b> (HĐ ${formatDateVn(r.invoiceDate)})`;
          })
          .join("\n")
      : "   ✅ Không có công nợ đã xuất HĐ chưa thu.";

  const html =
    `☀️ <b>BẢN TIN NHẮC VIỆC BUỔI SÁNG (${nowInfo.todayVN})</b>\n` +
    `👤 ${escapeHtmlServer(projectData.displayName)} (<code>@${escapeHtmlServer(
      projectData.ownerUsername
    )}</code>) • KPI tháng: <b>${kpiPct}%</b> (${formatVnd(
      monthPreTax
    )} / ${formatVnd(target)} • ${monthBilledCount} HĐ đã XHĐ)\n\n` +
    `⏰ <b>Ưu tiên gọi gia hạn ≤60 ngày (${expiring.length} HS):</b>\n${expLines}\n\n` +
    `⏳ <b>Công nợ lâu nhất (${unpaid.length} HS • ${formatVnd(unpaidTotal)}):</b>\n${debtLines}\n\n` +
    `🧾 Chưa xuất hóa đơn: <b>${unbilledCount}</b> hồ sơ\n` +
    `<i>Dùng /congno hoặc /hethan để lấy QR thu tiền, soạn tin nhắc hoặc gạch nợ 1 chạm.\n` +
    `Tra cứu tài khoản khác: nhắn kèm tên tài khoản (VD: ten_user doanh thu tháng này).</i>`;

  return {
    html,
    replyMarkup: buildTelegramMenuKeyboard(appBaseUrl),
  };
}

// ==================== FEATURE 7: CUSTOMER CARD OCR (/luukh) ====================

export async function parseCustomerCardWithGemini(
  ai: GoogleGenAI,
  input: { text?: string; base64Data?: string; mimeType?: string }
): Promise<ExtractedCustomerProfile> {
  const parts: Array<{ inlineData?: { mimeType: string; data: string }; text?: string }> = [];
  if (input.base64Data && input.mimeType) {
    parts.push({ inlineData: { mimeType: input.mimeType, data: input.base64Data } });
  }
  parts.push({
    text:
      `Trích xuất thông tin khách hàng (Doanh nghiệp / Hộ kinh doanh / Cá nhân) từ ảnh GPKD, CCCD hoặc tin nhắn chữ để lưu vào Danh bạ Khách hàng VNPT.\n` +
      (input.text ? `Nội dung văn bản:\n${input.text}\n\n` : "") +
      `Trả về JSON đầy đủ nhất có thể (bỏ trống chuỗi nếu không thấy).`,
  });

  const attempts = [
    { model: "gemini-4-hydrogen", useThinking: true },
    { model: "gemini-3.5-flash-lite", useThinking: false },
  ];

  let lastErr: unknown = null;
  for (const att of attempts) {
    try {
      const resp = await ai.models.generateContent({
        model: att.model,
        contents: { parts },
        config: {
          ...(att.useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              customerName: { type: Type.STRING },
              taxId: { type: Type.STRING },
              customerAddress: { type: Type.STRING },
              representativeName: { type: Type.STRING },
              representativeTitle: { type: Type.STRING },
              representativeIdCard: { type: Type.STRING },
              representativeIdDate: { type: Type.STRING },
              representativeIdPlace: { type: Type.STRING },
              customerPhone: { type: Type.STRING },
              customerEmail: { type: Type.STRING },
              customerCategory: {
                type: Type.STRING,
                enum: ["ORG", "INDIVIDUAL_IN_ORG", "INDIVIDUAL"],
              },
              note: { type: Type.STRING },
            },
            required: ["customerName"],
          },
        },
      });
      const p = JSON.parse(resp.text || "{}") as Partial<ExtractedCustomerProfile>;
      return {
        customerName: String(p.customerName || "").trim(),
        taxId: String(p.taxId || "").trim(),
        customerAddress: String(p.customerAddress || "").trim(),
        representativeName: String(p.representativeName || "").trim(),
        representativeTitle: String(p.representativeTitle || "").trim(),
        representativeIdCard: String(p.representativeIdCard || "").trim(),
        representativeIdDate: String(p.representativeIdDate || "").trim(),
        representativeIdPlace: String(p.representativeIdPlace || "").trim(),
        customerPhone: String(p.customerPhone || "").trim(),
        customerEmail: String(p.customerEmail || "").trim(),
        customerCategory:
          p.customerCategory === "INDIVIDUAL"
            ? "INDIVIDUAL"
            : p.customerCategory === "INDIVIDUAL_IN_ORG"
              ? "INDIVIDUAL_IN_ORG"
              : "ORG",
        note: String(p.note || "").trim(),
      };
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr;
}
