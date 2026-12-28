import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

export interface CompactContractRecord {
  id: string;
  contractDate: string;
  docStatus: string;
  paymentCode: string;
  subscriberCode: string;
  services: string[];
  service: string;
  taxId: string;
  customerName: string;
  customerPhone?: string;
  packageName: string;
  cycleMonths: number;
  serviceQty?: number;
  feePreTax: number;
  taxRatePct?: number;
  serviceTaxOverride?: number;
  equipmentFee: number;
  equipmentQty: number;
  invoiceDate: string;
  invoiceNo: string;
  paymentDate: string;
  unitSalaryPct: number;
  commissionPct: number;
  contractNumber?: string;
  note: string;
}

export interface ProjectWorkspaceData {
  ownerUsername: string;
  displayName: string;
  monthlyTarget: number;
  selectedPeriod: string;
  services: string[];
  records: CompactContractRecord[];
  syncedAt: string;
  source: "firestore" | "memory";
}

export interface TelegramPresetTemplate {
  id: string;
  command: string;
  category: "revenue" | "debt" | "renewal" | "income";
  categoryLabel: string;
  buttonLabel: string;
  sampleQuestion: string;
  description: string;
}

export interface TelegramInlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineButton[][];
}

export interface TelegramFormattedReply {
  html: string;
  replyMarkup?: TelegramInlineKeyboardMarkup;
}

export type TelegramRecordQuickActionKind =
  | "qr"
  | "pay"
  | "inv"
  | "msg_debt"
  | "msg_renew"
  | "word";

export const TELEGRAM_PRESET_TEMPLATES: TelegramPresetTemplate[] = [
  {
    id: "revenue_now",
    command: "/doanhthu",
    category: "revenue",
    categoryLabel: "Doanh thu & KPI",
    buttonLabel: "💰 Doanh thu hiện tại",
    sampleQuestion: "Doanh thu hiện tại là bao nhiêu?",
    description: "Xem nhanh doanh thu tháng này, lũy kế, đã thu, công nợ & % KPI.",
  },
  {
    id: "kpi_month",
    command: "/kpi",
    category: "revenue",
    categoryLabel: "Doanh thu & KPI",
    buttonLabel: "🎯 Tiến độ KPI tháng",
    sampleQuestion: "Tháng này đạt bao nhiêu % KPI, còn thiếu bao nhiêu?",
    description: "Tính % hoàn thành chỉ tiêu tháng, số còn thiếu & nhịp bình quân/ngày.",
  },
  {
    id: "today",
    command: "/homnay",
    category: "revenue",
    categoryLabel: "Doanh thu & KPI",
    buttonLabel: "📅 Hoạt động hôm nay",
    sampleQuestion: "Hôm nay có hợp đồng, hóa đơn, thu tiền gì mới?",
    description: "Tổng hợp hợp đồng ký mới, hóa đơn xuất và tiền về trong ngày.",
  },
  {
    id: "prev_month",
    command: "/thangtruoc",
    category: "revenue",
    categoryLabel: "Doanh thu & KPI",
    buttonLabel: "⏪ So sánh tháng trước",
    sampleQuestion: "So sánh doanh thu tháng này với tháng trước?",
    description: "Đối chiếu doanh thu, số lượng hợp đồng & tiền thực thu so với tháng trước.",
  },
  {
    id: "unpaid",
    command: "/congno",
    category: "debt",
    categoryLabel: "Công nợ & Hóa đơn",
    buttonLabel: "⏳ Chưa thanh toán",
    sampleQuestion: "Hồ sơ nào chưa thanh toán / còn công nợ?",
    description: "Liệt kê khách hàng đã xuất hóa đơn nhưng chưa thu tiền để nhắc thanh toán.",
  },
  {
    id: "unbilled",
    command: "/chuaxuathd",
    category: "debt",
    categoryLabel: "Công nợ & Hóa đơn",
    buttonLabel: "🧾 Chưa xuất hóa đơn",
    sampleQuestion: "Hồ sơ nào chưa xuất hóa đơn?",
    description: "Danh sách hợp đồng chưa xuất hóa đơn GTGT và giá trị chờ ghi nhận.",
  },
  {
    id: "expiring",
    command: "/hethan",
    category: "renewal",
    categoryLabel: "Gia hạn & Khách hàng",
    buttonLabel: "⏰ Sắp hết hạn (60 ngày)",
    sampleQuestion: "Hợp đồng nào đã hết hạn hoặc sắp hết hạn 60 ngày?",
    description: "Cảnh báo hợp đồng hết hạn và sắp hết hạn để kịp gọi gia hạn.",
  },
  {
    id: "top_customers",
    command: "/topkh",
    category: "renewal",
    categoryLabel: "Gia hạn & Khách hàng",
    buttonLabel: "🏆 Top khách hàng",
    sampleQuestion: "Top khách hàng có doanh thu cao nhất?",
    description: "Xếp hạng khách hàng đóng góp doanh thu lớn nhất và số lượng HĐ.",
  },
  {
    id: "search_customer",
    command: "/tim",
    category: "renewal",
    categoryLabel: "Gia hạn & Khách hàng",
    buttonLabel: "🔎 Tìm khách hàng / HĐ",
    sampleQuestion: "Tìm hợp đồng của khách hàng ...",
    description: "Gõ /tim <tên khách hàng hoặc MST> để tra chi tiết các hợp đồng.",
  },
  {
    id: "salary",
    command: "/luong",
    category: "income",
    categoryLabel: "Thu nhập & Dịch vụ",
    buttonLabel: "💵 Lương & Hoa hồng",
    sampleQuestion: "Lương đơn giá & hoa hồng thực nhận tháng này?",
    description: "Ước tính lương đơn giá, hoa hồng và tổng thu nhập thực nhận theo kỳ.",
  },
  {
    id: "services",
    command: "/dichvu",
    category: "income",
    categoryLabel: "Thu nhập & Dịch vụ",
    buttonLabel: "📊 Theo dịch vụ VNPT",
    sampleQuestion: "Thống kê doanh thu và số lượng theo từng dịch vụ VNPT?",
    description: "Phân bổ doanh thu, số lượng hợp đồng và công nợ từng dịch vụ.",
  },
  {
    id: "recent_contracts",
    command: "/hdgannhat",
    category: "income",
    categoryLabel: "Thu nhập & Dịch vụ",
    buttonLabel: "📄 5 HĐ gần nhất",
    sampleQuestion: "Xem 5 hợp đồng gần nhất trên hệ thống?",
    description: "Hiển thị nhanh 5 công việc/hợp đồng mới nhất kèm trạng thái hóa đơn & thu tiền.",
  },
];

export const TELEGRAM_BOT_COMMANDS = [
  { command: "menu", description: "Mở menu mẫu câu hỏi nhanh" },
  { command: "doanhthu", description: "Xem doanh thu hiện tại & tổng hợp" },
  { command: "kpi", description: "Tiến độ chỉ tiêu KPI tháng này" },
  { command: "congno", description: "Hồ sơ chưa thanh toán / công nợ" },
  { command: "chuaxuathd", description: "Hồ sơ chưa xuất hóa đơn" },
  { command: "hethan", description: "Hợp đồng sắp hết hạn (60 ngày)" },
  { command: "luong", description: "Lương đơn giá & hoa hồng thực nhận" },
  { command: "dichvu", description: "Doanh thu theo từng dịch vụ VNPT" },
  { command: "topkh", description: "Top khách hàng doanh thu cao" },
  { command: "homnay", description: "Hoạt động & doanh thu hôm nay" },
  { command: "thangtruoc", description: "So sánh doanh thu tháng trước" },
  { command: "hdgannhat", description: "5 hợp đồng gần nhất" },
  { command: "tim", description: "Tìm khách hàng / hợp đồng theo tên, MST" },
  { command: "baogia", description: "Tra cứu nhanh bảng báo giá gói cước" },
  { command: "qr", description: "Tạo ảnh mã QR VietQR thu tiền" },
  { command: "xuatword", description: "Xuất & tải file Word (.docx) hợp đồng" },
  { command: "nhackh", description: "Soạn tin nhắn nhắc thanh toán / gia hạn" },
  { command: "luukh", description: "Lưu khách hàng (text/ảnh) vào Danh bạ" },
  { command: "nhacviec", description: "Cài đặt bản tin nhắc việc buổi sáng" },
  { command: "taohd", description: "Tạo hợp đồng mới từ nội dung nhắn" },
  { command: "mst", description: "DS Mã số thuế KH đã lưu (hoặc /mst <tên/MST>)" },
  { command: "recent", description: "3 tin tạo hợp đồng gửi từ Telegram" },
  { command: "help", description: "Hướng dẫn dùng Bot & các lệnh nhanh" },
];

const FIRESTORE_PROJECT_ID = "congviec-f0f8c";
const FIRESTORE_APP_ID = "vnpt-worklog-payroll-app";
const FIRESTORE_BASE_URL = `https://firestore.googleapis.com/v1/projects/${FIRESTORE_PROJECT_ID}/databases/(default)/documents/artifacts/${FIRESTORE_APP_ID}/public/data/users`;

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
  for (const [key, val] of Object.entries(fields)) {
    out[key] = decodeFirestoreValue(val);
  }
  return out;
}

function parseVnIntegerServer(
  rawVal: unknown,
  fallback = 1,
  min = 1
): number {
  if (typeof rawVal === "number") {
    return Number.isFinite(rawVal) ? Math.max(min, Math.round(rawVal)) : fallback;
  }
  const str = String(rawVal ?? "").trim();
  if (!str) return fallback;
  const digitsOnly = str.replace(/[\s.,_]/g, "");
  if (!/^-?\d+$/.test(digitsOnly)) return fallback;
  const parsed = Number(digitsOnly);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.round(parsed));
}

export const DEFAULT_TAX_RATE_PCT_SERVER = 8;

export function resolveTaxRatePctServer(
  raw: unknown,
  fallback = DEFAULT_TAX_RATE_PCT_SERVER
): number {
  if (raw === undefined || raw === null) return fallback;
  if (typeof raw === "string") {
    const cleaned = raw.trim().replace("%", "").replace(",", ".");
    if (!cleaned) return fallback;
    const parsed = Number(cleaned);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.round(Math.min(100, Math.max(0, parsed)) * 100) / 100;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(100, Math.max(0, num)) * 100) / 100;
}

export function sanitizeCompactRecord(raw: unknown): CompactContractRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = String(r.id || "").trim();
  if (!id) return null;
  const rawServices = Array.isArray(r.services)
    ? r.services.map((s) => String(s || "").trim()).filter(Boolean)
    : [];
  const svcString = String(r.service || "").trim() || rawServices.join(", ");
  const services =
    rawServices.length > 0
      ? rawServices
      : svcString
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);

  const serviceQty = parseVnIntegerServer(r.serviceQty, 1, 1);
  const hasCustomTaxRate =
    r.taxRatePct !== undefined &&
    r.taxRatePct !== null &&
    String(r.taxRatePct).trim() !== "" &&
    Number.isFinite(Number(String(r.taxRatePct).trim().replace("%", "").replace(",", ".")));
  const taxRatePct = hasCustomTaxRate
    ? resolveTaxRatePctServer(r.taxRatePct, DEFAULT_TAX_RATE_PCT_SERVER)
    : undefined;
  const hasManualTaxOverride =
    r.serviceTaxOverride !== undefined &&
    r.serviceTaxOverride !== null &&
    String(r.serviceTaxOverride).trim() !== "" &&
    Number.isFinite(Number(r.serviceTaxOverride)) &&
    Number(r.serviceTaxOverride) >= 0;
  const serviceTaxOverride = hasManualTaxOverride
    ? Math.max(0, Math.round(Number(r.serviceTaxOverride)))
    : undefined;

  return {
    id,
    contractDate: String(r.contractDate || "").trim(),
    docStatus: String(r.docStatus || "").trim(),
    paymentCode: String(r.paymentCode || "").trim(),
    subscriberCode: String(r.subscriberCode || "").trim(),
    services,
    service: svcString,
    taxId: String(r.taxId || "").trim(),
    customerName: String(r.customerName || "").trim(),
    ...(r.customerPhone ? { customerPhone: String(r.customerPhone).trim() } : {}),
    packageName: String(r.packageName || "").trim(),
    cycleMonths: Math.max(0, Math.round(Number(r.cycleMonths) || 0)),
    serviceQty,
    feePreTax: Math.max(0, Math.round(Number(r.feePreTax) || 0)),
    ...(taxRatePct !== undefined ? { taxRatePct } : {}),
    ...(serviceTaxOverride !== undefined ? { serviceTaxOverride } : {}),
    equipmentFee: Math.max(0, Math.round(Number(r.equipmentFee) || 0)),
    equipmentQty: Math.max(0, Math.round(Number(r.equipmentQty) || 0)),
    invoiceDate: String(r.invoiceDate || "").trim(),
    invoiceNo: String(r.invoiceNo || "").trim(),
    paymentDate: String(r.paymentDate || "").trim(),
    unitSalaryPct: Number(r.unitSalaryPct) || 0,
    commissionPct: Number(r.commissionPct) || 0,
    ...(r.contractNumber ? { contractNumber: String(r.contractNumber).trim() } : {}),
    note: String(r.note || "").trim().slice(0, 300),
  };
}

const firestoreProjectCache = new Map<
  string,
  { expiresAt: number; data: ProjectWorkspaceData }
>();

export function invalidateProjectCache(username?: string) {
  if (username) {
    firestoreProjectCache.delete(username.trim().toLowerCase());
  } else {
    firestoreProjectCache.clear();
  }
}

export async function fetchUserProjectFromFirestore(
  username: string,
  forceRefresh = false
): Promise<ProjectWorkspaceData | null> {
  const uname = String(username || "").trim().toLowerCase();
  if (!/^[a-z0-9._-]{1,64}$/.test(uname)) return null;

  const cached = firestoreProjectCache.get(uname);
  if (!forceRefresh && cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  try {
    const resp = await fetch(`${FIRESTORE_BASE_URL}/${encodeURIComponent(uname)}`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const docJson = (await resp.json().catch(() => null)) as FirestoreRestDoc | null;
    if (!docJson?.fields) return null;

    const decoded = decodeFirestoreFields(docJson.fields);
    if (decoded.deletedAt) return null;

    const rawRecords = Array.isArray(decoded.records) ? decoded.records : [];
    const records = rawRecords
      .map((r) => sanitizeCompactRecord(r))
      .filter((r): r is CompactContractRecord => Boolean(r));

    const services = Array.isArray(decoded.services)
      ? decoded.services.map((s) => String(s || "").trim()).filter(Boolean)
      : [];

    const data: ProjectWorkspaceData = {
      ownerUsername: uname,
      displayName: String(decoded.displayName || uname).trim() || uname,
      monthlyTarget: Math.max(0, Math.round(Number(decoded.monthlyTarget) || 0)) || 30_000_000,
      selectedPeriod: "ALL",
      services,
      records,
      syncedAt: String(decoded.updatedAt || new Date().toISOString()),
      source: "firestore",
    };

    firestoreProjectCache.set(uname, {
      expiresAt: Date.now() + 15_000,
      data,
    });
    return data;
  } catch {
    return null;
  }
}

const DEFAULT_DEMO_USERNAMES = new Set(["kinhdoanh_vnpt", "nghialh.stg", "phuocdh.stg"]);

export async function findPairedOwnerFromFirestore(chatId?: string): Promise<string | null> {
  const cleanChat = String(chatId || "").trim();
  const candidates: Array<{
    username: string;
    recordCount: number;
    isDemoSeedOnly: boolean;
    updatedAt: string;
  }> = [];

  try {
    const resp = await fetch(`${FIRESTORE_BASE_URL}?pageSize=50`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(7000),
    });
    if (!resp.ok) return null;
    const payload = (await resp.json().catch(() => null)) as {
      documents?: FirestoreRestDoc[];
    } | null;
    const docs = Array.isArray(payload?.documents) ? payload!.documents : [];
    for (const doc of docs) {
      if (!doc.fields) continue;
      const decoded = decodeFirestoreFields(doc.fields);
      if (decoded.deletedAt) continue;
      const docId = String(doc.name || "").split("/").pop()?.trim().toLowerCase() || "";
      const username = String(decoded.username || docId).trim().toLowerCase();
      if (!username) continue;

      const paired = Array.isArray(decoded.pairedTelegramChats) ? decoded.pairedTelegramChats : [];
      const matchedChat = Boolean(
        cleanChat &&
          paired.some(
            (p) =>
              p &&
              typeof p === "object" &&
              String((p as Record<string, unknown>).chatId || "").trim() === cleanChat
          )
      );
      const rawRecords = Array.isArray(decoded.records) ? decoded.records : [];
      const recordCount = rawRecords.length;
      const isDemoSeedOnly =
        DEFAULT_DEMO_USERNAMES.has(username) &&
        recordCount > 0 &&
        rawRecords.every(
          (r) =>
            r &&
            typeof r === "object" &&
            String((r as Record<string, unknown>).id || "").startsWith("rec_sample_")
        );

      if (matchedChat) {
        return username;
      }
      if (recordCount > 0) {
        candidates.push({
          username,
          recordCount,
          isDemoSeedOnly,
          updatedAt: String(decoded.updatedAt || ""),
        });
      }
    }

    const envOwner = String(process.env.TELEGRAM_PROJECT_USER || "").trim().toLowerCase();
    if (envOwner && candidates.some((c) => c.username === envOwner)) {
      return envOwner;
    }

    const realCandidates = candidates
      .filter((c) => c.username !== "admin" && !c.isDemoSeedOnly)
      .sort((a, b) => b.recordCount - a.recordCount);
    if (realCandidates.length === 1) {
      return realCandidates[0].username;
    }
    if (realCandidates.length > 1) {
      const latestReal = realCandidates
        .slice()
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return latestReal[0].username;
    }

    const nonAdmin = candidates
      .filter((c) => c.username !== "admin")
      .sort((a, b) => b.recordCount - a.recordCount);
    if (nonAdmin.length === 1) {
      return nonAdmin[0].username;
    }
    if (candidates.length === 1) {
      return candidates[0].username;
    }
  } catch {
    return null;
  }
  return null;
}

// ==================== VNPT PROJECT METRICS (VIETNAM TIMEZONE UTC+7) ====================

function escapeHtml(text: string): string {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("vi-VN").format(Math.round(amount || 0))}đ`;
}

function formatCompactMoneyServer(amount: number): string {
  const n = Math.abs(Math.round(amount || 0));
  if (n >= 1_000_000_000) {
    const v = (n / 1_000_000_000).toFixed(n % 1_000_000_000 === 0 ? 0 : 1);
    return `${v.replace(".", ",")} tỷ`;
  }
  if (n >= 1_000_000) {
    const v = (n / 1_000_000).toFixed(n >= 10_000_000 || n % 1_000_000 === 0 ? 0 : 1);
    return `${v.replace(".", ",")} tr`;
  }
  if (n >= 1_000) {
    return `${Math.round(n / 1_000)}k`;
  }
  return String(n);
}

function formatDateVn(iso?: string): string {
  if (!iso) return "";
  const parts = String(iso).trim().split("-");
  if (parts.length !== 3) return String(iso);
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function normalizeDateIsoServer(raw?: string | null): string {
  const s = String(raw || "").trim();
  if (!s) return "";
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${String(isoMatch[2]).padStart(2, "0")}-${String(isoMatch[3]).padStart(2, "0")}`;
  }
  const vnMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (vnMatch) {
    return `${vnMatch[3]}-${String(vnMatch[2]).padStart(2, "0")}-${String(vnMatch[1]).padStart(2, "0")}`;
  }
  return "";
}

function getYearMonth(iso?: string): string {
  const normalized = normalizeDateIsoServer(iso);
  if (normalized.length >= 7) return normalized.slice(0, 7);
  const s = String(iso || "").trim();
  return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : "";
}

function formatPeriodVn(ym: string): string {
  if (!ym || ym === "ALL") return "Tất cả kỳ";
  const parts = ym.split("-");
  return parts.length === 2 ? `Tháng ${parts[1]}/${parts[0]}` : ym;
}

export function getVietnamNowInfo(): {
  todayISO: string;
  todayVN: string;
  currentMonth: string;
  prevMonth: string;
  dayOfMonth: number;
  daysInMonth: number;
  dayOfWeek: number;
  timeVN: string;
} {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);

  const map = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(map.get("year") || now.getUTCFullYear());
  const month = Number(map.get("month") || now.getUTCMonth() + 1);
  const day = Number(map.get("day") || now.getUTCDate());
  const hour = map.get("hour") || "00";
  const minute = map.get("minute") || "00";

  const yStr = String(year);
  const mStr = String(month).padStart(2, "0");
  const dStr = String(day).padStart(2, "0");
  const prevDate = new Date(Date.UTC(year, month - 2, 1));
  const prevMonth = `${prevDate.getUTCFullYear()}-${String(
    prevDate.getUTCMonth() + 1
  ).padStart(2, "0")}`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();

  return {
    todayISO: `${yStr}-${mStr}-${dStr}`,
    todayVN: `${dStr}/${mStr}/${yStr}`,
    currentMonth: `${yStr}-${mStr}`,
    prevMonth,
    dayOfMonth: day,
    daysInMonth,
    dayOfWeek,
    timeVN: `${hour}:${minute}`,
  };
}

export interface ComputedMetricsServer {
  unitFeePreTax: number;
  serviceQty: number;
  feePreTax: number;
  taxRatePct: number;
  serviceTaxAmount: number;
  isManualTaxAmount: boolean;
  equipFeePreTax: number;
  equipQty: number;
  serviceAfterTax: number;
  equipAfterTax: number;
  feeAfterTax: number;
  hasInvoiceDate: boolean;
  isPaid: boolean;
  contractMonth: string;
  invoiceMonth: string;
  paymentMonth: string;
  unitSalaryAmount: number;
  commissionAmount: number;
  netIncomeAmount: number;
  periodRole:
    | "ALL"
    | "CURRENT_MONTH_CONTRACT"
    | "PRIOR_MONTH_PAID_NOW"
    | "PRIOR_MONTH_UNPAID"
    | "OUTSIDE";
}

export function computeRecordMetricsServer(
  rec: Partial<CompactContractRecord>,
  selectedPeriod = "ALL"
): ComputedMetricsServer {
  const unitFeePreTax = Math.max(0, Number(rec.feePreTax) || 0);
  const serviceQty = parseVnIntegerServer(rec.serviceQty, 1, 1);
  const feePreTax = Math.round(unitFeePreTax * serviceQty);
  const taxRatePct = resolveTaxRatePctServer(rec.taxRatePct, DEFAULT_TAX_RATE_PCT_SERVER);
  const taxMultiplier = 1 + taxRatePct / 100;
  const equipFeePreTax = Math.max(0, Number(rec.equipmentFee) || 0);
  const equipQty = Math.max(0, Number(rec.equipmentQty) || 0);

  const isManualTaxAmount =
    rec.serviceTaxOverride !== undefined &&
    rec.serviceTaxOverride !== null &&
    String(rec.serviceTaxOverride).trim() !== "" &&
    Number.isFinite(Number(rec.serviceTaxOverride)) &&
    Number(rec.serviceTaxOverride) >= 0;
  const rawServiceAfterTax = Math.round(feePreTax * taxMultiplier);
  const serviceTaxAmount = isManualTaxAmount
    ? Math.max(0, Math.round(Number(rec.serviceTaxOverride)))
    : rawServiceAfterTax - feePreTax;
  const serviceAfterTax = feePreTax + serviceTaxAmount;
  const equipAfterTax = Math.round(equipFeePreTax * taxMultiplier);
  const feeAfterTax = serviceAfterTax + equipAfterTax;

  const hasInvoiceDate = Boolean(rec.invoiceDate && String(rec.invoiceDate).trim());
  const isPaid = Boolean(rec.paymentDate && String(rec.paymentDate).trim());

  const contractMonth = getYearMonth(rec.contractDate);
  const invoiceMonth = getYearMonth(rec.invoiceDate);
  const paymentMonth = getYearMonth(rec.paymentDate);

  const unitSalaryPct = hasInvoiceDate ? Number(rec.unitSalaryPct) || 0 : 0;
  const commissionPct = isPaid ? Number(rec.commissionPct) || 0 : 0;

  const rawUnitSalary = hasInvoiceDate ? Math.round(feePreTax * (unitSalaryPct / 100)) : 0;
  const rawCommission = isPaid ? Math.round(feePreTax * (commissionPct / 100)) : 0;

  let unitSalaryAmount = rawUnitSalary;
  let commissionAmount = rawCommission;
  let periodRole: ComputedMetricsServer["periodRole"] = "ALL";

  if (selectedPeriod && selectedPeriod !== "ALL") {
    const originMonth =
      contractMonth && invoiceMonth
        ? contractMonth < invoiceMonth
          ? contractMonth
          : invoiceMonth
        : contractMonth || invoiceMonth;

    if (hasInvoiceDate && invoiceMonth === selectedPeriod) {
      unitSalaryAmount = rawUnitSalary;
      commissionAmount = isPaid && paymentMonth === selectedPeriod ? rawCommission : 0;
      periodRole = "CURRENT_MONTH_CONTRACT";
    } else if (isPaid && paymentMonth === selectedPeriod) {
      unitSalaryAmount = 0;
      commissionAmount = rawCommission;
      periodRole = "PRIOR_MONTH_PAID_NOW";
    } else if (
      originMonth &&
      originMonth < selectedPeriod &&
      (!isPaid || (paymentMonth && paymentMonth > selectedPeriod) || !hasInvoiceDate)
    ) {
      unitSalaryAmount = 0;
      commissionAmount = 0;
      periodRole = "PRIOR_MONTH_UNPAID";
    } else {
      unitSalaryAmount = 0;
      commissionAmount = 0;
      periodRole = "OUTSIDE";
    }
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
    unitSalaryAmount,
    commissionAmount,
    netIncomeAmount: unitSalaryAmount + commissionAmount,
    periodRole,
  };
}

export function isRecordVisibleInPeriodServer(
  rec: Partial<CompactContractRecord>,
  selectedPeriod: string
): boolean {
  if (!selectedPeriod || selectedPeriod === "ALL") return true;
  const cMonth = getYearMonth(rec.contractDate);
  const hasInvoiceDate = Boolean(rec.invoiceDate && String(rec.invoiceDate).trim());
  const iMonth = hasInvoiceDate ? getYearMonth(rec.invoiceDate) : "";
  const isPaid = Boolean(rec.paymentDate && String(rec.paymentDate).trim());
  const pMonth = isPaid ? getYearMonth(rec.paymentDate) : "";

  if (cMonth === selectedPeriod || (hasInvoiceDate && iMonth === selectedPeriod)) {
    return true;
  }
  if (isPaid && pMonth === selectedPeriod) {
    return true;
  }
  const originMonth = cMonth && iMonth ? (cMonth < iMonth ? cMonth : iMonth) : cMonth || iMonth;
  if (originMonth && originMonth < selectedPeriod) {
    if (!isPaid) return true;
    if (pMonth && pMonth > selectedPeriod) return true;
    if (!hasInvoiceDate) return true;
    return false;
  }
  if (!originMonth && !isPaid) {
    return true;
  }
  return false;
}

export function computeRenewalInfoServer(
  rec: Partial<CompactContractRecord>,
  todayISO: string
): {
  hasCycle: boolean;
  expiryISO: string;
  expiryVN: string;
  daysLeft: number | null;
  status: "NONE" | "ACTIVE" | "EXPIRING_60" | "EXPIRED";
} {
  const cycle = Number(rec.cycleMonths) || 0;
  const contractIso = normalizeDateIsoServer(rec.contractDate);
  if (!contractIso || cycle <= 0) {
    return {
      hasCycle: false,
      expiryISO: "",
      expiryVN: "Không thời hạn",
      daysLeft: null,
      status: "NONE",
    };
  }
  const parts = contractIso.split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return {
      hasCycle: false,
      expiryISO: "",
      expiryVN: "—",
      daysLeft: null,
      status: "NONE",
    };
  }
  const startUtc = Date.UTC(parts[0], parts[1] - 1, parts[2]);
  const startDate = new Date(startUtc);
  const expiryDate = new Date(
    Date.UTC(startDate.getUTCFullYear(), startDate.getUTCMonth() + cycle, startDate.getUTCDate())
  );
  const expiryISO = `${expiryDate.getUTCFullYear()}-${String(
    expiryDate.getUTCMonth() + 1
  ).padStart(2, "0")}-${String(expiryDate.getUTCDate()).padStart(2, "0")}`;

  const [ty, tm, td] = todayISO.split("-").map(Number);
  const todayUtc = Date.UTC(ty, tm - 1, td);
  const daysLeft = Math.round((expiryDate.getTime() - todayUtc) / 86_400_000);
  let status: "ACTIVE" | "EXPIRING_60" | "EXPIRED" = "ACTIVE";
  if (daysLeft < 0) status = "EXPIRED";
  else if (daysLeft <= 60) status = "EXPIRING_60";

  return {
    hasCycle: true,
    expiryISO,
    expiryVN: formatDateVn(expiryISO),
    daysLeft,
    status,
  };
}

export interface PeriodSummary {
  period: string;
  recordCount: number;
  billedCount: number;
  unbilledCount: number;
  paidCount: number;
  unpaidBilledCount: number;
  totalFeePreTax: number;
  totalServiceTax: number;
  totalServiceAfterTax: number;
  totalEquipPreTax: number;
  totalFeeAfterTax: number;
  paidAfterTax: number;
  unpaidBilledAfterTax: number;
  unbilledPreTax: number;
  unbilledAfterTax: number;
  unitSalaryAmount: number;
  commissionAmount: number;
  netIncomeAmount: number;
  billedPreTax: number;
  paidPreTax: number;
}

export function filterRecordsForPeriod(
  records: CompactContractRecord[],
  period: string
): CompactContractRecord[] {
  if (!period || period === "ALL") return records;
  return records.filter((rec) => isRecordVisibleInPeriodServer(rec, period));
}

export function summarizePeriodServer(
  records: CompactContractRecord[],
  period: string
): PeriodSummary {
  const scoped = filterRecordsForPeriod(records, period);
  const isAll = !period || period === "ALL";
  const out: PeriodSummary = {
    period: isAll ? "ALL" : period,
    recordCount: scoped.length,
    billedCount: 0,
    unbilledCount: 0,
    paidCount: 0,
    unpaidBilledCount: 0,
    totalFeePreTax: 0,
    totalServiceTax: 0,
    totalServiceAfterTax: 0,
    totalEquipPreTax: 0,
    totalFeeAfterTax: 0,
    paidAfterTax: 0,
    unpaidBilledAfterTax: 0,
    unbilledPreTax: 0,
    unbilledAfterTax: 0,
    unitSalaryAmount: 0,
    commissionAmount: 0,
    netIncomeAmount: 0,
    billedPreTax: 0,
    paidPreTax: 0,
  };

  for (const rec of scoped) {
    const m = computeRecordMetricsServer(rec, isAll ? "ALL" : period);
    const isRevenueInPeriod = isAll || m.periodRole === "CURRENT_MONTH_CONTRACT";

    // Matching App.tsx canonical rules: only contracts with invoiceDate in period count toward revenue
    if (m.hasInvoiceDate) {
      if (isRevenueInPeriod) {
        out.billedCount += 1;
        out.billedPreTax += m.feePreTax;
        out.totalFeePreTax += m.feePreTax;
        out.totalServiceTax += m.serviceTaxAmount;
        out.totalServiceAfterTax += m.serviceAfterTax;
        out.totalEquipPreTax += m.equipFeePreTax;
        out.totalFeeAfterTax += m.feeAfterTax;
      }

      if (isAll) {
        if (m.isPaid) {
          out.paidCount += 1;
          out.paidAfterTax += m.feeAfterTax;
          out.paidPreTax += m.feePreTax;
        } else {
          out.unpaidBilledCount += 1;
          out.unpaidBilledAfterTax += m.feeAfterTax;
        }
      } else {
        if (m.isPaid && m.paymentMonth === period) {
          out.paidCount += 1;
          out.paidAfterTax += m.feeAfterTax;
          out.paidPreTax += m.feePreTax;
        } else if (!m.isPaid || (m.paymentMonth && m.paymentMonth > period)) {
          out.unpaidBilledCount += 1;
          out.unpaidBilledAfterTax += m.feeAfterTax;
        }
      }
    } else {
      out.unbilledCount += 1;
      out.unbilledPreTax += m.feePreTax;
      out.unbilledAfterTax += m.feeAfterTax;
    }

    out.unitSalaryAmount += m.unitSalaryAmount;
    out.commissionAmount += m.commissionAmount;
    out.netIncomeAmount += m.netIncomeAmount;
  }

  return out;
}

// ==================== KEYBOARDS & PRESET TEMPLATES ====================

export function buildTelegramMenuKeyboard(appBaseUrl?: string): TelegramInlineKeyboardMarkup {
  const rows: TelegramInlineButton[][] = [];
  const clickablePresets = TELEGRAM_PRESET_TEMPLATES.filter((t) => t.id !== "search_customer");
  for (let i = 0; i < clickablePresets.length; i += 2) {
    const pair = clickablePresets.slice(i, i + 2).map((p) => ({
      text: p.buttonLabel,
      callback_data: `q:${p.id}`,
    }));
    rows.push(pair);
  }
  rows.push([
    { text: "🧾 DS Mã số thuế (MST)", callback_data: "q:mst_list" },
    { text: "🏷️ Tra bảng báo giá", callback_data: "q:quote_all" },
  ]);
  rows.push([{ text: "☀️ Bản tin nhắc việc", callback_data: "q:digest_now" }]);
  if (appBaseUrl && /^https:\/\//i.test(appBaseUrl)) {
    rows.push([
      {
        text: "🌐 Mở Phần mềm VNPT",
        url: appBaseUrl,
      },
    ]);
  }
  return { inline_keyboard: rows };
}

export function buildFollowUpKeyboard(
  currentPresetId: string,
  appBaseUrl?: string
): TelegramInlineKeyboardMarkup {
  const quickChoices: Array<{ id: string; text: string }> = [
    { id: "revenue_now", text: "💰 Doanh thu" },
    { id: "kpi_month", text: "🎯 Tiến độ KPI" },
    { id: "unpaid", text: "⏳ Công nợ" },
    { id: "unbilled", text: "🧾 Chưa xuất HĐ" },
    { id: "expiring", text: "⏰ Hết hạn" },
    { id: "salary", text: "💵 Lương & HH" },
  ];
  const row1 = quickChoices
    .filter((c) => c.id !== currentPresetId)
    .slice(0, 3)
    .map((c) => ({ text: c.text, callback_data: `q:${c.id}` }));
  const rows: TelegramInlineButton[][] = [
    row1,
    [{ text: "📋 Menu tất cả mẫu câu hỏi", callback_data: "q:menu" }],
  ];
  if (appBaseUrl && /^https:\/\//i.test(appBaseUrl)) {
    rows[1].push({ text: "🌐 Mở Web", url: appBaseUrl });
  }
  return { inline_keyboard: rows };
}

export function buildMenuIntroReply(
  projectData: ProjectWorkspaceData | null,
  appBaseUrl?: string
): TelegramFormattedReply {
  const headerUser = projectData
    ? `👤 Tài khoản: <b>${escapeHtml(projectData.displayName)}</b> (<code>${escapeHtml(
        projectData.ownerUsername
      )}</code>) • <b>${projectData.records.length}</b> hợp đồng`
    : "📊 Chọn nhanh mẫu câu hỏi về dự án VNPT";

  const lines = TELEGRAM_PRESET_TEMPLATES.map(
    (p) =>
      `• <b>${escapeHtml(p.buttonLabel)}</b> — <code>${escapeHtml(p.command)}</code>\n   <i>"${escapeHtml(
        p.sampleQuestion
      )}"</i>`
  ).join("\n");

  const html =
    `<b>🤖 MENU HỎI – ĐÁP DỰ ÁN VNPT TRỰC TIẾP</b>\n` +
    `${headerUser}\n\n` +
    `Bấm nút bên dưới hoặc nhắn câu hỏi tự nhiên bằng tiếng Việt để xem ngay trên Telegram:\n\n` +
    `${lines}\n\n` +
    `🧾 Xem toàn bộ MST khách hàng: bấm <b>DS Mã số thuế (MST)</b> hoặc gõ <code>/mst</code> (hay <code>mst tên_gần_đúng</code>)\n` +
    `🔎 Tìm nhanh khách hàng: gõ <code>/tim tên_hoặc_MST</code>`;

  return {
    html,
    replyMarkup: buildTelegramMenuKeyboard(appBaseUrl),
  };
}

function getTargetPeriodSummary(
  projectData: ProjectWorkspaceData,
  requestedPeriod?: string
): {
  nowInfo: ReturnType<typeof getVietnamNowInfo>;
  monthSum: PeriodSummary;
  allSum: PeriodSummary;
  activePeriod: string;
  activeSum: PeriodSummary;
  prevSum: PeriodSummary;
} {
  const nowInfo = getVietnamNowInfo();
  const activePeriod =
    requestedPeriod && /^\d{4}-\d{2}$/.test(requestedPeriod)
      ? requestedPeriod
      : nowInfo.currentMonth;
  const monthSum = summarizePeriodServer(projectData.records, nowInfo.currentMonth);
  const activeSum =
    activePeriod === nowInfo.currentMonth
      ? monthSum
      : summarizePeriodServer(projectData.records, activePeriod);
  const allSum = summarizePeriodServer(projectData.records, "ALL");
  const prevSum = summarizePeriodServer(projectData.records, nowInfo.prevMonth);
  return { nowInfo, monthSum, allSum, activePeriod, activeSum, prevSum };
}

function truncateBtnLabel(name: string, max = 14): string {
  const clean = String(name || "").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, max - 1)}…`;
}

export function formatPresetTelegramReply(
  presetId: string,
  projectData: ProjectWorkspaceData,
  options?: {
    appBaseUrl?: string;
    periodHint?: string;
    searchQuery?: string;
    registerAction?: (action: {
      kind: TelegramRecordQuickActionKind;
      record: CompactContractRecord;
    }) => string;
  }
): TelegramFormattedReply {
  const appBaseUrl = options?.appBaseUrl;
  const { nowInfo, monthSum, allSum, activePeriod, activeSum, prevSum } =
    getTargetPeriodSummary(projectData, options?.periodHint);
  const target = projectData.monthlyTarget || 30_000_000;
  const followUp = buildFollowUpKeyboard(presetId, appBaseUrl);
  const regAct = options?.registerAction;

  switch (presetId) {
    case "revenue_now": {
      const kpiPct =
        target > 0 ? Math.round((activeSum.totalFeePreTax / target) * 1000) / 10 : 0;
      const gap = Math.max(0, target - activeSum.totalFeePreTax);
      const html =
        `💰 <b>BÁO CÁO DOANH THU HIỆN TẠI (${escapeHtml(formatPeriodVn(activePeriod))})</b>\n` +
        `👤 ${escapeHtml(projectData.displayName)} • Cập nhật lúc ${nowInfo.timeVN} (${nowInfo.todayVN})\n\n` +
        `<b>1️⃣ Trong ${escapeHtml(formatPeriodVn(activePeriod))} (đồng bộ theo App):</b>\n` +
        `• Doanh thu DV trước thuế (đã XHĐ kỳ này): <b>${formatVnd(activeSum.totalFeePreTax)}</b>\n` +
        (activeSum.totalEquipPreTax > 0
          ? `• Thiết bị/Token trước thuế: <b>${formatVnd(activeSum.totalEquipPreTax)}</b>\n`
          : "") +
        `• Doanh thu DV sau thuế: <b>${formatVnd(activeSum.totalServiceAfterTax)}</b>` +
        (activeSum.totalEquipPreTax > 0
          ? ` (Tổng gồm TB: <b>${formatVnd(activeSum.totalFeeAfterTax)}</b>)`
          : "") +
        `\n` +
        `• Số hồ sơ trong kỳ: <b>${activeSum.recordCount}</b> (Đã xuất HĐ kỳ này: ${activeSum.billedCount}, Đã thu trong kỳ: ${activeSum.paidCount})\n` +
        `• Thực thu đã thanh toán trong kỳ: <b>${formatVnd(activeSum.paidAfterTax)}</b>\n` +
        `• Công nợ đã xuất HĐ chưa thu: <b>${formatVnd(activeSum.unpaidBilledAfterTax)}</b> (${activeSum.unpaidBilledCount} HS)\n` +
        (activeSum.unbilledCount > 0
          ? `• Chưa xuất hóa đơn (chờ ghi nhận): <b>${formatVnd(activeSum.unbilledAfterTax)}</b> (${activeSum.unbilledCount} HS)\n`
          : "") +
        `• Tiến độ KPI tháng: <b>${kpiPct}%</b> (${formatCompactMoneyServer(
          activeSum.totalFeePreTax
        )} / ${formatCompactMoneyServer(target)})` +
        (gap > 0
          ? ` — còn thiếu <b>${formatVnd(gap)}</b>`
          : ` — 🎉 <b>Đã vượt chỉ tiêu!</b>`) +
        `\n\n<b>2️⃣ Tổng lũy kế toàn dự án (${allSum.recordCount} HĐ • ${allSum.billedCount} đã XHĐ):</b>\n` +
        `• Tổng doanh thu DV trước thuế: <b>${formatVnd(allSum.totalFeePreTax)}</b>\n` +
        `• Tổng doanh thu DV sau thuế: <b>${formatVnd(allSum.totalServiceAfterTax)}</b>\n` +
        `• Tổng thực thu đã TT: <b>${formatVnd(allSum.paidAfterTax)}</b>\n` +
        `• Tổng công nợ chưa thu: <b>${formatVnd(allSum.unpaidBilledAfterTax)}</b> (${allSum.unpaidBilledCount} HS) • Chưa xuất HĐ: <b>${allSum.unbilledCount} HS</b>`;
      return { html, replyMarkup: followUp };
    }

    case "kpi_month": {
      const kpiPct =
        target > 0 ? Math.round((activeSum.totalFeePreTax / target) * 1000) / 10 : 0;
      const diff = target - activeSum.totalFeePreTax;
      const daysLeft = Math.max(0, nowInfo.daysInMonth - nowInfo.dayOfMonth);
      const paceSoFar =
        nowInfo.dayOfMonth > 0 ? activeSum.totalFeePreTax / nowInfo.dayOfMonth : 0;
      const projected = Math.round(paceSoFar * nowInfo.daysInMonth);
      const dailyNeeded = diff > 0 && daysLeft > 0 ? Math.round(diff / daysLeft) : 0;
      const barFilled = Math.min(10, Math.max(0, Math.round(kpiPct / 10)));
      const bar = "🟩".repeat(barFilled) + "⬜".repeat(10 - barFilled);

      const html =
        `🎯 <b>TIẾN ĐỘ KPI ${escapeHtml(formatPeriodVn(activePeriod).toUpperCase())}</b>\n` +
        `${bar} <b>${kpiPct}%</b>\n\n` +
        `• Chỉ tiêu tháng: <b>${formatVnd(target)}</b>\n` +
        `• Đã đạt (DV trước thuế đã XHĐ): <b>${formatVnd(activeSum.totalFeePreTax)}</b> (${activeSum.billedCount} HĐ đã XHĐ)\n` +
        (diff > 0
          ? `• Còn thiếu để đạt 100%: <b>${formatVnd(diff)}</b>\n`
          : `• Đã vượt chỉ tiêu: <b>+${formatVnd(Math.abs(diff))}</b> 🎉\n`) +
        (activePeriod === nowInfo.currentMonth
          ? `• Thời gian còn lại: <b>${daysLeft} ngày</b> (hôm nay ngày ${nowInfo.dayOfMonth}/${nowInfo.daysInMonth})\n` +
            (dailyNeeded > 0
              ? `• Cần chạy bình quân: <b>${formatVnd(dailyNeeded)}/ngày</b>\n`
              : "") +
            `• Dự báo cuối tháng theo nhịp hiện tại: <b>${formatVnd(projected)}</b>`
          : "");
      return { html, replyMarkup: followUp };
    }

    case "today": {
      const today = nowInfo.todayISO;
      const signedToday = projectData.records.filter(
        (r) => normalizeDateIsoServer(r.contractDate) === today
      );
      const invoicedToday = projectData.records.filter(
        (r) => normalizeDateIsoServer(r.invoiceDate) === today
      );
      const paidToday = projectData.records.filter(
        (r) => normalizeDateIsoServer(r.paymentDate) === today
      );

      const signedSum = signedToday.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feePreTax,
        0
      );
      const invoicedSum = invoicedToday.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feePreTax,
        0
      );
      const paidSum = paidToday.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feeAfterTax,
        0
      );

      const detailLines: string[] = [];
      for (const r of signedToday.slice(0, 5)) {
        const svc = r.services.join(", ") || r.service || "DV VNPT";
        const m = computeRecordMetricsServer(r, "ALL");
        detailLines.push(
          `  + Ký mới: <b>${escapeHtml(r.customerName || r.taxId)}</b> — ${escapeHtml(
            svc
          )} (${formatVnd(m.feePreTax)})`
        );
      }
      for (const r of paidToday.slice(0, 5)) {
        if (!signedToday.some((x) => x.id === r.id)) {
          detailLines.push(
            `  + Thu tiền: <b>${escapeHtml(r.customerName || r.taxId)}</b> (${formatVnd(
              computeRecordMetricsServer(r, "ALL").feeAfterTax
            )})`
          );
        }
      }

      const html =
        `📅 <b>HOẠT ĐỘNG HÔM NAY (${nowInfo.todayVN})</b>\n\n` +
        `• Hợp đồng ký mới: <b>${signedToday.length}</b> (${formatVnd(signedSum)} trước thuế)\n` +
        `• Hóa đơn đã xuất: <b>${invoicedToday.length}</b> (${formatVnd(invoicedSum)} trước thuế)\n` +
        `• Giao dịch thu tiền: <b>${paidToday.length}</b> (${formatVnd(paidSum)} sau thuế)\n` +
        (detailLines.length > 0
          ? `\n<b>Chi tiết hôm nay:</b>\n${detailLines.join("\n")}`
          : `\n<i>Hôm nay chưa ghi nhận hợp đồng hoặc thu tiền mới trên hệ thống.</i>`) +
        `\n\n📌 Doanh thu đã XHĐ ${escapeHtml(formatPeriodVn(nowInfo.currentMonth))}: <b>${formatVnd(
          monthSum.totalFeePreTax
        )}</b> (${monthSum.billedCount} HĐ)`;
      return { html, replyMarkup: followUp };
    }

    case "prev_month": {
      const revDelta = monthSum.totalFeePreTax - prevSum.totalFeePreTax;
      const pctChange =
        prevSum.totalFeePreTax > 0
          ? Math.round((revDelta / prevSum.totalFeePreTax) * 1000) / 10
          : null;
      const sign = revDelta >= 0 ? "+" : "";
      const trendIcon = revDelta >= 0 ? "📈" : "📉";

      const html =
        `⏪ <b>SO SÁNH ${escapeHtml(formatPeriodVn(nowInfo.currentMonth).toUpperCase())} VS ${escapeHtml(
          formatPeriodVn(nowInfo.prevMonth).toUpperCase()
        )}</b>\n\n` +
        `<b>${escapeHtml(formatPeriodVn(nowInfo.currentMonth))}:</b>\n` +
        `• Doanh thu DV trước thuế (đã XHĐ): <b>${formatVnd(monthSum.totalFeePreTax)}</b> (${monthSum.billedCount} HĐ)\n` +
        `• Thực thu sau thuế trong kỳ: <b>${formatVnd(monthSum.paidAfterTax)}</b>\n\n` +
        `<b>${escapeHtml(formatPeriodVn(nowInfo.prevMonth))}:</b>\n` +
        `• Doanh thu DV trước thuế (đã XHĐ): <b>${formatVnd(prevSum.totalFeePreTax)}</b> (${prevSum.billedCount} HĐ)\n` +
        `• Thực thu sau thuế trong kỳ: <b>${formatVnd(prevSum.paidAfterTax)}</b>\n\n` +
        `${trendIcon} <b>Chênh lệch doanh thu:</b> <b>${sign}${formatVnd(revDelta)}</b>` +
        (pctChange !== null ? ` (${sign}${pctChange}%)` : "");
      return { html, replyMarkup: followUp };
    }

    case "unpaid": {
      const unpaidList = projectData.records
        .filter((r) => Boolean(r.invoiceDate?.trim()) && !r.paymentDate?.trim())
        .sort((a, b) => (b.invoiceDate || "").localeCompare(a.invoiceDate || ""));

      const totalUnpaidAfterTax = unpaidList.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feeAfterTax,
        0
      );

      if (unpaidList.length === 0) {
        return {
          html: "✅ <b>Tuyệt vời!</b> Hiện không có hồ sơ nào đã xuất hóa đơn mà chưa thanh toán.",
          replyMarkup: followUp,
        };
      }

      const lines = unpaidList.slice(0, 10).map((r, idx) => {
        const m = computeRecordMetricsServer(r, "ALL");
        const svc = r.services.join(", ") || r.service || "DV VNPT";
        return (
          `${idx + 1}. <b>${escapeHtml(r.customerName || r.taxId || "Khách hàng")}</b>` +
          (r.taxId ? ` (<code>${escapeHtml(r.taxId)}</code>)` : "") +
          `\n   • ${escapeHtml(svc)} — <b>${formatVnd(m.feeAfterTax)}</b> (Xuất HĐ: ${
            formatDateVn(r.invoiceDate) || "—"
          }${r.invoiceNo ? `, Số ${escapeHtml(r.invoiceNo)}` : ""})`
        );
      });

      const actionRows: TelegramInlineButton[][] = [];
      if (regAct) {
        for (const [idx, rec] of unpaidList.slice(0, 3).entries()) {
          const qrTok = regAct({ kind: "qr", record: rec });
          const payTok = regAct({ kind: "pay", record: rec });
          const msgTok = regAct({ kind: "msg_debt", record: rec });
          actionRows.push([
            { text: `💳 QR #${idx + 1}`, callback_data: `act:qr:${qrTok}` },
            { text: `✅ Thu tiền #${idx + 1}`, callback_data: `act:pay:${payTok}` },
            { text: `✉️ Nhắc #${idx + 1}`, callback_data: `act:msg:${msgTok}` },
          ]);
        }
      }

      const html =
        `⏳ <b>HỒ SƠ ĐÃ XUẤT HÓA ĐƠN — CHƯA THANH TOÁN</b>\n` +
        `Tổng: <b>${unpaidList.length} hồ sơ</b> • Công nợ: <b>${formatVnd(
          totalUnpaidAfterTax
        )}</b> (sau thuế)\n\n` +
        lines.join("\n") +
        (unpaidList.length > 10
          ? `\n\n<i>... và còn ${unpaidList.length - 10} hồ sơ công nợ khác.</i>`
          : "") +
        (actionRows.length > 0
          ? `\n\n<i>Bấm nút nhanh bên dưới cho 3 hồ sơ đầu:</i>`
          : "");
      return {
        html,
        replyMarkup: {
          inline_keyboard: [...actionRows, ...followUp.inline_keyboard],
        },
      };
    }

    case "unbilled": {
      const unbilledList = projectData.records
        .filter((r) => !r.invoiceDate || !r.invoiceDate.trim())
        .sort((a, b) => (b.contractDate || "").localeCompare(a.contractDate || ""));

      const totalPreTax = unbilledList.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feePreTax,
        0
      );
      const totalAfterTax = unbilledList.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feeAfterTax,
        0
      );

      if (unbilledList.length === 0) {
        return {
          html: "✅ Tất cả hợp đồng hiện tại đều đã xuất hóa đơn!",
          replyMarkup: followUp,
        };
      }

      const lines = unbilledList.slice(0, 10).map((r, idx) => {
        const m = computeRecordMetricsServer(r, "ALL");
        const svc = r.services.join(", ") || r.service || "DV VNPT";
        return (
          `${idx + 1}. <b>${escapeHtml(r.customerName || r.taxId || "Khách hàng")}</b>\n` +
          `   • ${escapeHtml(svc)} — ${formatVnd(m.feeAfterTax)} (Ký: ${
            formatDateVn(r.contractDate) || "—"
          }${m.isPaid ? " • Đã thu tiền" : ""})`
        );
      });

      const actionRows: TelegramInlineButton[][] = [];
      if (regAct) {
        for (const [idx, rec] of unbilledList.slice(0, 3).entries()) {
          const invTok = regAct({ kind: "inv", record: rec });
          const wordTok = regAct({ kind: "word", record: rec });
          const shortName = truncateBtnLabel(rec.customerName || rec.taxId || `HS ${idx + 1}`, 12);
          actionRows.push([
            { text: `🧾 Xuất HĐ #${idx + 1} (${shortName})`, callback_data: `act:inv:${invTok}` },
            { text: `📄 Word #${idx + 1}`, callback_data: `act:word:${wordTok}` },
          ]);
        }
      }

      const html =
        `🧾 <b>HỒ SƠ CHƯA XUẤT HÓA ĐƠN</b>\n` +
        `Tổng: <b>${unbilledList.length} hồ sơ</b> • Chờ xuất: <b>${formatVnd(
          totalPreTax
        )}</b> trước thuế (<b>${formatVnd(totalAfterTax)}</b> sau thuế)\n\n` +
        lines.join("\n") +
        (unbilledList.length > 10
          ? `\n\n<i>... và còn ${unbilledList.length - 10} hồ sơ chưa xuất HĐ khác.</i>`
          : "");
      return {
        html,
        replyMarkup: {
          inline_keyboard: [...actionRows, ...followUp.inline_keyboard],
        },
      };
    }

    case "expiring": {
      const renewalRows = projectData.records
        .map((r) => ({ rec: r, ren: computeRenewalInfoServer(r, nowInfo.todayISO) }))
        .filter((x) => x.ren.status === "EXPIRED" || x.ren.status === "EXPIRING_60")
        .sort((a, b) => (a.ren.daysLeft ?? 9999) - (b.ren.daysLeft ?? 9999));

      const expiredCount = renewalRows.filter((x) => x.ren.status === "EXPIRED").length;
      const soonCount = renewalRows.filter((x) => x.ren.status === "EXPIRING_60").length;

      if (renewalRows.length === 0) {
        return {
          html: "✅ Không có hợp đồng nào đã hết hạn hoặc sắp hết hạn trong 60 ngày tới.",
          replyMarkup: followUp,
        };
      }

      const lines = renewalRows.slice(0, 10).map(({ rec, ren }, idx) => {
        const svc = rec.services.join(", ") || rec.service || "DV VNPT";
        const m = computeRecordMetricsServer(rec, "ALL");
        const badge =
          ren.status === "EXPIRED"
            ? `🔴 Quá hạn ${Math.abs(ren.daysLeft || 0)} ngày`
            : `🟠 Còn ${ren.daysLeft} ngày`;
        return (
          `${idx + 1}. <b>${escapeHtml(rec.customerName || rec.taxId)}</b>\n` +
          `   • ${escapeHtml(svc)} (${formatVnd(m.feePreTax)}) — Hết hạn: <b>${
            ren.expiryVN
          }</b> • ${badge}`
        );
      });

      const actionRows: TelegramInlineButton[][] = [];
      if (regAct) {
        for (const [idx, row] of renewalRows.slice(0, 3).entries()) {
          const msgTok = regAct({ kind: "msg_renew", record: row.rec });
          const wordTok = regAct({ kind: "word", record: row.rec });
          const shortName = truncateBtnLabel(
            row.rec.customerName || row.rec.taxId || `HĐ ${idx + 1}`,
            12
          );
          actionRows.push([
            { text: `✉️ Nhắc GH #${idx + 1} (${shortName})`, callback_data: `act:msg:${msgTok}` },
            { text: `📄 Word #${idx + 1}`, callback_data: `act:word:${wordTok}` },
          ]);
        }
      }

      const html =
        `⏰ <b>CẢNH BÁO GIA HẠN HỢP ĐỒNG</b>\n` +
        `🔴 Đã hết hạn: <b>${expiredCount}</b> • 🟠 Sắp hết hạn (≤60 ngày): <b>${soonCount}</b>\n\n` +
        lines.join("\n") +
        (renewalRows.length > 10
          ? `\n\n<i>... và còn ${renewalRows.length - 10} hợp đồng khác cần gia hạn.</i>`
          : "");
      return {
        html,
        replyMarkup: {
          inline_keyboard: [...actionRows, ...followUp.inline_keyboard],
        },
      };
    }

    case "top_customers": {
      const map = new Map<
        string,
        { name: string; taxId: string; count: number; preTax: number; afterTax: number }
      >();
      for (const r of projectData.records) {
        const m = computeRecordMetricsServer(r, "ALL");
        if (!m.hasInvoiceDate) continue;
        const key = (r.taxId || r.customerName || r.id).trim().toLowerCase();
        const cur = map.get(key) || {
          name: r.customerName || r.taxId || "Khách hàng",
          taxId: r.taxId || "",
          count: 0,
          preTax: 0,
          afterTax: 0,
        };
        cur.count += 1;
        cur.preTax += m.feePreTax;
        cur.afterTax += m.feeAfterTax;
        if (!cur.name && r.customerName) cur.name = r.customerName;
        map.set(key, cur);
      }

      const ranked = Array.from(map.values())
        .sort((a, b) => b.preTax - a.preTax)
        .slice(0, 8);

      if (ranked.length === 0) {
        return {
          html: "📭 Chưa có dữ liệu khách hàng đã xuất hóa đơn trong dự án.",
          replyMarkup: followUp,
        };
      }

      const lines = ranked.map(
        (c, idx) =>
          `${idx + 1}. <b>${escapeHtml(c.name)}</b>` +
          (c.taxId ? ` (<code>${escapeHtml(c.taxId)}</code>)` : "") +
          `\n   • <b>${c.count} HĐ đã XHĐ</b> — ${formatVnd(c.preTax)} trước thuế (${formatVnd(
            c.afterTax
          )} sau thuế)`
      );

      const html =
        `🏆 <b>TOP KHÁCH HÀNG DOANH THU CAO NHẤT (ĐÃ XHĐ)</b>\n` +
        `Tổng số khách hàng đã xuất HĐ: <b>${map.size}</b>\n\n` +
        lines.join("\n");
      return { html, replyMarkup: followUp };
    }

    case "salary": {
      const html =
        `💵 <b>LƯƠNG ĐƠN GIÁ &amp; HOA HỒNG</b>\n\n` +
        `<b>1️⃣ Trong ${escapeHtml(formatPeriodVn(activePeriod))}:</b>\n` +
        `• Lương đơn giá (HĐ xuất trong kỳ): <b>${formatVnd(activeSum.unitSalaryAmount)}</b>\n` +
        `• Hoa hồng thu tiền (TT trong kỳ): <b>${formatVnd(activeSum.commissionAmount)}</b>\n` +
        `• Tổng thu nhập thực nhận kỳ: <b>${formatVnd(activeSum.netIncomeAmount)}</b>\n\n` +
        `<b>2️⃣ Tổng lũy kế toàn bộ dự án:</b>\n` +
        `• Tổng lương đơn giá: <b>${formatVnd(allSum.unitSalaryAmount)}</b>\n` +
        `• Tổng hoa hồng: <b>${formatVnd(allSum.commissionAmount)}</b>\n` +
        `• Tổng thu nhập lũy kế: <b>${formatVnd(allSum.netIncomeAmount)}</b>`;
      return { html, replyMarkup: followUp };
    }

    case "services": {
      const svcMap = new Map<
        string,
        { name: string; count: number; preTax: number; unpaid: number }
      >();
      for (const r of projectData.records) {
        const m = computeRecordMetricsServer(r, "ALL");
        if (!m.hasInvoiceDate) continue;
        const list =
          r.services && r.services.length > 0
            ? r.services
            : r.service
              ? [r.service]
              : ["Dịch vụ khác"];
        const sharePreTax = m.feePreTax / Math.max(1, list.length);
        const isUnpaidBilled = !m.isPaid;
        const shareUnpaid = isUnpaidBilled ? m.feeAfterTax / Math.max(1, list.length) : 0;

        for (const sName of list) {
          const cur = svcMap.get(sName) || { name: sName, count: 0, preTax: 0, unpaid: 0 };
          cur.count += 1;
          cur.preTax += sharePreTax;
          cur.unpaid += shareUnpaid;
          svcMap.set(sName, cur);
        }
      }

      const sorted = Array.from(svcMap.values())
        .map((item) => ({
          ...item,
          preTax: Math.round(item.preTax),
          unpaid: Math.round(item.unpaid),
        }))
        .sort((a, b) => b.preTax - a.preTax);
      if (sorted.length === 0) {
        return {
          html: "📭 Chưa có dữ liệu doanh thu đã xuất hóa đơn theo dịch vụ.",
          replyMarkup: followUp,
        };
      }

      const lines = sorted.slice(0, 12).map(
        (s, idx) =>
          `${idx + 1}. <b>${escapeHtml(s.name)}</b>: <b>${s.count} HĐ</b> — ${formatVnd(
            s.preTax
          )} trước thuế` +
          (s.unpaid > 0 ? ` (Nợ: ${formatCompactMoneyServer(s.unpaid)})` : "")
      );

      const html =
        `📊 <b>DOANH THU THEO DỊCH VỤ VNPT (ĐÃ XHĐ — LŨY KẾ)</b>\n` +
        `Tổng ${allSum.billedCount} HĐ đã xuất hóa đơn • <b>${formatVnd(allSum.totalFeePreTax)}</b> trước thuế\n\n` +
        lines.join("\n");
      return { html, replyMarkup: followUp };
    }

    case "recent_contracts": {
      const sorted = projectData.records
        .slice()
        .sort((a, b) => (b.contractDate || "").localeCompare(a.contractDate || ""))
        .slice(0, 5);

      if (sorted.length === 0) {
        return {
          html: "📭 Dự án hiện chưa có hợp đồng nào.",
          replyMarkup: followUp,
        };
      }

      const lines = sorted.map((r, idx) => {
        const m = computeRecordMetricsServer(r, "ALL");
        const svc = r.services.join(", ") || r.service || "DV VNPT";
        const st = m.isPaid
          ? "✅ Đã TT"
          : m.hasInvoiceDate
            ? "⏳ Đã xuất HĐ • Chưa TT"
            : "📝 Chưa xuất HĐ";
        return (
          `${idx + 1}. <b>${escapeHtml(r.customerName || r.taxId || "Khách hàng")}</b>\n` +
          `   • ${escapeHtml(svc)}${
            r.packageName ? ` (${escapeHtml(r.packageName)})` : ""
          } — <b>${formatVnd(m.feeAfterTax)}</b>\n` +
          `   • Ký: ${formatDateVn(r.contractDate) || "—"} • ${st}`
        );
      });

      const actionRows: TelegramInlineButton[][] = [];
      if (regAct) {
        for (const [idx, rec] of sorted.slice(0, 3).entries()) {
          const wordTok = regAct({ kind: "word", record: rec });
          const qrTok = regAct({ kind: "qr", record: rec });
          const shortName = truncateBtnLabel(rec.customerName || rec.taxId || `HĐ ${idx + 1}`, 12);
          actionRows.push([
            { text: `📄 Word #${idx + 1} (${shortName})`, callback_data: `act:word:${wordTok}` },
            { text: `💳 QR #${idx + 1}`, callback_data: `act:qr:${qrTok}` },
          ]);
        }
      }

      return {
        html: `📄 <b>5 HỢP ĐỒNG GẦN NHẤT TRÊN HỆ THỐNG</b>\n\n${lines.join("\n\n")}`,
        replyMarkup: {
          inline_keyboard: [...actionRows, ...followUp.inline_keyboard],
        },
      };
    }

    case "search_customer": {
      const q = String(options?.searchQuery || "").trim();
      if (!q) {
        return {
          html:
            "🔎 Để tìm khách hàng hoặc hợp đồng, hãy gõ:\n" +
            "<code>/tim tên_công_ty</code> hoặc <code>/tim mã_số_thuế</code>\n\n" +
            "Ví dụ: <code>/tim 1801234567</code> hoặc <code>/tim trường tiểu học</code>",
          replyMarkup: followUp,
        };
      }
      const kw = q.toLowerCase();
      const hits = projectData.records.filter((r) => {
        const hay = [
          r.customerName,
          r.taxId,
          r.services.join(" "),
          r.service,
          r.packageName,
          r.contractNumber || "",
          r.invoiceNo,
          r.paymentCode,
          r.subscriberCode,
          r.note,
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(kw);
      });

      if (hits.length === 0) {
        return {
          html: `🔎 Không tìm thấy hợp đồng nào khớp với <b>"${escapeHtml(q)}"</b> trong tổng số ${
            projectData.records.length
          } hồ sơ.`,
          replyMarkup: followUp,
        };
      }

      const totalAfterTax = hits.reduce(
        (s, r) => s + computeRecordMetricsServer(r, "ALL").feeAfterTax,
        0
      );
      const lines = hits.slice(0, 8).map((r, idx) => {
        const m = computeRecordMetricsServer(r, "ALL");
        const svc = r.services.join(", ") || r.service || "DV VNPT";
        const st = m.isPaid
          ? `✅ Đã TT (${formatDateVn(r.paymentDate)})`
          : m.hasInvoiceDate
            ? `⏳ Chưa TT (HĐ ${formatDateVn(r.invoiceDate)})`
            : "📝 Chưa xuất HĐ";
        return (
          `${idx + 1}. <b>${escapeHtml(r.customerName || r.taxId)}</b>` +
          (r.taxId ? ` • MST: <code>${escapeHtml(r.taxId)}</code>` : "") +
          `\n   • ${escapeHtml(svc)} (${escapeHtml(r.packageName || "—")}) — <b>${formatVnd(
            m.feeAfterTax
          )}</b>\n   • Ký: ${formatDateVn(r.contractDate) || "—"} • ${st}`
        );
      });

      const html =
        `🔎 <b>KẾT QUẢ TÌM KIẾM: "${escapeHtml(q)}"</b>\n` +
        `Tìm thấy <b>${hits.length} hợp đồng</b> • Tổng giá trị: <b>${formatVnd(
          totalAfterTax
        )}</b>\n\n` +
        lines.join("\n\n") +
        (hits.length > 8 ? `\n\n<i>... và ${hits.length - 8} kết quả khác.</i>` : "");
      return { html, replyMarkup: followUp };
    }

    default:
      return buildMenuIntroReply(projectData, appBaseUrl);
  }
}

// ==================== INTENT CLASSIFIER & CUSTOM AI Q&A ====================

export interface IntentClassificationResult {
  intent: "PROJECT_QUERY" | "QUOTE_LOOKUP" | "CONTRACT_INTAKE" | "GENERAL_HELP";
  presetId?: string;
  searchQuery?: string;
  periodHint?: string;
}

function extractPeriodHint(text: string): string | undefined {
  const lower = text.toLowerCase();
  const ymMatch = lower.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
  if (ymMatch) {
    return `${ymMatch[1]}-${ymMatch[2].padStart(2, "0")}`;
  }
  const mYearMatch = lower.match(/th[aá]ng\s*(0?[1-9]|1[0-2])\s*(?:n[aă]m|\/|-)\s*(20\d{2})/);
  if (mYearMatch) {
    return `${mYearMatch[2]}-${mYearMatch[1].padStart(2, "0")}`;
  }
  const monthOnlyMatch = lower.match(/\bth[aá]ng\s*(0?[1-9]|1[0-2])\b/);
  if (monthOnlyMatch) {
    const nowYear = getVietnamNowInfo().currentMonth.slice(0, 4);
    return `${nowYear}-${monthOnlyMatch[1].padStart(2, "0")}`;
  }
  if (/\bth[aá]ng\s*tr[uư][oớ]c\b/.test(lower)) {
    return getVietnamNowInfo().prevMonth;
  }
  return undefined;
}

async function generateQaWithFallback(
  ai: GoogleGenAI,
  promptText: string,
  schemaConfig?: {
    responseMimeType: string;
    responseSchema: Record<string, unknown>;
  }
) {
  const attempts: Array<{ model: string; useThinking: boolean; timeoutMs: number }> = [
    { model: "gemini-4-hydrogen", useThinking: true, timeoutMs: 12_000 },
    { model: "gemini-3.5-flash-lite", useThinking: false, timeoutMs: 14_000 },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const config: Record<string, unknown> = {
        ...(schemaConfig || {}),
        ...(attempt.useThinking ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
      };
      const reqPromise = ai.models.generateContent({
        model: attempt.model,
        contents: [{ role: "user", parts: [{ text: promptText }] }],
        ...(Object.keys(config).length > 0 ? { config } : {}),
      });
      const timeoutPromise = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${attempt.model} timeout after ${attempt.timeoutMs}ms`)),
          attempt.timeoutMs
        );
      });
      return await Promise.race([reqPromise, timeoutPromise]);
    } catch (err) {
      lastErr = err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr;
}

function hasExplicitContractCreateDirective(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return false;
  return /(?:^|\s)(\/taohd|\/taohopdong|\/hopdong|t[aạ]o\s+h[oợ]p\s*[đd][oồ]ng|t[aạ]o\s+h[đd]\b|t[aạ]o\s+c[oô]ng\s+vi[eệ]c|l[aà]m\s+h[oợ]p\s*[đd][oồ]ng|l[aà]m\s+h[đd]\b|l[eê]n\s+h[oợ]p\s*[đd][oồ]ng|so[aạ]n\s+h[oợ]p\s*[đd][oồ]ng|th[eê]m\s+h[oợ]p\s*[đd][oồ]ng|xu[aấ]t\s+h[oợ]p\s*[đd][oồ]ng|nh[aậ]p\s+h[oợ]p\s*[đd][oồ]ng|c[aấ]p\s+m[oớ]i\s+(?:h[oợ]p\s*[đd][oồ]ng|cks|h[đd]đt|bhxh|smartca|token)|đ[aă]ng\s+k[yý]\s+m[oớ]i|l[aà]m\s+gi[uú]p\s+(?:h[oợ]p\s*[đd][oồ]ng|g[oó]i)|gia\s+h[aạ]n\s+gi[uú]p)/i.test(
    lower
  );
}

function isConversationalGreetingOrHelp(text: string): boolean {
  const lower = text.trim().toLowerCase();
  if (!lower) return true;
  if (
    /^(?:ch[aà]o(?:\s+bot|\s+b[aạ]n|\s+em|\s+ad|\s+anh|\s+ch[iị])?|xin\s+ch[aà]o|hi+|hello+|hey+|alo+|ok(?:e|y)?|c[aả]m\s+[oơ]n|thanks?|thank\s+you|test|th[uử]|bot\s*[oơ]i)[!.,\s?]*$/i.test(
      lower
    )
  ) {
    return true;
  }
  if (/(?:b[aạ]n\s+l[aà]m\s+đ[uư][oợ]c\s+g[iì]|h[uư][oớ]ng\s+d[aẫ]n|c[aá]ch\s+d[uù]ng|l[eệ]nh\s+g[iì]|gi[uú]p\s+t[oô]i\s+v[oớ]i)/i.test(lower)) {
    return true;
  }
  return false;
}

export async function classifyTelegramTextIntent(
  rawText: string,
  ai: GoogleGenAI | null
): Promise<IntentClassificationResult> {
  const text = String(rawText || "").trim();
  const lower = text.toLowerCase();
  const periodHint = extractPeriodHint(text);

  if (isConversationalGreetingOrHelp(text)) {
    return { intent: "GENERAL_HELP" };
  }

  // Strong question/lookup signals (including "có ... nào chưa", "bao nhiêu hợp đồng", "đã làm ... chưa")
  const asksQuestionOrLookup =
    /[?？]\s*$/.test(text) ||
    /(bao\s+nhi[êe]u|m[aấ]y\s+(?:h[oợ]p|c[aá]i|g[oó]i|h[oồ])|n[aà]o\s+ch[uư]a|c[oó]\s+h[oợ]p\s*[đd][oồ]ng\s+n[aà]o|đ[aã]\s+(?:t[aạ]o|l[aà]m|xu[aấ]t|thu|k[yý]).*ch[uư]a|nh[uư]\s+th[eế]\s+n[aà]o|nh[uữ]ng\s+ai|danh\s+s[aá]ch|th[oố]ng\s+k[êe]|b[aá]o\s+c[aá]o|t[oổ]ng\s+h[oợ]p|ti[eế]n\s+[đd][oộ]|t[iì]nh\s+h[iì]nh|cho\s+(?:xem|bi[eế]t|h[oỏ]i)|ki[eể]m\s+tra|tra\s+c[uứ]u|xem\s+(?:l[aạ]i|h[oợ]p|doanh|c[oô]ng)|l[aà]m\s+sao)/i.test(
      lower
    );

  // Strict gating: ONLY route to CONTRACT_INTAKE when user explicitly requests creating a contract
  const explicitCreate = hasExplicitContractCreateDirective(text);
  if (explicitCreate && !asksQuestionOrLookup) {
    return { intent: "CONTRACT_INTAKE" };
  }

  // Deterministic quote price lookup (never creates contract)
  if (
    !explicitCreate &&
    /(b[aá]o\s*gi[aá]|b[aả]ng\s*gi[aá]|xin\s*gi[aá]|gi[aá]\s*g[oó]i|gi[aá]\s*c[uư][oớ]c|g[oó]i\s*(?:cks|h[đd]đt|bhxh|smartca|vnpt).*bao\s*nhi[êe]u)/i.test(
      lower
    )
  ) {
    return { intent: "QUOTE_LOOKUP", searchQuery: text };
  }

  // Deterministic project Q&A template matching (fast, zero-LLM-latency for common queries)
  if (!explicitCreate) {
    if (/(so\s+s[aá]nh.*th[aá]ng\s+tr[uư][oớ]c|th[aá]ng\s+tr[uư][oớ]c.*th[aá]ng\s+n[aà]y)/.test(lower)) {
      return { intent: "PROJECT_QUERY", presetId: "prev_month", periodHint };
    }
    if (/(h[oô]m\s+nay)/.test(lower) && (asksQuestionOrLookup || /(h[oợ]p\s*[đd][oồ]ng|h[oó]a\s*[đd][oơ]n|thu\s+ti[eề]n|doanh\s+thu)/.test(lower))) {
      return { intent: "PROJECT_QUERY", presetId: "today", periodHint };
    }
    if (/(l[uư][oơ]ng|hoa\s+h[oồ]ng|thu\s+nh[aậ]p)/.test(lower)) {
      return { intent: "PROJECT_QUERY", presetId: "salary", periodHint };
    }
    if (/(kpi|ch[iỉ]\s+ti[êe]u|c[oò]n\s+thi[eế]u|đ[aạ]t\s+bao\s+nhi[êe]u\s*%)/.test(lower)) {
      return { intent: "PROJECT_QUERY", presetId: "kpi_month", periodHint };
    }
    if (/(ch[uư]a\s+xu[aấ]t\s+h[oó]a\s+[đd][oơ]n|ch[uư]a\s+xu[aấ]t\s+h[đd])/.test(lower)) {
      return { intent: "PROJECT_QUERY", presetId: "unbilled", periodHint };
    }
    if (/(c[oô]ng\s+n[oợ]|ch[uư]a\s+thanh\s+to[aá]n|ch[uư]a\s+thu\s+ti[eề]n|c[oò]n\s+n[oợ]|n[oợ]\s+ti[eề]n)/.test(lower)) {
      return { intent: "PROJECT_QUERY", presetId: "unpaid", periodHint };
    }
    if (/(h[eế]t\s+h[aạ]n|s[aắ]p\s+h[eế]t\s+h[aạ]n|gia\s+h[aạ]n)/.test(lower) && asksQuestionOrLookup) {
      return { intent: "PROJECT_QUERY", presetId: "expiring", periodHint };
    }
    if (/(top\s+kh[aá]ch|kh[aá]ch\s+h[aà]ng\s+cao\s+nh[aấ]t|kh[aá]ch\s+l[oớ]n\s+nh[aấ]t)/.test(lower)) {
      return { intent: "PROJECT_QUERY", presetId: "top_customers", periodHint };
    }
    if (/(theo\s+d[iị]ch\s+v[uụ]|t[uừ]ng\s+d[iị]ch\s+v[uụ]|d[iị]ch\s+v[uụ]\s+n[aà]o)/.test(lower) && asksQuestionOrLookup) {
      return { intent: "PROJECT_QUERY", presetId: "services", periodHint };
    }
    if (/(h[oợ]p\s+[đd][oồ]ng\s+g[aầ]n\s+nh[aấ]t|m[oớ]i\s+nh[aấ]t|v[uừ]a\s+k[yý])/.test(lower) && asksQuestionOrLookup) {
      return { intent: "PROJECT_QUERY", presetId: "recent_contracts", periodHint };
    }
    if (
      /(doanh\s+thu|t[oổ]ng\s+thu|th[uự]c\s+thu|t[oổ]ng\s+ti[eề]n|doanh\s+s[oố])/.test(lower) &&
      (asksQuestionOrLookup || text.length < 90)
    ) {
      return { intent: "PROJECT_QUERY", presetId: "revenue_now", periodHint };
    }
    const searchMatch = text.match(
      /^(?:t[iì]m|tra\s+c[uứ]u|ki[eể]m\s+tra|xem)\s+(?:h[oợ]p\s+[đd][oồ]ng|h[oồ]\s+s[oơ]|kh[aá]ch\s+h[aà]ng)?\s*(.+)$/i
    );
    if (searchMatch && searchMatch[1] && text.length < 80) {
      const qVal = searchMatch[1].replace(/^(c[uủ]a|cho)\s+/i, "").trim();
      if (qVal.length >= 2) {
        return { intent: "PROJECT_QUERY", presetId: "search_customer", searchQuery: qVal };
      }
    }
  }

  // If there is an obvious question/statistics query, always answer via custom Gemini Q&A (NEVER create contract)
  if (asksQuestionOrLookup) {
    return { intent: "PROJECT_QUERY", presetId: "custom", periodHint };
  }

  // Ambiguous text without clear question markers -> use Gemini router, still strictly gated
  if (ai && text.length <= 260) {
    try {
      const promptText =
        `Phân loại tin nhắn Telegram của nhân viên kinh doanh VNPT thành 1 trong 3 loại:\n` +
        `1. PROJECT_QUERY: Người dùng đang HỎI đáp, tra cứu số liệu, kiểm tra xem khách hàng/hợp đồng có chưa, hỏi doanh thu, KPI, công nợ, hóa đơn, lương, hết hạn...\n` +
        `2. CONTRACT_INTAKE: CHỈ chọn loại này khi người dùng RÕ RÀNG yêu cầu TẠO / LÀM / LÊN / THÊM / CẤP MỚI hợp đồng mới (ví dụ: "tạo hợp đồng...", "làm hợp đồng...", "đăng ký mới..."). Tuyệt đối KHÔNG chọn CONTRACT_INTAKE cho câu hỏi hoặc chào hỏi.\n` +
        `3. GENERAL_HELP: Chào hỏi, cảm ơn, hỏi cách dùng, trò chuyện xã giao hoặc tin nhắn không rõ mục đích.\n\n` +
        `Nếu là PROJECT_QUERY, chọn presetId phù hợp (custom nếu là câu hỏi cụ thể cần AI tự tính từ dữ liệu, hoặc revenue_now, kpi_month, today, prev_month, unpaid, unbilled, expiring, top_customers, salary, services, recent_contracts, search_customer).\n\n` +
        `Tin nhắn: "${text}"`;

      const resp = await generateQaWithFallback(ai, promptText, {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: {
              type: Type.STRING,
              enum: ["PROJECT_QUERY", "CONTRACT_INTAKE", "GENERAL_HELP"],
            },
            presetId: { type: Type.STRING },
            searchQuery: { type: Type.STRING },
          },
          required: ["intent"],
        },
      });
      const parsed = JSON.parse(resp.text || "{}") as {
        intent?: string;
        presetId?: string;
        searchQuery?: string;
      };
      if (parsed.intent === "CONTRACT_INTAKE" && explicitCreate) {
        return { intent: "CONTRACT_INTAKE" };
      }
      if (parsed.intent === "GENERAL_HELP") {
        return { intent: "GENERAL_HELP" };
      }
      if (parsed.intent === "PROJECT_QUERY") {
        const validIds = new Set(TELEGRAM_PRESET_TEMPLATES.map((t) => t.id));
        const chosenPreset =
          parsed.presetId && validIds.has(parsed.presetId) ? parsed.presetId : "custom";
        return {
          intent: "PROJECT_QUERY",
          presetId: chosenPreset,
          searchQuery: parsed.searchQuery?.trim() || undefined,
          periodHint,
        };
      }
    } catch {
      // Never fallback to CONTRACT_INTAKE on classifier failure
    }
  }

  // Safe default: only create contract if explicit create directive was present; otherwise answer as Q&A or help
  if (explicitCreate) {
    return { intent: "CONTRACT_INTAKE" };
  }
  if (text.length <= 24 && !/\d{5,}/.test(text)) {
    return { intent: "GENERAL_HELP" };
  }
  return { intent: "PROJECT_QUERY", presetId: "custom", periodHint };
}

function extractSearchKeywords(question: string): string[] {
  const stopWords = new Set([
    "co",
    "khong",
    "bao",
    "nhieu",
    "hop",
    "dong",
    "cua",
    "cho",
    "cong",
    "ty",
    "tnhh",
    "co",
    "phan",
    "nao",
    "chua",
    "da",
    "thang",
    "nay",
    "truoc",
    "nam",
    "ho",
    "so",
    "khach",
    "hang",
    "doanh",
    "thu",
    "tien",
    "thanh",
    "toan",
    "xuat",
    "hoa",
    "don",
    "la",
    "may",
    "het",
    "han",
    "sap",
    "tim",
    "xem",
    "kiem",
    "tra",
    "giup",
    "toi",
    "bot",
    "oi",
    "vnpt",
  ]);
  const normalized = question
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
  return Array.from(
    new Set(
      normalized
        .split(/[^a-z0-9]+/)
        .map((w) => w.trim())
        .filter((w) => w.length >= 2 && !stopWords.has(w))
    )
  ).slice(0, 6);
}

function normalizeTextForSearch(s: string): string {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

export async function answerTelegramProjectQuestion(params: {
  question: string;
  projectData: ProjectWorkspaceData;
  ai: GoogleGenAI | null;
  appBaseUrl?: string;
}): Promise<TelegramFormattedReply> {
  const { question, projectData, ai, appBaseUrl } = params;
  const { nowInfo, monthSum, allSum, prevSum } = getTargetPeriodSummary(projectData);
  const periodHint = extractPeriodHint(question);
  const hintedSum = periodHint
    ? summarizePeriodServer(projectData.records, periodHint)
    : undefined;

  // Monthly breakdown across all months present in the project
  const monthKeys = Array.from(
    new Set(
      projectData.records
        .flatMap((r) => [
          getYearMonth(r.contractDate),
          getYearMonth(r.invoiceDate),
          getYearMonth(r.paymentDate),
        ])
        .filter((m) => /^\d{4}-\d{2}$/.test(m))
    )
  )
    .sort((a, b) => b.localeCompare(a))
    .slice(0, 12);
  const monthlySummaries = monthKeys.map((ym) => summarizePeriodServer(projectData.records, ym));

  // Keyword-matched records across ALL project records (critical for customer/MST lookups)
  const keywords = extractSearchKeywords(question);
  const keywordMatchedRecords =
    keywords.length > 0
      ? projectData.records
          .filter((r) => {
            const hay = normalizeTextForSearch(
              [
                r.customerName,
                r.taxId,
                r.services.join(" "),
                r.service,
                r.packageName,
                r.contractNumber || "",
                r.invoiceNo,
                r.paymentCode,
                r.subscriberCode,
                r.note,
              ].join(" ")
            );
            return keywords.some((kw) => hay.includes(kw));
          })
          .slice(0, 20)
          .map((r) => {
            const m = computeRecordMetricsServer(r, "ALL");
            return {
              kh: r.customerName,
              mst: r.taxId,
              dv: r.services.join(", ") || r.service,
              goi: r.packageName,
              chuKy: r.cycleMonths,
              truocThue: m.feePreTax,
              sauThue: m.feeAfterTax,
              ngayKy: r.contractDate,
              ngayHd: r.invoiceDate,
              soHd: r.invoiceNo,
              ngayTt: r.paymentDate,
            };
          })
      : [];

  const expiringRecords = projectData.records
    .map((r) => ({ rec: r, ren: computeRenewalInfoServer(r, nowInfo.todayISO) }))
    .filter((x) => x.ren.status === "EXPIRED" || x.ren.status === "EXPIRING_60")
    .sort((a, b) => (a.ren.daysLeft ?? 9999) - (b.ren.daysLeft ?? 9999))
    .slice(0, 15)
    .map(({ rec, ren }) => ({
      kh: rec.customerName || rec.taxId,
      mst: rec.taxId,
      dv: rec.services.join(", ") || rec.service,
      ngayHetHan: ren.expiryISO,
      conNgay: ren.daysLeft,
      trangThai: ren.status,
    }));

  const topUnpaid = projectData.records
    .filter((r) => Boolean(r.invoiceDate?.trim()) && !r.paymentDate?.trim())
    .slice(0, 15)
    .map((r) => ({
      kh: r.customerName || r.taxId,
      mst: r.taxId,
      dv: r.services.join(", ") || r.service,
      sauThue: computeRecordMetricsServer(r, "ALL").feeAfterTax,
      ngayHd: r.invoiceDate,
    }));

  const topUnbilled = projectData.records
    .filter((r) => !r.invoiceDate?.trim())
    .slice(0, 15)
    .map((r) => ({
      kh: r.customerName || r.taxId,
      dv: r.services.join(", ") || r.service,
      sauThue: computeRecordMetricsServer(r, "ALL").feeAfterTax,
      ngayKy: r.contractDate,
    }));

  const recentRecords = projectData.records
    .slice()
    .sort((a, b) => (b.contractDate || "").localeCompare(a.contractDate || ""))
    .slice(0, 40)
    .map((r) => {
      const m = computeRecordMetricsServer(r, "ALL");
      return {
        kh: r.customerName,
        mst: r.taxId,
        dv: r.services.join(", ") || r.service,
        goi: r.packageName,
        chuKy: r.cycleMonths,
        truocThue: m.feePreTax,
        sauThue: m.feeAfterTax,
        ngayKy: r.contractDate,
        ngayHd: r.invoiceDate,
        ngayTt: r.paymentDate,
      };
    });

  if (!ai) {
    return formatPresetTelegramReply("revenue_now", projectData, {
      appBaseUrl,
      periodHint,
    });
  }

  try {
    const contextObj = {
      homNayVN: nowInfo.todayVN,
      thangHienTai: nowInfo.currentMonth,
      thangTruoc: nowInfo.prevMonth,
      chuTaiKhoan: projectData.displayName,
      tongSoHoSoTrongDuAn: projectData.records.length,
      chiTieuThangVnd: projectData.monthlyTarget,
      tongHopThangHienTai: monthSum,
      tongHopThangTruoc: prevSum,
      ...(hintedSum ? { tongHopKyDuocHoi: hintedSum } : {}),
      thongKeTheoTungThang: monthlySummaries,
      tongHopLuyKeTatCa: allSum,
      hopDongKhopTuKhoa: keywordMatchedRecords,
      danhSachSapHetHan: expiringRecords,
      topChuaThanhToan: topUnpaid,
      topChuaXuatHoaDon: topUnbilled,
      hopDongGanDay: recentRecords,
    };

    const promptText =
      `Bạn là trợ lý số liệu VNPT trả lời tin nhắn trên Telegram. Hãy dựa DUY NHẤT vào JSON dữ liệu dự án dưới đây để trả lời chính xác câu hỏi của người dùng bằng tiếng Việt ngắn gọn, rõ ràng, trình bày đẹp (dùng bullet •, không bịa số).\n` +
      `Quy tắc bắt buộc:\n` +
      `- Doanh thu kỳ (totalFeePreTax, totalServiceAfterTax) chỉ tính các hợp đồng ĐÃ XUẤT HÓA ĐƠN trong kỳ đó (đồng bộ 100% với báo cáo trên App); hợp đồng chưa xuất hóa đơn nằm ở unbilledCount/unbilledAfterTax.\n` +
      `- Nếu người dùng hỏi về một khách hàng / công ty cụ thể mà "hopDongKhopTuKhoa" rỗng, hãy trả lời rõ là hiện chưa tìm thấy hợp đồng nào của khách hàng đó trong dự án (${projectData.records.length} hồ sơ).\n` +
      `- Nếu hỏi số lượng/doanh thu theo tháng, hãy kiểm tra "tongHopThangHienTai", "tongHopKyDuocHoi" và "thongKeTheoTungThang".\n` +
      `- Định dạng số tiền kiểu Việt Nam (VD: 15.200.000đ).\n` +
      `- KHÔNG dùng markdown ** hay #; chỉ dùng text sạch hoặc thẻ HTML Telegram cơ bản (<b>, <code>, <i>).\n\n` +
      `DỮ LIỆU DỰ ÁN:\n${JSON.stringify(contextObj)}\n\n` +
      `CÂU HỎI: "${question}"`;

    const resp = await generateQaWithFallback(ai, promptText);
    const answerRaw = String(resp.text || "").trim();
    if (!answerRaw) {
      return formatPresetTelegramReply("revenue_now", projectData, { appBaseUrl, periodHint });
    }

    const cleaned = answerRaw
      .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
      .replace(/^#+\s*/gm, "")
      .slice(0, 3800);

    return {
      html: cleaned,
      replyMarkup: buildFollowUpKeyboard("custom", appBaseUrl),
    };
  } catch (err) {
    console.warn("[Telegram Q&A] Gemini fallback failed:", err);
    return {
      html:
        `⚠️ Hệ thống AI đang bận tạm thời khi phân tích câu hỏi này. Bạn hãy bấm các nút báo cáo nhanh bên dưới hoặc thử hỏi lại sau vài giây.`,
      replyMarkup: buildFollowUpKeyboard("custom", appBaseUrl),
    };
  }
}
